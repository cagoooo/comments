import { Response } from 'express';
import * as admin from 'firebase-admin';
import { AuthenticatedRequest, ApiResponse } from '../types';
import { getUsageStats } from '../services/quota';
import { taipeiDateKey, taipeiYearMonth, shiftDateKey } from '../utils/dateKey';
import { loadSchoolMap, formatSchoolFromMap } from '../utils/schoolName';

const getDb = () => admin.firestore();

/** 把 { 代碼: 次數 } 累加進 target（忽略非數字） */
const addCounts = (target: Record<string, number>, source: unknown): void => {
    if (!source || typeof source !== 'object') return;
    for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
        const n = Number(v) || 0;
        if (n > 0) target[k] = (target[k] || 0) + n;
    }
};

/**
 * 使用量查詢控制器（今日 + 本月配額）
 */
export const handleGetUsage = async (
    req: AuthenticatedRequest,
    res: Response
): Promise<void> => {
    const userId = req.user?.uid;

    if (!userId) {
        res.status(401).json({
            success: false,
            error: '未授權'
        } as ApiResponse);
        return;
    }

    try {
        const stats = await getUsageStats(userId);

        res.json({
            success: true,
            data: {
                daily: stats.daily,
                monthly: stats.monthly,
                isAdmin: stats.isAdmin,
                lastUpdated: new Date().toISOString()
            }
        } as ApiResponse);
    } catch (error) {
        console.error('取得使用量失敗:', error);

        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : '取得使用量失敗'
        } as ApiResponse);
    }
};

/**
 * 取得過去 N 天的使用量歷史（給折線圖 / 圓餅圖用）
 *
 * Query: ?days=30 (1-90，預設 30)
 * 回傳：依日期排序的陣列，含 apiCalls / successCount / failedCount。
 * 沒資料的日期會以 0 補齊（前端不用煩 gap fill）。
 */
export const handleGetUsageHistory = async (
    req: AuthenticatedRequest,
    res: Response
): Promise<void> => {
    const userId = req.user?.uid;

    if (!userId) {
        res.status(401).json({ success: false, error: '未授權' } as ApiResponse);
        return;
    }

    const days = Math.min(Math.max(parseInt(String(req.query.days || '30'), 10) || 30, 1), 90);

    try {
        const db = getDb();

        const endKey = taipeiDateKey();
        const startKey = shiftDateKey(endKey, -(days - 1));

        const snap = await db
            .collection(`users/${userId}/usage`)
            .where('__name__', '>=', startKey)
            .where('__name__', '<=', endKey)
            .get();

        const map = new Map<string, { apiCalls: number; successCount: number; failedCount: number }>();
        const failCodes: Record<string, number> = {};
        snap.forEach(doc => {
            const d = doc.data();
            map.set(doc.id, {
                apiCalls: d.apiCalls || 0,
                successCount: d.successCount || 0,
                failedCount: d.failedCount || 0
            });
            addCounts(failCodes, d.failCodes);
            addCounts(failCodes, d.keyTestCodes);
        });

        // 補齊缺失的日期為 0
        const history: Array<{
            date: string;
            apiCalls: number;
            successCount: number;
            failedCount: number;
        }> = [];

        for (let i = 0; i < days; i++) {
            const key = shiftDateKey(startKey, i);
            const existing = map.get(key) || { apiCalls: 0, successCount: 0, failedCount: 0 };
            history.push({ date: key, ...existing });
        }

        // 聚合本期間的彙整
        const totals = history.reduce(
            (acc, day) => {
                acc.apiCalls += day.apiCalls;
                acc.successCount += day.successCount;
                acc.failedCount += day.failedCount;
                return acc;
            },
            { apiCalls: 0, successCount: 0, failedCount: 0 }
        );

        res.json({
            success: true,
            data: {
                days,
                history,
                totals,
                failCodes,
                lastUpdated: new Date().toISOString()
            }
        } as ApiResponse);
    } catch (error) {
        console.error('取得使用量歷史失敗:', error);
        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : '取得使用量歷史失敗'
        } as ApiResponse);
    }
};

/**
 * 管理員視角：取得本月所有教師的使用量彙整
 *
 * 僅限 admin 角色，回傳 [{ uid, displayName, email, schoolName, monthlyApiCalls, monthlySuccess, monthlyFailed }, ...]
 * 依 monthlyApiCalls 降序排序，前端可直接畫長條圖。
 *
 * 註：使用 collectionGroup 抓所有 `usage/{date}` 子集合，效率 OK（每位老師頂多 ~30 個 doc）。
 */
