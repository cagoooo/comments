/**
 * 引導教學共用工具
 *
 * 畫面上要被指到的元素掛 `data-guide="名稱"`；同一個名稱可以掛在多個地方
 * （桌機頁首、手機底部列…），這裡會挑「目前看得到」的那一個。
 * `data-guide-where` 是給老師看的位置描述，例如「右上角的「設定」按鈕」。
 */

const prefersReducedMotion = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const findGuideTarget = (name) => {
    const nodes = document.querySelectorAll(`[data-guide="${name}"]`);
    return Array.from(nodes).find((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }) || null;
};

/** 頁首目前佔住畫面頂端多少（捲走了就是 0）：落點要避開它 */
export const headerOffset = () => Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom || 0);

/** 固定在畫面上的元素（手機底部列）不需要也不能捲動 */
export const isPinned = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
        if (window.getComputedStyle(node).position === 'fixed') return true;
    }
    return false;
};

/** 把元素捲到頁首下方；太高的元素對齊頂端，其餘置中偏上 */
export const scrollToTarget = (el, { instant = false } = {}) => {
    if (isPinned(el)) return;
    // 頁首裡的按鈕：直接回到最上面
    if (el.closest('header')) {
        window.scrollTo({ top: 0, behavior: instant || prefersReducedMotion() ? 'instant' : 'smooth' });
        return;
    }
    const rect = el.getBoundingClientRect();
    const top = headerOffset() + 12;
    const room = window.innerHeight - top;
    const offset = rect.height >= room * 0.6 ? top : top + (room - rect.height) / 3;
    window.scrollTo({
        top: Math.max(0, window.scrollY + rect.top - offset),
        behavior: instant || prefersReducedMotion() ? 'instant' : 'smooth',
    });
};

export const flash = (el) => {
    el.classList.remove('guide-flash');
    void el.offsetWidth; // 重新觸發動畫
    el.classList.add('guide-flash');
    window.setTimeout(() => el.classList.remove('guide-flash'), 2400);
};

/** 帶使用者到某個元素：看得到就只閃一下，看不到才捲動 */
export const guideTo = (name, { focus } = {}) => {
    const el = findGuideTarget(name);
    if (!el) return false;

    const rect = el.getBoundingClientRect();
    const visible = rect.top >= headerOffset() + 4 && rect.bottom <= window.innerHeight - 4;
    if (!visible) scrollToTarget(el);
    flash(el);

    // 只有滑鼠裝置才自動聚焦，手機聚焦會跳出鍵盤遮住畫面
    if (focus && window.matchMedia?.('(pointer: fine)').matches) {
        el.querySelector(focus)?.focus({ preventScroll: true });
    }
    return true;
};

/** 等畫面更新完（新增學生、關閉視窗）再帶過去 */
export const guideToSoon = (name, delay = 400) => window.setTimeout(() => guideTo(name), delay);
