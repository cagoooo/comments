import { Response } from 'express';
import * as admin from 'firebase-admin';
import { AuthenticatedRequest, ApiResponse } from '../types';

/** 一次回報最多幾次，避免被灌數字 */
const MAX_PER_REQUEST = 100;

/** 失敗原因分類：key 金鑰無效、quota 額度用完、network 連線逾時、other 其他 */
export const FAIL_REASONS = ['key', 'quota', 'network', 'other'] as const;

/** 錯誤代碼格式：400、400:API_KEY_INVALID、network、empty、unknown */
const ERROR_CODE_PATTERN = /^(\d{3}(:[A-Z_]{1,40})?|network|empty|unknown|other)$/;

const toCount = (value: unknown): number | null => {
    const n = Number(value ?? 0);
    return Number.isInteger(n) && n >= 0 && n <= MAX_PER_REQUEST ? n : null;
};

/**
 * 網頁直接呼叫 Gemini 後回報使用量（POST /usage/record）
 *
 * 評語是瀏覽器用老師自己的金鑰直接向 Gemini 產生，不經過後端，
 * 所以由網頁把「成功幾次、失敗幾次」報上來，記進 users/{uid}/usage/{date}，
 * 使用量儀表板與每日報告才有資料。日期鍵沿用 /generate 的 UTC 日期。
 */
export const handleRecordUsage = async (
    req: AuthenticatedRequest,
    res: Response
): Promise<void> => {
    const userId = req.user?.uid;
    if (!userId) {
        res.status(401).json({ success: false, error: '未授權' } as ApiResponse);
        return;
    }

    const body = (req.body ?? {}) as { success?: unknown; failed?: unknown; reasons?: unknown; codes?: unknown };
    const success = toCount(body.success);
    const failed = toCount(body.failed);
    if (success === null || failed === null || success + failed === 0) {
        res.status(400).json({ success: false, error: `次數需為 0～${MAX_PER_REQUEST} 的整數，且至少一次` } as ApiResponse);
        return;
    }

    // 失敗原因（選填，舊版網頁不會送）：只收認得的分類，總數不超過失敗次數
    const { increment, serverTimestamp } = admin.firestore.FieldValue;
    const failReasons: Record<string, admin.firestore.FieldValue> = {};
    if (body.reasons && typeof body.reasons === 'object') {
        let total = 0;
        for (const key of FAIL_REASONS) {
            const n = toCount((body.reasons as Record<string, unknown>)[key]);
            if (n && total + n <= failed) {
                failReasons[key] = increment(n);
                total += n;
            }
        }
    }

    // Google 回的錯誤代碼（選填）：只收「三位數狀態碼[:英文原因代號]」或幾個固定字，最多 5 種
    const failCodes: Record<string, admin.firestore.FieldValue> = {};
    if (body.codes && typeof body.codes === 'object') {
        let total = 0;
        for (const [code, value] of Object.entries(body.codes as Record<string, unknown>).slice(0, 5)) {
            const n = toCount(value);
            if (n && total + n <= failed && ERROR_CODE_PATTERN.test(code)) {
                failCodes[code] = increment(n);
                total += n;
            }
        }
    }

    try {
        const today = new Date().toISOString().split('T')[0];
        await admin.firestore().doc(`users/${userId}/usage/${today}`).set({
            apiCalls: increment(success + failed),
            successCount: increment(success),
            failedCount: increment(failed),
            ...(Object.keys(failReasons).length > 0 && { failReasons }),
            ...(Object.keys(failCodes).length > 0 && { failCodes }),
            updatedAt: serverTimestamp()
        }, { merge: true });

        res.json({ success: true, data: { date: today, recorded: success + failed } } as ApiResponse);
    } catch (error) {
        console.error('記錄使用量失敗:', error);
        res.status(500).json({ success: false, error: '記錄使用量失敗' } as ApiResponse);
    }
};
