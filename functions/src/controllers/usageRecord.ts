import { Response } from 'express';
import * as admin from 'firebase-admin';
import { AuthenticatedRequest, ApiResponse } from '../types';

/** 一次回報最多幾次，避免被灌數字 */
const MAX_PER_REQUEST = 100;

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

    const body = (req.body ?? {}) as { success?: unknown; failed?: unknown };
    const success = toCount(body.success);
    const failed = toCount(body.failed);
    if (success === null || failed === null || success + failed === 0) {
        res.status(400).json({ success: false, error: `次數需為 0～${MAX_PER_REQUEST} 的整數，且至少一次` } as ApiResponse);
        return;
    }

    try {
        const today = new Date().toISOString().split('T')[0];
        const { increment, serverTimestamp } = admin.firestore.FieldValue;
        await admin.firestore().doc(`users/${userId}/usage/${today}`).set({
            apiCalls: increment(success + failed),
            successCount: increment(success),
            failedCount: increment(failed),
            updatedAt: serverTimestamp()
        }, { merge: true });

        res.json({ success: true, data: { date: today, recorded: success + failed } } as ApiResponse);
    } catch (error) {
        console.error('記錄使用量失敗:', error);
        res.status(500).json({ success: false, error: '記錄使用量失敗' } as ApiResponse);
    }
};
