import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { notifyDailyReport } from '../services/notify-line';
import { taipeiDateKey, shiftDateKey } from '../utils/dateKey';
import { keyStageOf, KEY_STEPS_SINCE, KeyStage } from '../utils/keyProgress';
import { loadSchoolMap, formatSchoolFromMap } from '../utils/schoolName';

const getDb = () => admin.firestore();

/** 把幾個 { 代碼: 次數 } 合併成一個 */
const mergeCounts = (...sources: unknown[]): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const src of sources) {
        if (!src || typeof src !== 'object') continue;
        for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
            const n = Number(v) || 0;
            if (n > 0) out[k] = (out[k] || 0) + n;
        }
    }
    return out;
};

// 通知 secrets — 每日使用日報送小工具專屬聊天室
const lineToken = defineSecret('COMMENTS_LINE_CHANNEL_ACCESS_TOKEN');
const lineAdminId = defineSecret('COMMENTS_LINE_ADMIN_USER_ID');
const smallToolsChatWebhook = defineSecret('SMALL_TOOLS_CHAT_WEBHOOK_URL');

/**
 * 每日使用量彙整報告（取代 v2.10 之前的 weeklyUsageReport）
 *
 * v2.19.0 起：每天早上 07:30（台灣時間）報告「昨天一整天」。
 * 以前是晚上 21:00 報當天，加上使用紀錄用世界標準時間換日，
 * 台灣晚上 9 點到隔天早上 8 點的使用永遠不會出現在任何日報裡。
 *
 * 卡片內容：活躍教師、評語生成次數、成功率、失敗原因與錯誤代碼、
 * 新老師設定金鑰走到哪一步、整天都沒成功的老師（含只卡在金鑰測試的人）、最高使用（以成功次數排名）。
 * 同時把彙整資料寫進 reports/daily_YYYY-MM-DD 供未來查詢。
 * 失敗率 ≥ 20% 自動升級為 warning 卡。
 */
export const dailyUsageReport = onSchedule(
    {
        schedule: '30 7 * * *',           // 每天 07:30 台灣時間，報告昨天一整天
        timeZone: 'Asia/Taipei',
        region: 'asia-east1',
        secrets: [lineToken, lineAdminId, smallToolsChatWebhook]
    },
    async () => {
        logger.info('開始生成每日使用量報告');

        const db = getDb();
        // 報告的是「昨天」（台灣時間）
        const todayKey = shiftDateKey(taipeiDateKey(), -1); // YYYY-MM-DD
        const [, month, day] = todayKey.split('-').map(Number);
        const dateLabel = `${month}/${day}`;

        try {
            // 並行抓所有已審核教師（不含 pending）與學校對照表
            const [usersSnapshot, schoolMap, sharedDoc] = await Promise.all([
                db.collection('users').where('role', 'in', ['admin', 'teacher']).get(),
                loadSchoolMap(),
                db.doc('adminConfig/shared').get()
            ]);
            const sharedUsers = new Set<string>(sharedDoc.data()?.authorizedUsers || []);

            // 並行抓每位教師那天的 usage doc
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
                        schoolName: formatSchoolFromMap(userData, schoolMap),
                        email: userData.email || '',
                        apiCalls: d.apiCalls || 0,
                        successCount: d.successCount || 0,
                        failedCount: d.failedCount || 0,
                        keyTestSuccess: d.keyTestSuccess || 0,
                        keyTestFailed: d.keyTestFailed || 0,
                        keySteps: (d.keySteps || {}) as Record<string, number>,
                        failReasons: (d.failReasons || {}) as Record<string, number>,
                        failCodes: mergeCounts(d.failCodes, d.keyTestCodes),
                        // 那天才註冊的新老師（全部失敗多半是金鑰還沒設好）
                        isNewToday: createdAt ? taipeiDateKey(createdAt) === todayKey : false,
                    };
                })
            );

            const activeTeachers = userStats.filter(u => u.apiCalls > 0);
            const totalApiCalls = userStats.reduce((sum, u) => sum + u.apiCalls, 0);
            const totalSuccess = userStats.reduce((sum, u) => sum + u.successCount, 0);
            const totalFailed = userStats.reduce((sum, u) => sum + u.failedCount, 0);
            const newTeacherCount = userStats.filter(u => u.isNewToday).length;
            const keyTestFailed = userStats.reduce((sum, u) => sum + u.keyTestFailed, 0);

            // 當天新加入的老師，設定金鑰走到哪一步（用共享金鑰的人不用設定，不算）
            const keyProgress: Partial<Record<KeyStage, number>> = {};
            if (todayKey >= KEY_STEPS_SINCE) {
                for (const u of userStats) {
                    if (!u.isNewToday || sharedUsers.has(u.userId)) continue;
                    const stage = keyStageOf(u);
                    keyProgress[stage] = (keyProgress[stage] || 0) + 1;
                }
            }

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

            // Google 回的錯誤代碼加總（v2.18.2 起才有；含金鑰測試）
            const failCodes: Record<string, number> = {};
            for (const u of userStats) {
                for (const [k, n] of Object.entries(u.failCodes)) {
                    failCodes[k] = (failCodes[k] || 0) + (Number(n) || 0);
                }
            }
            const topEntry = (m: Record<string, number>) =>
                Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0];

            // 一整天都沒成功過的老師（含只卡在「測試金鑰」這一步的人）
            const stuckTeachers = userStats
                .filter(u => u.successCount === 0 && u.keyTestSuccess === 0 && u.failedCount + u.keyTestFailed > 0)
                .map(u => ({ ...u, totalFailed: u.failedCount + u.keyTestFailed }))
                .sort((a, b) => b.totalFailed - a.totalFailed);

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
                keyTestFailed,
                keyProgress,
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
                keyTestFailed,
                keyProgress,
                stuckTeachers: stuckTeachers.map(u => ({
                    displayName: u.displayName,
                    schoolName: u.schoolName,
                    failedCount: u.totalFailed,
                    keyTestOnly: u.apiCalls === 0,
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
