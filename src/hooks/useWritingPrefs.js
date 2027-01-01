import { useCallback, useEffect, useRef, useState } from 'react';
import { settingsService } from '../firebase';
import { STYLE_DEFINITIONS } from '../data/styleDefinitions';

/**
 * 記住老師選的語氣、字數、評語風格（每個帳號一份，換電腦也記得）
 *
 * 存在 users/{uid}/settings/user 的 `writing` 欄位，另外在 localStorage 放一份，
 * 打開網頁時馬上就是上次的設定。兩邊不一樣時，用比較新的那一份（savedAt）。
 *
 * ⚠️ 必須寫在 useStudents 之後呼叫：settingsService 要靠它先設定使用者 ID。
 */
const TONES = ['normal', 'casual', 'formal'];
const DEFAULTS = { tone: 'normal', wordCount: 80, styles: ['qualitative'], savedAt: 0 };
/** 拉字數時會連續改好幾次，停下來才存到雲端 */
const SAVE_DELAY = 1000;

const storageKey = (uid) => `writing_prefs_${uid}`;

/** 存的內容可能是舊版本留下的，認不得的一律換成預設值 */
const clean = (raw) => {
    const styles = Array.isArray(raw?.styles)
        ? raw.styles.filter((id) => STYLE_DEFINITIONS.some((style) => style.id === id)).slice(0, 2)
        : [];
    return {
        tone: TONES.includes(raw?.tone) ? raw.tone : DEFAULTS.tone,
        wordCount: Number(raw?.wordCount) || DEFAULTS.wordCount,
        styles: styles.length > 0 ? styles : DEFAULTS.styles,
        savedAt: Number(raw?.savedAt) || 0,
    };
};

const readLocal = (uid) => {
    try {
        return clean(JSON.parse(window.localStorage.getItem(storageKey(uid)) || 'null'));
    } catch {
        return DEFAULTS;
    }
};

export const useWritingPrefs = (userId) => {
    const [prefs, setPrefs] = useState(() => readLocal(userId));
    const latest = useRef(prefs);
    const timer = useRef(null);

    const show = useCallback((next) => {
        latest.current = next;
        setPrefs(next);
    }, []);

    const saveToCloud = useCallback(() => {
        window.clearTimeout(timer.current);
        timer.current = null;
        settingsService.save({ writing: latest.current }).catch((error) => {
            console.warn('儲存語氣和字數設定失敗:', error);
        });
    }, []);

    useEffect(() => {
        if (!userId) return undefined;
        show(readLocal(userId));

        const unsubscribe = settingsService.subscribe((settings) => {
            const cloud = clean(settings?.writing);
            if (cloud.savedAt > latest.current.savedAt) show(cloud);
        });
        // 剛改完就關掉網頁：先送出去
        const flush = () => {
            if (document.visibilityState === 'hidden' && timer.current) saveToCloud();
        };
        document.addEventListener('visibilitychange', flush);
        return () => {
            window.clearTimeout(timer.current);
            timer.current = null;
            document.removeEventListener('visibilitychange', flush);
            unsubscribe();
        };
    }, [userId, show, saveToCloud]);

    const change = useCallback((patch) => {
        const next = { ...latest.current, ...patch, savedAt: Date.now() };
        show(next);
        if (!userId) return;
        try {
            window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
        } catch { /* 隱私模式 / 容量滿：忽略 */ }
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(saveToCloud, SAVE_DELAY);
    }, [userId, show, saveToCloud]);

    return { prefs, change };
};

export default useWritingPrefs;
