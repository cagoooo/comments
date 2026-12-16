import * as admin from 'firebase-admin';
import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';

/**
 * 只有「管理員」或「管理員勾選授權共享金鑰的教師」可以使用後端的 Gemini 金鑰。
 *
 * 授權名單在 adminConfig/shared.authorizedUsers，只有管理員能改（見 firestore.rules）。
 * 不用使用者自己填的學校欄位判斷，因為那是本人可以修改的資料。
 * 必須放在 validateFirebaseIdToken 之後。
 */
export const requireSharedKeyAccess = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
): Promise<void> => {
    const uid = req.user?.uid;
    if (!uid) {
        res.status(401).json({ success: false, error: '未授權' });
        return;
    }

    try {
        const db = admin.firestore();
        const [userDoc, sharedDoc] = await Promise.all([
            db.doc(`users/${uid}`).get(),
            db.doc('adminConfig/shared').get(),
        ]);
        const role = userDoc.data()?.role;
        const authorized = sharedDoc.data()?.authorizedUsers;

        if (role === 'admin' || (role === 'teacher' && Array.isArray(authorized) && authorized.includes(uid))) {
            next();
            return;
        }

        console.warn('[共享金鑰] 拒絕未授權使用', { uid, role: role || '(無資料)', path: req.path });
        res.status(403).json({ success: false, error: '尚未獲得管理員授權使用共享金鑰，請使用自己的 API Key' });
    } catch (error) {
        console.error('[共享金鑰] 授權檢查失敗:', error);
        res.status(500).json({ success: false, error: '授權檢查失敗' });
    }
};
