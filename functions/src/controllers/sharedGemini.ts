import { Response } from 'express';
import * as admin from 'firebase-admin';
import { taipeiDateKey } from '../utils/dateKey';
import { maybeAlertStuckTeacher } from '../services/stuckAlert';
import { AuthenticatedRequest } from '../types';
import { checkQuota } from '../services/quota';
import { geminiFetch } from '../utils/geminiModels';

/**
 * 共享金鑰代理：被授權的老師把「提示詞」交給後端，後端用管理員的共享金鑰呼叫 Gemini，
 * 只把產生的文字傳回去。共享金鑰只存在 adminConfig/shared（只有管理員能讀），
 * 不會送到老師的瀏覽器。
 *
 * 權限由路由前的 requireSharedKeyAccess 把關（管理員或授權名單裡的教師）。
 */

const MAX_PROMPT_CHARS = 20000;
const GEMINI_TIMEOUT_MS = 90_000;
const KEY_CACHE_MS = 60_000;

let keyCache: { key: string; at: number } | null = null;

/** 讀管理員設定的共享金鑰（快取 60 秒，管理員清除後最多 1 分鐘生效） */
const getSharedKey = async (): Promise<string> => {
    if (keyCache && Date.now() - keyCache.at < KEY_CACHE_MS) return keyCache.key;
    const snap = await admin.firestore().doc('adminConfig/shared').get();
    const key = typeof snap.data()?.sharedApiKey === 'string' ? snap.data()!.sharedApiKey.trim() : '';
    keyCache = { key, at: Date.now() };
    return key;
};

type FailReason = 'key' | 'quota' | 'network' | 'other';

type GeminiErrorBody = {
    error?: { status?: string; message?: string; details?: Array<{ '@type'?: string; reason?: string; retryDelay?: string }> };
};

/** 403 沒附原因代號時從訊息判斷，與前端 utils/geminiErrorHints.js 的 reasonFrom403Message 同步 */
const reasonFrom403Message = (message = ''): string => {
    if (/reported as leaked/i.test(message)) return 'KEY_LEAKED';
    if (/verif/i.test(message)) return 'VERIFICATION_REQUIRED';
    if (/denied access/i.test(message)) return 'PROJECT_DENIED';
    return '';
};

/** 把 Google 回的錯誤整理成短代碼，例如 400:API_KEY_INVALID（不含金鑰或全文） */
const toErrorCode = (status: number, data: GeminiErrorBody): string => {
    const err = data.error || {};
    const reason = err.details?.find((d) => d['@type']?.includes('ErrorInfo'))?.reason
        || (status === 403 && reasonFrom403Message(err.message))
        || err.status || '';
    const clean = String(reason).toUpperCase().replace(/[^A-Z_]/g, '').slice(0, 40);
    return clean ? `${status}:${clean}` : String(status);
};

const recordUsage = async (userId: string, ok: boolean, reason: FailReason = 'other', code = 'unknown'): Promise<void> => {
    try {
        const today = taipeiDateKey();
        const { increment, serverTimestamp } = admin.firestore.FieldValue;
        await admin.firestore().doc(`users/${userId}/usage/${today}`).set({
            apiCalls: increment(1),
            successCount: increment(ok ? 1 : 0),
            failedCount: increment(ok ? 0 : 1),
            ...(!ok && { failReasons: { [reason]: increment(1) }, failCodes: { [code]: increment(1) } }),
            updatedAt: serverTimestamp(),
        }, { merge: true });
        if (!ok) await maybeAlertStuckTeacher(userId);
    } catch (error) {
        console.error('[共享金鑰] 記錄使用量失敗:', error);
    }
};

const fail = (res: Response, status: number, code: string, error: string, extra: Record<string, unknown> = {}) => {
    res.status(status).json({ success: false, code, error, ...extra });
};

/**
 * GET /shared-key/status：目前登入者能不能用共享金鑰（不回傳金鑰本身）
 */
