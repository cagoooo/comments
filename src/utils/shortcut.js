const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

/** 快捷鍵的顯示文字：Windows 顯示 Ctrl+K，Mac 顯示 ⌘K */
export const shortcutLabel = (key) => (isMac ? `⌘${key}` : `Ctrl+${key}`);
