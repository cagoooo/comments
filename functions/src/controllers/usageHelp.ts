import { Response } from 'express';
import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { taipeiDateKey } from '../utils/dateKey';
import { resolveSchoolDisplay } from '../utils/schoolName';
import { notifyAdminCard, errorCodeHint } from '../services/notify-line';
import { AuthenticatedRequest, ApiResponse } from '../types';
import { ERROR_CODE_PATTERN } from './usageRecord';

/**
 * 老師在「API 設定」按「請管理員協助」（POST /usage/help，{ code? }）
 *
 * 403 這類錯誤重試也不會好，老師通常試一兩次就離開，達不到 stuckAlert 的 5 次門檻，
 * 所以讓老師自己按一下，管理員馬上收得到。
 * - 每位老師每天最多通知一次（transaction 寫 helpRequestedAt）
 * - 同時寫 stuckAlertSentAt，避免同一天又收到「有老師卡住了」
 * - 不收也不記錄金鑰
 */
export const handleKeyHelp = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?.uid;
    if (!userId) {
        res.status(401).json({ success: false, error: '未授權' } as ApiResponse);
        return;
    }

    const raw = ((req.body ?? {}) as { code?: unknown }).code;
    const code = typeof raw === 'string' && ERROR_CODE_PATTERN.test(raw) ? raw : '';

    try {
        const db = admin.firestore();
        const user = (await db.doc(`users/${userId}`).get()).data() || {};
        if (user.role !== 'teacher' && user.role !== 'admin') {
            res.status(403).json({ success: false, error: '帳號尚未開通' } as ApiResponse);
            return;
        }

        const dateKey = taipeiDateKey();
        const usageRef = db.doc(`users/${userId}/usage/${dateKey}`);
        const isFirst = await db.runTransaction(async (tx) => {
            const snap = await tx.get(usageRef);
            if (snap.data()?.helpRequestedAt) return false;
            const now = admin.firestore.FieldValue.serverTimestamp();
            tx.set(usageRef, { helpRequestedAt: now, stuckAlertSentAt: now }, { merge: true });
            return true;
        });
        if (!isFirst) {
            res.json({ success: true, data: { alreadySent: true } } as ApiResponse);
            return;
        }

        const school = await resolveSchoolDisplay(
            user.schoolId,
            user.customSchoolName,
            user.customSchoolCity,
            user.schoolName
        );
        const createdAt = user.createdAt?.toDate?.() as Date | undefined;
        const isNewToday = createdAt ? taipeiDateKey(createdAt) === dateKey : false;
        const hint = errorCodeHint(code);

        await notifyAdminCard({
            status: 'warning',
            title: '老師請求協助設定金鑰',
            appName: '評語產生器',
            fields: [
                { icon: '👤', label: '老師', value: `${user.displayName || '(未具名)'}${isNewToday ? '（今天新加入）' : ''}` },
                ...(school.fullName ? [{ icon: '🏫', label: '學校', value: school.fullName }] : []),
                ...(user.email ? [{ icon: '📧', label: '信箱', value: String(user.email) }] : []),
                ...(code ? [{ icon: '🔎', label: '卡在哪裡', value: hint ? `${hint}（${code}）` : code }] : []),
            ],
            footerNote: '老師自己按「請管理員協助」，每人每天最多一次',
            chatChannel: 'smallTools',
        });
        logger.info('老師請求協助設定金鑰', { userId: userId.substring(0, 8), code });

        res.json({ success: true, data: { alreadySent: false } } as ApiResponse);
    } catch (error) {
        logger.error('請求協助失敗', { msg: error instanceof Error ? error.message : String(error) });
        res.status(500).json({ success: false, error: '通知管理員失敗' } as ApiResponse);
    }
};
