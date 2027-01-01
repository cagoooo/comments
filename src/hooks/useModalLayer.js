import { useEffect, useRef } from 'react';

/**
 * 視窗打開時的鍵盤操作：
 *  - 焦點移到視窗裡，按 Tab 只在視窗內繞，不會跑到後面的頁面
 *  - 按 Esc 關閉（好幾層視窗時只關最上面那一層）
 *  - 關閉後焦點回到原本按的按鈕
 *
 * ref 指向視窗本體，要加 tabIndex={-1} 才能接收焦點
 */
const layers = [];

/** 目前有沒有打開的視窗 */
export const isLayerOpen = () => layers.length > 0;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusableIn = (box) => [...box.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);

export const useModalLayer = (ref, isOpen, onEscape) => {
    const escape = useRef(onEscape);
    escape.current = onEscape;

    // 視窗裡有 autoFocus 的輸入框會搶先拿到焦點，所以在畫面更新前就記下是誰打開的
    const opener = useRef(null);
    const wasOpen = useRef(false);
    if (isOpen && !wasOpen.current) opener.current = document.activeElement;
    wasOpen.current = isOpen;

    useEffect(() => {
        const box = ref.current;
        if (!isOpen || !box) return undefined;

        layers.push(box);
        if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });

        const onKeyDown = (e) => {
            if (layers[layers.length - 1] !== box) return;
            // 注音選字時按 Esc 是取消選字，不是要關視窗
            if (e.key === 'Escape' && !e.isComposing) {
                escape.current?.();
                return;
            }
            if (e.key !== 'Tab') return;

            const items = focusableIn(box);
            const current = document.activeElement;
            const first = items[0];
            const last = items[items.length - 1];
            const isInside = box.contains(current) && current !== box;
            if (items.length === 0) {
                e.preventDefault();
            } else if (e.shiftKey && (!isInside || current === first)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (current === last || !box.contains(current))) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            layers.splice(layers.indexOf(box), 1);
            const target = opener.current;
            // 手機上把焦點還給輸入框會跳出鍵盤
            const popsKeyboard = target?.matches?.('input, textarea') && window.matchMedia?.('(pointer: coarse)').matches;
            if (target?.isConnected && target !== document.body && !popsKeyboard) target.focus({ preventScroll: true });
        };
    }, [ref, isOpen]);
};

export default useModalLayer;