export const handleSharedKeyStatus = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const uid = req.user?.uid;
    if (!uid) {
        fail(res, 401, 'unauthenticated', '未授權');
        return;
    }
    try {
        const db = admin.firestore();
        const [userDoc, sharedDoc] = await Promise.all([db.doc(`users/${uid}`).get(), db.doc('adminConfig/shared').get()]);
        const role = userDoc.data()?.role;
        const shared = sharedDoc.data() || {};
        const listed = Array.isArray(shared.authorizedUsers) && shared.authorizedUsers.includes(uid);
        const hasKey = typeof shared.sharedApiKey === 'string' && shared.sharedApiKey.trim() !== '';
        res.json({ success: true, data: { authorized: (role === 'admin' || role === 'teacher') && listed && hasKey } });
    } catch (error) {
        console.error('[共享金鑰] 查詢授權狀態失敗:', error);
        fail(res, 500, 'status_failed', '查詢授權狀態失敗');
    }
};

/**
 * POST /shared-key/generate：{ prompt, maxOutputTokens? } → { text }
 */
export const handleSharedGenerate = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const uid = req.user?.uid;
    if (!uid) {
        fail(res, 401, 'unauthenticated', '未授權');
        return;
    }

    const body = (req.body ?? {}) as { prompt?: unknown; maxOutputTokens?: unknown };
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    if (!prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
        fail(res, 400, 'bad_prompt', `提示詞需為 1～${MAX_PROMPT_CHARS} 字`);
        return;
    }
    const maxTokens = Number(body.maxOutputTokens);
    const generationConfig = Number.isInteger(maxTokens) && maxTokens > 0 && maxTokens <= 8192
        ? { maxOutputTokens: maxTokens }
        : undefined;

    const quota = await checkQuota(uid);
    if (!quota.allowed) {
        fail(res, 429, 'quota_exceeded', `${quota.message}，明天再試，或到「API 設定」改用自己的金鑰`, {
            dailyUsed: quota.dailyUsed, dailyLimit: quota.dailyLimit,
        });
        return;
    }

    const key = await getSharedKey();
    if (!key) {
        fail(res, 503, 'no_shared_key', '管理員目前沒有設定共享金鑰');
        return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
        const response = await geminiFetch(
            key,
            { contents: [{ parts: [{ text: prompt }] }], ...(generationConfig && { generationConfig }) },
            controller.signal,
        );

        if (!response.ok) {
            const reason: FailReason = response.status === 429 ? 'quota'
                : [400, 401, 403].includes(response.status) ? 'key' : 'other';
            const data = await response.json().catch(() => ({})) as GeminiErrorBody;
            const errorCode = toErrorCode(response.status, data);
            await recordUsage(uid, false, reason, errorCode);
            if (response.status === 429) {
                const retryDelay = data.error?.details?.find((d) => d['@type']?.includes('RetryInfo'))?.retryDelay;
                fail(res, 429, 'gemini_rate_limited', '共享金鑰的額度暫時用完了，請稍後再試', {
                    retryAfterSeconds: retryDelay ? parseInt(retryDelay, 10) || null : null,
                });
                return;
            }
            if (response.status === 400 || response.status === 401 || response.status === 403) {
                console.error('[共享金鑰] Gemini 拒絕共享金鑰，錯誤代碼', errorCode);
                fail(res, 502, 'shared_key_rejected', '共享金鑰目前無法使用，請聯絡管理員');
                return;
            }
            console.error('[共享金鑰] Gemini 回應錯誤，錯誤代碼', errorCode);
            fail(res, 502, 'gemini_error', `AI 服務暫時出錯（${response.status}），請稍後再試`);
            return;
        }

        const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        await recordUsage(uid, Boolean(text), 'other', 'empty');
        res.json({ success: true, data: { text } });
    } catch (error) {
        await recordUsage(uid, false, 'network', 'network');
        const aborted = error instanceof Error && error.name === 'AbortError';
        console.error('[共享金鑰] 呼叫 Gemini 失敗:', aborted ? '逾時' : error);
        fail(res, 504, aborted ? 'timeout' : 'network', 'AI 服務連線逾時，請稍後再試');
    } finally {
        clearTimeout(timer);
    }
};
