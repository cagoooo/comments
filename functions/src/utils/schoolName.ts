import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';

export interface SchoolDisplay {
    name: string;
    city: string;
    fullName: string;
}

/** 合併縣市與校名（避免校名已帶縣市前綴時重複拼接） */
export const joinCityAndSchool = (city?: string | null, name?: string | null): string => {
    const cleanName = (name || '').trim();
    const cleanCity = (city || '').trim();
    if (!cleanName) return '';
    if (!cleanCity || cleanName.startsWith(cleanCity)) return cleanName;
    return `${cleanCity} ${cleanName}`;
};

/**
 * 單筆查詢學校名稱（best-effort，失敗退回 schoolId 或 fallbackSchoolName）
 * 優先順序：customSchoolName → schools/{schoolId} → fallbackSchoolName → schoolId
 */
export async function resolveSchoolDisplay(
    schoolId: string | null | undefined,
    customSchoolName?: string | null,
    customSchoolCity?: string | null,
    fallbackSchoolName?: string | null
): Promise<SchoolDisplay> {
    if (customSchoolName && customSchoolName.trim()) {
        const name = customSchoolName.trim();
        const city = (customSchoolCity || '').trim();
        return { name, city, fullName: joinCityAndSchool(city, name) };
    }
    if (schoolId && schoolId.trim()) {
        try {
            const snap = await admin.firestore().doc(`schools/${schoolId.trim()}`).get();
            if (snap.exists) {
                const data = snap.data() || {};
                const name = String(data.name || schoolId).trim();
                const city = String(data.city || '').trim();
                return { name, city, fullName: joinCityAndSchool(city, name) };
            }
        } catch (err) {
            logger.warn('[schoolName] 查學校名稱失敗', {
                schoolId,
                msg: err instanceof Error ? err.message : String(err)
            });
        }
        const fallback = (fallbackSchoolName || '').trim();
        if (fallback) {
            return { name: fallback, city: '', fullName: fallback };
        }
        return { name: schoolId.trim(), city: '', fullName: schoolId.trim() };
    }
    const fallback = (fallbackSchoolName || '').trim();
    return { name: fallback, city: '', fullName: fallback };
}

/**
 * 批次載入 schools 集合為對照表，給管理員總覽一次解析多位老師的校名（省去 N 次單筆讀取）
 */
export async function loadSchoolMap(): Promise<Map<string, { name: string; city: string }>> {
    const map = new Map<string, { name: string; city: string }>();
    try {
        const snap = await admin.firestore().collection('schools').get();
        snap.forEach((doc) => {
            const d = doc.data() || {};
            map.set(doc.id, {
                name: String(d.name || doc.id).trim(),
                city: String(d.city || '').trim()
            });
        });
    } catch (err) {
        logger.warn('[schoolName] 載入學校對照表失敗', {
            msg: err instanceof Error ? err.message : String(err)
        });
    }
    return map;
}

/** 用已載入的 schools 對照表解析某位老師的顯示校名 */
export function formatSchoolFromMap(
    userData: Record<string, unknown>,
    schoolMap: Map<string, { name: string; city: string }>
): string {
    const customName = typeof userData.customSchoolName === 'string' ? userData.customSchoolName.trim() : '';
    const customCity = typeof userData.customSchoolCity === 'string' ? userData.customSchoolCity.trim() : '';
    if (customName) return joinCityAndSchool(customCity, customName);

    const schoolId = typeof userData.schoolId === 'string' ? userData.schoolId.trim() : '';
    if (schoolId) {
        const found = schoolMap.get(schoolId);
        if (found) return joinCityAndSchool(found.city, found.name);
    }

    const legacy = typeof userData.schoolName === 'string' ? userData.schoolName.trim() : '';
    return legacy;
}
