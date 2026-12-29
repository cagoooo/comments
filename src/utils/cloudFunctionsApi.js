/**
 * Cloud Functions API 客戶端
 * 透過 Cloud Functions 呼叫 Gemini API（API Key 安全存放於後端）
 */

import { auth } from '../firebase';
import { appCheck } from '../firebase/config';
import { getToken as getAppCheckToken } from 'firebase/app-check';

// Cloud Functions API 基礎 URL
const getApiBaseUrl = () => {
    // 檢查是否使用本地模擬器
    if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATOR === 'true') {
        return 'http://127.0.0.1:5001/comments-67079/asia-east1/api';
    }
    // 生產環境 URL
    return 'https://api-o7l7hehf7q-de.a.run.app';
};

/**
 * 取得當前用戶的 ID Token
 */
const getIdToken = async () => {
    const user = auth.currentUser;
    if (!user) {
        throw new Error('用戶未登入');
    }
    return await user.getIdToken();
};

/**
 * 取得 App Check token（若未啟用 App Check 則回 null，best-effort）
 *
 * - getAppCheck() 未初始化會 throw，吞錯回 null
 * - 之後 fetch 在 token 為 null 時就不加 X-Firebase-AppCheck header
 * - 後端依 APP_CHECK_MODE 決定要不要 block
 */
const safeGetAppCheckToken = async () => {
    if (!appCheck) return null;
    try {
        const result = await getAppCheckToken(appCheck, /* forceRefresh */ false);
        return result?.token || null;
    } catch {
        return null;
    }
};

/**
 * 組合 fetch headers（含 ID token + App Check token，若有）
 */
const buildHeaders = async (extra = {}) => {
    const [idToken, appCheckToken] = await Promise.all([
        getIdToken(),
        safeGetAppCheckToken(),
    ]);
    const headers = {
        'Authorization': `Bearer ${idToken}`,
        ...extra,
    };
    if (appCheckToken) {
        headers['X-Firebase-AppCheck'] = appCheckToken;
    }
    return headers;
};

/**
 * 呼叫 Cloud Functions API（POST，含 body）
 */
const callApi = async (endpoint, data) => {
    const baseUrl = getApiBaseUrl();
    const headers = await buildHeaders({ 'Content-Type': 'application/json' });

    const response = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!result.success) {
        throw new Error(result.error || 'API 呼叫失敗');
    }

    return result.data;
};

/**
 * 呼叫 Cloud Functions API（GET，含 query string）
 */
const getApi = async (endpoint, params = {}) => {
    const baseUrl = getApiBaseUrl();
    const headers = await buildHeaders();

    const qs = new URLSearchParams(params).toString();
    const url = `${baseUrl}${endpoint}${qs ? `?${qs}` : ''}`;

    const response = await fetch(url, {
        method: 'GET',
        headers
    });

    const result = await response.json();

    if (!result.success) {
        throw new Error(result.error || 'API 呼叫失敗');
    }

    return result.data;
};

/**
 * 透過 Cloud Functions 生成評語
 */
export const callCloudFunctionGenerate = async (name, traits, styles = [], extraSettings = {}) => {
    try {
        const data = await callApi('/generate', {
            name,
            traits,
            styles,
            tone: extraSettings.tone || 'normal',
            wordCount: extraSettings.wordCount || 80
        });
        return data.comment;
    } catch (error) {
        console.error('Cloud Functions 生成失敗:', error);
        return `❌ ${error.message}`;
    }
};

/**
 * 透過 Cloud Functions 調整評語
 */
export const callCloudFunctionAdjust = async (originalComment, adjustType, tone = 3) => {
    try {
        const data = await callApi('/adjust', {
            originalComment,
            adjustType,
            tone
        });
        return data.comment;
    } catch (error) {
        console.error('Cloud Functions 調整失敗:', error);
        return `❌ ${error.message}`;
    }
};

/**
 * 檢查 Cloud Functions 健康狀態
 */
export const checkCloudFunctionHealth = async () => {
    try {
        const baseUrl = getApiBaseUrl();
        const response = await fetch(`${baseUrl}/health`);
        const data = await response.json();
        return data.status === 'ok';
    } catch {
        return false;
    }
};

/**
 * 取得本人的今日 + 本月配額狀態
 * @returns {Promise<{ daily, monthly, isAdmin, lastUpdated }>}
 */
export const fetchUsageQuota = async () => {
    return await getApi('/usage');
};

/**
 * 取得本人過去 N 天使用量歷史（30 天用於折線/圓餅圖）
 * @param {number} days 1-90，預設 30
 * @returns {Promise<{ days, history, totals, lastUpdated }>}
 *   history: [{ date, apiCalls, successCount, failedCount }]
 *   totals:  { apiCalls, successCount, failedCount }
 */
export const fetchUsageHistory = async (days = 30) => {
    return await getApi('/usage/history', { days });
};

/**
 * 管理員視角：取得本月所有教師使用量彙整（長條圖用）
 * @returns {Promise<{ yearMonth, teachers, totals, activeTeacherCount, lastUpdated }>}
 *   teachers: [{ uid, displayName, email, schoolName, role, monthlyApiCalls, monthlySuccess, monthlyFailed }]
 */
export const fetchAdminUsage = async () => {
    return await getApi('/usage/admin');
};

// ── 使用量回報 ────────────────────────────────────────────────
// 評語是瀏覽器直接呼叫 Gemini 產生的，後端看不到，所以每次呼叫後在這裡記一筆，
// 湊一小段時間再一次送給後端（批次產生 30 位學生不會打 30 次後端）。
// 回報失敗只略過，不影響產生評語，也不重送（避免重複計算）。
const USAGE_FLUSH_DELAY = 3000;
const USAGE_FLUSH_AT = 20;
const emptyUsage = () => ({ success: 0, failed: 0, reasons: {}, codes: {} });
let pendingUsage = emptyUsage();
let usageTimer = null;

