import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { notifyAdminCard, errorCodeHint } from './notify-line';
import { taipeiDateKey } from '../utils/dateKey';
import { resolveSchoolDisplay } from '../utils/schoolName';

/**
 * 老師「卡住了」就立刻通知管理員（Google Chat），不用等隔天早上的日報
 *
 * 條件（同一天、同一位老師）：
 * - 一次都沒成功（評語沒成功、金鑰測試也沒成功）
 * - 金鑰無效／額度用完類的失敗 ＋ 金鑰測試失敗 累積達 STUCK_THRESHOLD 次
 * 每位老師每天最多通知一次（用 transaction 在 usage 文件記 stuckAlertSentAt）。
 */
const STUCK_THRESHOLD = 5;

const topEntry = (m: Record<string, number> | undefined): string | undefined =>
    Object.entries(m || {}).sort((a, b) => b[1] - a[1])[0]?.[0];

export const maybeAlertStuckTeacher = async (userId: string): Promise<void> => {
    try {
        const db = admin.firestore();
        const dateKey = taipeiDateKey();
        const usageRef = db.doc(`users/${userId}/usage/${dateKey}`);

        const usage = await db.runTransaction(async (tx) => {
            const snap = await tx.get(usageRef);
            const d = snap.data() || {};
            if (d.stuckAlertSentAt) return null;
            if ((d.successCount || 0) > 0 || (d.keyTestSuccess || 0) > 0) return null;
            const blockers = (d.failReasons?.key || 0) + (d.failReasons?.quota || 0) + (d.keyTestFailed || 0);
            if (blockers < STUCK_THRESHOLD) return null;
            tx.set(usageRef, { stuckAlertSentAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            return d;
        });
        if (!usage) return;

        const userDoc = await db.doc(`users/${userId}`).get();
        const user = userDoc.data() || {};
        const school = await resolveSchoolDisplay(
            user.schoolId,
            user.customSchoolName,
            user.customSchoolCity,
            user.schoolName
        );
        const createdAt = user.createdAt?.toDate?.() as Date | undefined;
        const isNewToday = createdAt ? taipeiDateKey(createdAt) === dateKey : false;

        const codes: Record<string, number> = { ...(usage.failCodes || {}) };
        for (const [k, n] of Object.entries((usage.keyTestCodes || {}) as Record<string, number>)) {
            codes[k] = (codes[k] || 0) + n;
        }
        const mainCode = topEntry(codes);
        const failed = (usage.failedCount || 0) + (usage.keyTestFailed || 0);

        await notifyAdminCard({
            status: 'warning',
            title: '有老師卡住了',
            appName: '評語產生器',
            fields: [
                { icon: '👤', label: '老師', value: `${user.displayName || '(未具名)'}${isNewToday ? '（今天新加入）' : ''}` },
                ...(school.fullName ? [{ icon: '🏫', label: '學校', value: school.fullName }] : []),
                { icon: '❌', label: '今天失敗', value: `${failed} 次，一次都沒成功` },
                ...(mainCode ? [{ icon: '🔎', label: '主要錯誤', value: `${mainCode}${errorCodeHint(mainCode) ? `（${errorCodeHint(mainCode)}）` : ''}` }] : []),
                ...((usage.keyTestFailed || 0) > 0 ? [{ icon: '🔑', label: '金鑰測試', value: `失敗 ${usage.keyTestFailed} 次` }] : []),
            ],
            footerNote: '同一位老師每天只通知一次，可以主動私訊協助設定金鑰',
            chatChannel: 'smallTools',
        });
        logger.info('已通知管理員：老師卡住', { userId: userId.substring(0, 8), mainCode, failed });
    } catch (error) {
        logger.warn('卡住通知失敗（不影響使用）', { msg: error instanceof Error ? error.message : String(error) });
    }
};
