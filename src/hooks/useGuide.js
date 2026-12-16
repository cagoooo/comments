import { useCallback, useEffect, useState } from 'react';
import { settingsService } from '../firebase';

/**
 * 引導教學的狀態（每個帳號一份）
 *
 * 存在 users/{uid}/settings/user 的 `guide` 欄位（沿用既有權限規則，換電腦也記得），
 * 另外在 localStorage 放一份備援，雲端讀寫失敗時不會每次登入都重跳導覽。
 *
 * ⚠️ 必須寫在 useStudents 之後呼叫：settingsService 要靠它先設定使用者 ID。
 */
const DEFAULT_STATE = { tourSeen: false, hidden: false, exported: false };

const storageKey = (uid) => `guide_state_${uid}`;

const readLocal = (uid) => {
    try {
        return JSON.parse(window.localStorage.getItem(storageKey(uid)) || '{}');
    } catch {
        return {};
    }
};

export const useGuide = (userId) => {
    const [state, setState] = useState(DEFAULT_STATE);
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        setIsReady(false);
        if (!userId) return undefined;

        setState({ ...DEFAULT_STATE, ...readLocal(userId) });

        return settingsService.subscribe((settings) => {
            const merged = { ...DEFAULT_STATE, ...readLocal(userId), ...(settings?.guide || {}) };
            setState(merged);
            setIsReady(true);
        });
    }, [userId]);

    const update = useCallback((patch) => {
        if (!userId) return;

        const next = { ...DEFAULT_STATE, ...readLocal(userId), ...patch };
        try {
            window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
        } catch { /* 隱私模式 / 容量滿：忽略 */ }
        setState((prev) => ({ ...prev, ...patch }));

        settingsService.save({ guide: patch }).catch((error) => {
            console.warn('儲存引導教學狀態失敗:', error);
        });
    }, [userId]);

    return { state, isReady, update };
};

export default useGuide;