export const handleGetAdminUsage = async (
    req: AuthenticatedRequest,
    res: Response
): Promise<void> => {
    const userId = req.user?.uid;

    if (!userId) {
        res.status(401).json({ success: false, error: '未授權' } as ApiResponse);
        return;
    }

    try {
        const db = getDb();

        // 驗證 admin 身分
        const callerDoc = await db.doc(`users/${userId}`).get();
        const callerRole = callerDoc.data()?.role;
        if (callerRole !== 'admin') {
            res.status(403).json({ success: false, error: '需要管理員權限' } as ApiResponse);
            return;
        }

        // 本月日期範圍
        const yearMonth = taipeiYearMonth();
        const startKey = `${yearMonth}-01`;
        const endKey = `${yearMonth}-31`;

        // 並行抓所有已審核教師與學校對照表（schools 一次查完，避免每位老師重複查）
        const [usersSnap, schoolMap] = await Promise.all([
            db.collection('users').where('role', 'in', ['admin', 'teacher']).get(),
            loadSchoolMap()
        ]);

        const teachers: Array<{
            uid: string;
            displayName: string;
            email: string;
            schoolName: string;
            role: string;
            monthlyApiCalls: number;
            monthlySuccess: number;
            monthlyFailed: number;
            monthlyKeyTestFailed: number;
            failCodes: Record<string, number>;
            lastFailAt: string | null;
        }> = [];

        // 並行抓每位教師的本月 usage
        await Promise.all(
            usersSnap.docs.map(async (userDoc) => {
                const userData = userDoc.data();
                const uid = userDoc.id;

                const usageSnap = await db
                    .collection(`users/${uid}/usage`)
                    .where('__name__', '>=', startKey)
                    .where('__name__', '<=', endKey)
                    .get();

                let monthlyApiCalls = 0;
                let monthlySuccess = 0;
                let monthlyFailed = 0;
                let monthlyKeyTestFailed = 0;
                let lastFailAt: string | null = null;
                const failCodes: Record<string, number> = {};

                usageSnap.forEach(doc => {
                    const d = doc.data();
                    monthlyApiCalls += d.apiCalls || 0;
                    monthlySuccess += d.successCount || 0;
                    monthlyFailed += d.failedCount || 0;
                    monthlyKeyTestFailed += d.keyTestFailed || 0;
                    addCounts(failCodes, d.failCodes);
                    addCounts(failCodes, d.keyTestCodes);
                    if ((d.failedCount || 0) + (d.keyTestFailed || 0) > 0 && (!lastFailAt || doc.id > lastFailAt)) {
                        lastFailAt = doc.id;
                    }
                });

                teachers.push({
                    uid,
                    displayName: userData.displayName || userData.email || '(未具名)',
                    email: userData.email || '',
                    schoolName: formatSchoolFromMap(userData, schoolMap),
                    role: userData.role || 'teacher',
                    monthlyApiCalls,
                    monthlySuccess,
                    monthlyFailed,
                    monthlyKeyTestFailed,
                    failCodes,
                    lastFailAt
                });
            })
        );

        // 降序排序
        teachers.sort((a, b) => b.monthlyApiCalls - a.monthlyApiCalls);

        // 彙整全局數據與全站本月錯誤代碼排行（含金鑰測試）
        const globalFailCodes: Record<string, number> = {};
        const totals = teachers.reduce(
            (acc, t) => {
                acc.apiCalls += t.monthlyApiCalls;
                acc.success += t.monthlySuccess;
                acc.failed += t.monthlyFailed;
                acc.keyTestFailed += t.monthlyKeyTestFailed;
                addCounts(globalFailCodes, t.failCodes);
                return acc;
            },
            { apiCalls: 0, success: 0, failed: 0, keyTestFailed: 0 }
        );

        res.json({
            success: true,
            data: {
                yearMonth,
                teachers,
                totals,
                failCodes: globalFailCodes,
                activeTeacherCount: teachers.filter(t => t.monthlyApiCalls > 0).length,
                lastUpdated: new Date().toISOString()
            }
        } as ApiResponse);
    } catch (error) {
        console.error('取得管理員使用量失敗:', error);
        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : '取得管理員使用量失敗'
        } as ApiResponse);
    }
};
