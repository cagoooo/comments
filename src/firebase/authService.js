/**
 * 使用者認證服務
 * Google 登入、登出、使用者狀態管理
 */
import {
    signInWithPopup,
    signOut as firebaseSignOut,
    onAuthStateChanged
} from 'firebase/auth';
import {
    doc,
    getDoc,
    setDoc,
    collection,
    onSnapshot,
    serverTimestamp,
    query,
    orderBy,
    updateDoc,
    deleteDoc
} from 'firebase/firestore';
import { auth, googleProvider, db } from './config';
import { classService, schoolService } from './firestoreService';
import { USER_ROLES } from './roles';

// 管理員 Email（寫死在 code 中做基本驗證，Firestore 規則會再驗證一次）
const ADMIN_EMAIL = 'cagooo@gmail.com';

// 註冊到一半失敗再按一次時，沿用剛才已經建好的學校和班級，不會重複建立
const createdInSignup = new Map();
const createOnce = async (key, create) => {
    if (!createdInSignup.has(key)) createdInSignup.set(key, await create());
    return createdInSignup.get(key);
};

// 集合名稱
const COLLECTIONS = {
    USERS: 'users'
};


/**
 * 認證服務
 */
export const authService = {
    /**
     * 取得當前使用者
     */
    getCurrentUser: () => auth.currentUser,

    /**
     * 訂閱認證狀態變化
     */
    onAuthStateChange: (callback) => {
        return onAuthStateChanged(auth, async (user) => {
            if (user) {
                // 取得或建立使用者資料
                const userData = await userService.getOrCreate(user);
                callback({ ...user, ...userData });
            } else {
                callback(null);
            }
        });
    },

    /**
     * Google 登入
     */
    signInWithGoogle: async () => {
        try {
            const result = await signInWithPopup(auth, googleProvider);
            const user = result.user;

            // 建立或更新使用者資料
            await userService.getOrCreate(user);

            return { success: true, user };
        } catch (error) {
            console.error('Google 登入失敗:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * 登出
     */
    signOut: async () => {
        try {
            // 清除 localStorage 中的 API Key，確保帳號隔離
            localStorage.removeItem('gemini_api_key');
            localStorage.removeItem('gemini_shared_mode');

            await firebaseSignOut(auth);
            return { success: true };
        } catch (error) {
            console.error('登出失敗:', error);
            return { success: false, error: error.message };
        }
    }
};

/**
 * 使用者資料服務
 */
export const userService = {
    /**
     * 取得或建立使用者資料
     */
    getOrCreate: async (authUser) => {
        const userRef = doc(db, COLLECTIONS.USERS, authUser.uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            // 更新最後登入時間
            await setDoc(userRef, {
                lastLoginAt: serverTimestamp()
            }, { merge: true });

            return { id: userSnap.id, ...userSnap.data() };
        }

        // 建立新使用者
        const isAdmin = authUser.email === ADMIN_EMAIL;
        const newUser = {
            uid: authUser.uid,
            email: authUser.email,
            displayName: authUser.displayName || '未命名',
            photoURL: authUser.photoURL || null,
            role: isAdmin ? USER_ROLES.ADMIN : USER_ROLES.PENDING_INFO,
            assignedClasses: [], // 指派的班級 ID 列表
            requestedSchoolId: null,  // 用戶申請的學校 ID
            requestedClasses: [],     // 用戶申請的班級名稱列表
            createdAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
            approvedAt: isAdmin ? serverTimestamp() : null,
            approvedBy: isAdmin ? 'system' : null
        };

        await setDoc(userRef, newUser);
        return { id: authUser.uid, ...newUser };
    },

    /**
     * 取得使用者資料
     */
    get: async (uid) => {
        const userRef = doc(db, COLLECTIONS.USERS, uid);
        const userSnap = await getDoc(userRef);
        return userSnap.exists() ? { id: userSnap.id, ...userSnap.data() } : null;
    },

    /**
     * 訂閱所有使用者（管理員用）
     */
    subscribeAll: (callback) => {
        const usersRef = collection(db, COLLECTIONS.USERS);
        const q = query(usersRef, orderBy('createdAt', 'desc'));

        return onSnapshot(q, (snapshot) => {
            const users = [];
            snapshot.forEach((doc) => {
                users.push({ id: doc.id, ...doc.data() });
            });
            callback(users);
        }, (error) => {
            console.error('使用者訂閱錯誤:', error);
        });
    },

    /**
     * 審核使用者（管理員用）
     * @param {string} uid - 使用者 ID
     * @param {string[]} assignedClasses - 指派的班級 ID 陣列
     * @param {string|null} schoolId - 指派的學校 ID
     * @param {Object|null} customSchoolInfo - 自訂學校資訊 { name, city }
     */
    approve: async (uid, assignedClasses = [], schoolId = null, customSchoolInfo = null) => {
        try {
            const userRef = doc(db, COLLECTIONS.USERS, uid);
            const updateData = {
                role: USER_ROLES.TEACHER,
                assignedClasses,
                approvedAt: serverTimestamp(),
                approvedBy: auth.currentUser?.uid || 'unknown'
            };

            if (schoolId) {
                updateData.schoolId = schoolId;
                // 如果選擇了現有學校，清除自訂學校資訊
                updateData.customSchoolName = null;
                updateData.customSchoolCity = null;
            } else if (customSchoolInfo) {
                // 使用自訂學校資訊
                updateData.schoolId = null;
                updateData.customSchoolName = customSchoolInfo.name;
                updateData.customSchoolCity = customSchoolInfo.city;
            }

            await updateDoc(userRef, updateData);
            return { success: true };
        } catch (error) {
            console.error('審核使用者失敗:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * 更新使用者學校與班級指派（管理員用）
     * @param {string} uid - 使用者 ID
     * @param {string[]} assignedClasses - 指派的班級 ID 陣列
     * @param {string|null} schoolId - 指派的學校 ID
     */
    updateAssignedClasses: async (uid, assignedClasses, schoolId = null, customSchoolInfo = null) => {
        try {
            const userRef = doc(db, COLLECTIONS.USERS, uid);
            const updateData = {
                assignedClasses,
                updatedAt: serverTimestamp()
            };

            if (schoolId) {
                updateData.schoolId = schoolId;
                // 如果選擇了現有學校，清除自訂學校資訊
                updateData.customSchoolName = null;
                updateData.customSchoolCity = null;
            } else if (customSchoolInfo) {
                // 使用自訂學校資訊
                updateData.schoolId = null;
                updateData.customSchoolName = customSchoolInfo.name;
                updateData.customSchoolCity = customSchoolInfo.city;
            }

            await updateDoc(userRef, updateData);
            return { success: true };
        } catch (error) {
            console.error('更新班級指派失敗:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * 拒絕使用者（管理員用）
     */
    reject: async (uid) => {
        try {
            const userRef = doc(db, COLLECTIONS.USERS, uid);
            await updateDoc(userRef, {
                role: USER_ROLES.PENDING_INFO,
                assignedClasses: [],
                requestedSchoolId: null,
                requestedClasses: [],
                rejectedAt: serverTimestamp(),
                rejectedBy: auth.currentUser?.uid || 'unknown'
            });
            return { success: true };
        } catch (error) {
            console.error('拒絕使用者失敗:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * 用戶提交申請（填寫學校/班級後）
     * @param {string} uid - 使用者 ID
     * @param {Object} schoolInfo - 學校資訊 { schoolId, schoolName, schoolCity }
     * @param {string[]} requestedClasses - 申請的班級名稱列表
     */
    submitApplication: async (uid, schoolInfo, requestedClasses) => {
        try {
            const userRef = doc(db, COLLECTIONS.USERS, uid);

            // 1. 處理學校資訊
            let finalSchoolId = schoolInfo.schoolId;
            let finalSchoolName = schoolInfo.schoolName;
            let finalSchoolCity = schoolInfo.schoolCity;

            // 如果是新學校，自動建立
            if (!finalSchoolId && finalSchoolName) {
                try {
                    finalSchoolId = await createOnce(`${uid}|school|${finalSchoolCity}|${finalSchoolName}`, () => schoolService.add({
                        name: finalSchoolName,
                        city: finalSchoolCity || ''
                    }));
                } catch (err) {
                    console.error('自動建立學校失敗:', err);
                    // 如果建立失敗，仍繼續流程，但可能會有資料不一致
                }
            }

            // 2. 處理班級資訊
            const assignedClassIds = [];
            if (requestedClasses && requestedClasses.length > 0) {
                for (const className of requestedClasses) {
                    try {
                        const classId = await createOnce(`${uid}|class|${finalSchoolId}|${className}`, () => classService.add({
                            name: className,
                            schoolId: finalSchoolId,
                            teacherId: uid // 記錄建立者/導師
                        }));
                        assignedClassIds.push(classId);
                    } catch (err) {
                        console.error(`自動建立班級 ${className} 失敗:`, err);
                    }
                }
            }

            // 3. 準備使用者更新資料
            const updateData = {
                role: USER_ROLES.TEACHER, // 直接設為教師（自動審核通過）
                requestedClasses, // 保留原始申請記錄
                assignedClasses: assignedClassIds, // 自動指派剛建立的班級
                schoolId: finalSchoolId, // 自動指派學校

                // 清除申請狀態欄位（因為已經核准了）
                requestedSchoolId: null,
                requestedSchoolName: null,
                requestedSchoolCity: null,
                customSchoolName: null,
                customSchoolCity: null,

                applicationSubmittedAt: serverTimestamp(),
                approvedAt: serverTimestamp(), // 自動審核時間
                approvedBy: 'system_auto' // 自動審核者
            };

            // 4. 更新使用者資料
            await updateDoc(userRef, updateData);

            return { success: true };
        } catch (error) {
            console.error('提交申請失敗:', error);
            return { success: false, error: error.message, code: error.code };
        }
    },

    /**
     * 刪除使用者（管理員用）
     * @param {string} uid - 使用者 ID
     */
    delete: async (uid) => {
        try {
            const userRef = doc(db, COLLECTIONS.USERS, uid);
            await deleteDoc(userRef);
            return { success: true };
        } catch (error) {
            console.error('刪除使用者失敗:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * 檢查是否為管理員
     */
    isAdmin: (user) => user?.role === USER_ROLES.ADMIN,

    /**
     * 檢查是否已審核通過
     */
    isApproved: (user) => user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.TEACHER,

    /**
     * 檢查是否需要填寫資料
     */
    needsInfo: (user) => user?.role === USER_ROLES.PENDING_INFO,

    /**
     * 檢查是否待審核
     */
    isPendingReview: (user) => user?.role === USER_ROLES.PENDING_REVIEW || user?.role === USER_ROLES.PENDING
};