const flushUsage = async () => {
    clearTimeout(usageTimer);
    usageTimer = null;
    const batch = pendingUsage;
    if (batch.success + batch.failed === 0) return;
    pendingUsage = emptyUsage();
    try {
        const headers = await buildHeaders({ 'Content-Type': 'application/json' });
        await fetch(`${getApiBaseUrl()}/usage/record`, {
            method: 'POST',
            headers,
            body: JSON.stringify(batch),
            keepalive: true, // 關掉分頁時也盡量送出
        });
    } catch (error) {
        console.warn('使用量回報失敗（不影響評語）:', error);
    }
};

/**
 * 記錄一次 Gemini 呼叫結果
 * @param {boolean} ok - 是否成功產生內容
 * @param {'key'|'quota'|'network'|'other'} [reason] - 失敗原因
 * @param {string} [code] - Google 回的錯誤代碼，例如 400:API_KEY_INVALID、429:RESOURCE_EXHAUSTED、network
 */
export const reportGeminiUsage = (ok, reason, code) => {
    pendingUsage[ok ? 'success' : 'failed'] += 1;
    if (!ok) {
        const k = reason || 'other';
        pendingUsage.reasons[k] = (pendingUsage.reasons[k] || 0) + 1;
        const c = code || 'unknown';
        pendingUsage.codes[c] = (pendingUsage.codes[c] || 0) + 1;
    }
    if (pendingUsage.success + pendingUsage.failed >= USAGE_FLUSH_AT) {
        flushUsage();
        return;
    }
    if (!usageTimer) usageTimer = setTimeout(flushUsage, USAGE_FLUSH_DELAY);
};

/**
 * 回報一次「API 設定」裡的金鑰測試結果（不算進評語生成次數）
 * 讓管理員知道誰卡在設定金鑰這一步；失敗達一定次數後端會即時通知管理員
 * @param {boolean} ok
 * @param {string} [code] - 錯誤代碼，例如 400:API_KEY_INVALID
 */
export const reportKeyTest = async (ok, code) => {
    try {
        const headers = await buildHeaders({ 'Content-Type': 'application/json' });
        await fetch(`${getApiBaseUrl()}/usage/record`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ success: 0, failed: 0, keyTest: { ok, ...(code && { code }) } }),
            keepalive: true,
        });
    } catch (error) {
        console.warn('金鑰測試結果回報失敗（不影響設定）:', error);
    }
};

const sentKeySteps = new Set();

/**
 * 回報設定金鑰走到哪一步，讓管理員知道新老師停在哪裡（同一人同一天每步只送一次）
 * 只送步驟名稱，不送金鑰或貼上的內容
 * @param {'open'|'link'|'format'} step - 打開設定／去申請金鑰／貼到的不是金鑰
 */
export const reportKeyStep = async (step) => {
    const id = `${auth.currentUser?.uid}:${new Date().toDateString()}:${step}`;
    if (sentKeySteps.has(id)) return;
    sentKeySteps.add(id);
    try {
        const headers = await buildHeaders({ 'Content-Type': 'application/json' });
        await fetch(`${getApiBaseUrl()}/usage/record`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ success: 0, failed: 0, keyStep: step }),
            keepalive: true,
        });
    } catch (error) {
        console.warn('設定步驟回報失敗（不影響設定）:', error);
    }
};

/**
 * 老師在「API 設定」按「請管理員協助」→ 通知管理員（每人每天一次）
 * 只送錯誤代碼，不送金鑰；姓名、學校、信箱由後端從帳號資料帶出
 * @param {string} code - 錯誤代碼，例如 403:PROJECT_DENIED
 * @returns {Promise<{ alreadySent: boolean }>}
 */
export const requestKeyHelp = async (code) => {
    const headers = await buildHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${getApiBaseUrl()}/usage/help`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...(code && { code }) }),
    });
    if (!response.ok) throw new Error(`通知管理員失敗（${response.status}）`);
    const json = await response.json();
    return { alreadySent: Boolean(json?.data?.alreadySent) };
};

if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushUsage();
    });
}

// ── 共享金鑰（管理員授權的老師）─────────────────────────────────
// 共享金鑰只在後端，老師的瀏覽器只送提示詞、拿回文字。

/** 目前登入者是否被授權使用共享金鑰 → boolean（查不到一律當作沒有） */
export const fetchSharedKeyStatus = async () => {
    const headers = await buildHeaders();
    const response = await fetch(`${getApiBaseUrl()}/shared-key/status`, { headers });
    if (!response.ok) throw new Error(`查詢共享授權失敗（${response.status}）`);
    const json = await response.json();
    return Boolean(json?.data?.authorized);
};

/**
 * 用共享金鑰產生內容 → { ok, status, text, retryDelayMs, message }
 * 網路斷線會丟出錯誤，由呼叫端重試。
 */
export const callSharedGemini = async (prompt, { maxOutputTokens } = {}) => {
    const headers = await buildHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${getApiBaseUrl()}/shared-key/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ prompt, ...(maxOutputTokens && { maxOutputTokens }) }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
        const retryAfter = json?.retryAfterSeconds;
        return {
            ok: false,
            status: response.status,
            code: json?.code,
            message: json?.error,
            // 只有 Gemini 本身忙線才值得等；每日上限用完就不用等了
            retryDelayMs: json?.code === 'gemini_rate_limited' && retryAfter ? retryAfter * 1000 : null,
        };
    }
    return { ok: true, status: 200, text: json?.data?.text || '' };
};
