import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as admin from 'firebase-admin';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { validateFirebaseIdToken } from './middleware/auth';
import { requireSharedKeyAccess } from './middleware/sharedKeyAccess';
import { handleGenerate } from './controllers/generate';
import { handleAdjust } from './controllers/adjust';
import { handleGetUsage, handleGetUsageHistory, handleGetAdminUsage } from './controllers/usage';
import { handleCreateBatch, handleGetBatchStatus } from './controllers/batch';
import { handleRecordUsage } from './controllers/usageRecord';
import { handleKeyHelp } from './controllers/usageHelp';
import { handleSharedKeyStatus, handleSharedGenerate } from './controllers/sharedGemini';

// 定義 Secret
const geminiApiKey = defineSecret('GEMINI_API_KEY');
const lineToken = defineSecret('COMMENTS_LINE_CHANNEL_ACCESS_TOKEN');
const lineAdminId = defineSecret('COMMENTS_LINE_ADMIN_USER_ID');
const smallToolsChatWebhook = defineSecret('SMALL_TOOLS_CHAT_WEBHOOK_URL');

// 初始化 Firebase Admin
admin.initializeApp();

// 建立 Express 應用
const app = express();

// 中介層
app.use(cors({ origin: true }));
app.use(express.json());

// API 路由（需要驗證）
app.post('/generate', validateFirebaseIdToken, requireSharedKeyAccess, handleGenerate);
app.post('/adjust', validateFirebaseIdToken, requireSharedKeyAccess, handleAdjust);
app.get('/usage', validateFirebaseIdToken, handleGetUsage);
app.get('/usage/history', validateFirebaseIdToken, handleGetUsageHistory);
app.get('/usage/admin', validateFirebaseIdToken, handleGetAdminUsage);
app.post('/usage/record', validateFirebaseIdToken, handleRecordUsage);
app.post('/usage/help', validateFirebaseIdToken, handleKeyHelp);
app.post('/batch', validateFirebaseIdToken, requireSharedKeyAccess, handleCreateBatch);
app.get('/batch/:jobId', validateFirebaseIdToken, handleGetBatchStatus);

// 共享金鑰代理：被授權的老師由後端代為呼叫 Gemini，金鑰不送到瀏覽器
app.get('/shared-key/status', validateFirebaseIdToken, handleSharedKeyStatus);
app.post('/shared-key/generate', validateFirebaseIdToken, requireSharedKeyAccess, handleSharedGenerate);

// 健康檢查端點（不需驗證）
app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 匯出為 Cloud Functions v2
export const api = onRequest(
    {
        region: 'asia-east1',
        timeoutSeconds: 120,
        memory: '256MiB',
        secrets: [geminiApiKey, lineToken, lineAdminId, smallToolsChatWebhook]
    },
    app
);

// 匯出定時任務（dailyUsageReport 取代 v2.10 之前的 weeklyUsageReport）
export { dailyUsageReport, dailyCleanup } from './scheduled/reports';

// 匯出使用者生命週期 LINE 通知 (Firestore triggers)
export { onUserCreated, onUserUpdated } from './triggers/userEvents';
