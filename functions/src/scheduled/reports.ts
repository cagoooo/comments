import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { notifyDailyReport } from '../services/notify-line';

const getDb = () => admin.firestore();

// LINE secrets — daily report 需要拿到才能推卡
const lineToken = defineSecret('COMMENTS_LINE_CHANNEL_ACCESS_TOKEN');
const lineAdminId = defineSecret('COMMENTS_LINE_ADMIN_USER_ID');
const commentsGoogleChatWebhook = defineSecret('COMMENTS_GOOGLE_CHAT_WEBHOOK');

/**
 * 每日使用量彙整報告（取代 v2.10 之前的 weeklyUsageReport）
 *
 * 每天 21:00 (Asia/Taipei) 推一張 LINE Flex 卡片給管理員，附上：
 * - 活躍教師數 / 總教師數
 * - 今日評語生成總次數
 * - 成功率 + 失敗次數
 * - 今日使用量最高的教師
 *
 * 同時把彙整資料寫進 reports/daily_YYYY-MM-DD 供未來查詢。
 *
 * 失敗率 ≥ 20% 自動升級為 warning 卡（深橘 header），管理員 LINE 一眼看到。
 */
export const dailyUsageReport = onSchedule(
    {
        schedule: '0 21 * * *',           // 每天 21:00 台灣時間（放學後彙整）
        timeZone: 'Asia/Taipei',
        region: 'asia-east1',
        secrets: [lineToken, lineAdminId, commentsGoogleChatWebhook]
    },
    async () => {
        logger.info('開始生成每日使用量報告');

        const db = getDb();
        const today = new Date();
        const todayKey = today.toISOString().split('T')[0]; // YYYY-MM-DD

        // zh-TW 短日期 (5/18)
        const dateLabel = new Intl.DateTimeFormat('zh-TW', {
            timeZone: 'Asia/Taipei',
            month: 'numeric',
            day: 'numeric'
        }).format(today);

        try {
            // 抓所有已審核教師（不含 pending）
            const usersSnapshot = await db
                .collection('users')
                .where('role', 'in', ['admin', 'teacher'])
                .get();

            // 並行抓每位教師今天的 usage doc
            const userStats = await Promise.all(
                usersSnapshot.docs.map(async (userDoc) => {
                    const userData = userDoc.data();
                    const usageDoc = await db
                        .doc(`users/${userDoc.id}/usage/${todayKey}`)
                        .get();
                    const d = usageDoc.data() || {};
                    const createdAt = userData.createdAt?.toDate?.() as Date | undefined;
                    return {
                        userId: userDoc.id,
                        displayName: userData.displayName || userData.email || '(未具名)',
                        email: userData.email || '',
                        apiCalls: d.apiCalls || 0,
                        successCount: d.successCount || 0,
                        failedCount: d.failedCount || 0,
                        failReasons: (d.failReasons || {}) as Record<string, number>,
                        failCodes: (d.failCodes || {}) as Record<string, number>,
                        // 今天才註冊的新老師（全部失敗多半是金鑰還沒設好）
                        isNewToday: createdAt ? createdAt.toISOString().split('T')[0] === todayKey : false,
                    };
                })
            );

            const activeTeachers = userStats.filter(u => u.apiCalls > 0);
            const totalApiCalls = userStats.reduce((sum, u) => sum + u.apiCalls, 0);
            const totalSuccess = userStats.reduce((sum, u) => sum + u.successCount, 0);
            const totalFailed = userStats.reduce((sum, u) => sum + u.failedCount, 0);
            const newTeacherCount = userStats.filter(u => u.isNewToday).length;

            // 失敗原因加總（v2.18.1 起才有，舊紀錄算在「未分類」）
            const failReasons: Record<string, number> = {};
            for (const u of activeTeachers) {
                let known = 0;
                for (const [k, n] of Object.entries(u.failReasons)) {
                    failReasons[k] = (failReasons[k] || 0) + (Number(n) || 0);
                    known += Number(n) || 0;
                }
                if (u.failedCount > known) failReasons.unknown = (failReasons.unknown || 0) + (u.failedCount - known);
            }

            // Google 回的錯誤代碼加總（v2.18.2 起才有）
            const failCodes: Record<string, number> = {};
            for (const u of activeTeachers) {
                for (const [k, n] of Object.entries(u.failCodes)) {
                    failCodes[k] = (failCodes[k] || 0) + (Number(n) || 0);
                }
            }
            const topEntry = (m: Record<string, number>) =>
                Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0];

            // 一整天都沒成功過的老師（卡住了，管理員可能要主動關心）
            const stuckTeachers = activeTeachers
                .filter(u => u.successCount === 0 && u.failedCount > 0)
                .sort((a, b) => b.failedCount - a.failedCount);

            // 最高使用：以成功產生的次數排名，避免把「一直失敗的人」當成最活躍
            const topUser = [...activeTeachers]
                .filter(u => u.successCount > 0)
                .sort((a, b) => b.successCount - a.successCount)[0];

            // 寫進 reports/daily_YYYY-MM-DD（保留歷史，後台可查）
            const reportId = `daily_${todayKey}`;
            await db.doc(`reports/${reportId}`).set({
                type: 'daily',
                date: todayKey,
                generatedAt: admin.firestore.FieldValue.serverTimestamp(),
                totalTeachers: usersSnapshot.size,
                activeTeacherCount: activeTeachers.length,
                totalApiCalls,
                totalSuccessCount: totalSuccess,
                totalFailedCount: totalFailed,
                newTeacherCount,
                failReasons,
                failCodes,
                topUser: topUser ? {
                    userId: topUser.userId,
                    displayName: topUser.displayName,
                    apiCalls: topUser.apiCalls,
                    successCount: topUser.successCount
                } : null,
                userStats: activeTeachers.map(u => ({
                    userId: u.userId,
                    displayName: u.displayName,
                    apiCalls: u.apiCalls,
                    successCount: u.successCount,
                    failedCount: u.failedCount,
                    failReasons: u.failReasons,
                    failCodes: u.failCodes,
                    isNewToday: u.isNewToday
                }))
            });

            logger.info('日報已寫入 Firestore', {
                reportId,
                totalApiCalls,
                activeTeachers: activeTeachers.length
            });

            // 推 LINE Flex 卡片給管理員
            await notifyDailyReport({
                dateLabel,
                activeTeacherCount: activeTeachers.length,
                totalApiCalls,
                successCount: totalSuccess,
                failedCount: totalFailed,
                topUser: topUser ? { displayName: topUser.displayName, calls: topUser.successCount } : null,
                totalTeachers: usersSnapshot.size,
                newTeacherCount,
                failReasons,
                failCodes,
                stuckTeachers: stuckTeachers.map(u => ({
                    displayName: u.displayName,
                    failedCount: u.failedCount,
                    isNewToday: u.isNewToday,
                    mainReason: topEntry(u.failReasons),
                    mainCode: topEntry(u.failCodes)
                }))
            });

            logger.info('日報 LINE 推播完成');
        } catch (error) {
            logger.error('生成每日報告失敗', error);
            throw error;
        }
    }
);

/**
 * 每日清理過期批次任務（保留 7 天）
 * 每天凌晨 3:00 (台灣時間) 執行
 */
export const dailyCleanup = onSchedule(
    {
        schedule: '0 3 * * *',
        timeZone: 'Asia/Taipei',
        region: 'asia-east1'
    },
    async () => {
        logger.info('開始清理過期批次任務');

        const db = getDb();
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        try {
            const expiredJobs = await db
                .collection('batchJobs')
                .where('createdAt', '<', sevenDaysAgo)
                .get();

            const batch = db.batch();
            let deleteCount = 0;

            expiredJobs.forEach(doc => {
                batch.delete(doc.ref);
                deleteCount++;
            });

            if (deleteCount > 0) {
                await batch.commit();
                logger.info(`已刪除 ${deleteCount} 個過期批次任務`);
            } else {
                logger.info('沒有需要清理的過期任務');
            }
        } catch (error) {
            logger.error('清理過期任務失敗', error);
            throw error;
        }
    }
);
