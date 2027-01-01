import React, { useLayoutEffect, useRef } from 'react';
import { School, Sparkles, Trash2, X } from 'lucide-react';

const GAP = 12;

const Action = ({ Icon, label, onClick, background, ariaLabel }) => (
    <button
        type="button"
        onClick={onClick}
        style={{ background }}
        className="b-ink sh-sm r-btn md:h-11 px-2 md:px-4 py-1 inline-flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 text-ui-sm md:text-ui-md font-black whitespace-nowrap btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
        aria-label={ariaLabel}
    >
        <Icon size={18} strokeWidth={2} aria-hidden="true" />
        {label}
    </button>
);

/**
 * 勾選學生後，固定在畫面下方的動作列（捲到哪裡都按得到）
 *
 * 高度會寫進 --dock，左下角的存檔狀態、更新提醒、安裝提醒會自動往上讓開
 */
const SelectionBar = ({ count, onGenerate, onMove, onDelete, onClear }) => {
    const barRef = useRef(null);

    useLayoutEffect(() => {
        const bar = barRef.current;
        const root = document.documentElement;
        const measure = () => root.style.setProperty('--dock', `${bar.offsetHeight + GAP}px`);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(bar);
        return () => {
            observer.disconnect();
            root.style.removeProperty('--dock');
        };
    }, []);

    return (
        <div className="fixed inset-x-0 z-[35] bottom-[calc(60px+env(safe-area-inset-bottom))] md:bottom-6 px-3 flex justify-center pointer-events-none">
            <div
                ref={barRef}
                role="region"
                aria-label="已勾選學生的操作"
                className="pointer-events-auto b-ink sh-card r-card bg-[var(--paper)] p-2 md:p-2.5 flex items-center gap-1.5 md:gap-3 max-w-full"
            >
                <div className="px-1.5 md:px-2 text-ui-sm md:text-ui-md font-bold text-[var(--ink)] leading-tight whitespace-nowrap" role="status">
                    已選<span className="hidden md:inline"> </span><br className="md:hidden" />
                    <span className="font-mono font-black">{count}</span> 位
                </div>
                <Action Icon={Sparkles} label="產生評語" onClick={onGenerate} background="var(--honey)" ariaLabel={`幫勾選的 ${count} 位產生評語`} />
                {onMove && <Action Icon={School} label="換班級" onClick={onMove} background="var(--lav-soft)" ariaLabel={`幫勾選的 ${count} 位換班級`} />}
                <Action Icon={Trash2} label="刪除" onClick={onDelete} background="var(--coral-soft)" ariaLabel={`刪除勾選的 ${count} 位`} />
                <button
                    type="button"
                    onClick={onClear}
                    className="r-btn min-w-0 w-10 md:w-auto h-11 md:px-3 inline-flex items-center justify-center gap-1 text-ui-md font-bold text-[var(--ink-soft)] hover:text-[var(--ink)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    aria-label="取消勾選"
                >
                    <X size={18} strokeWidth={2.2} aria-hidden="true" />
                    <span className="hidden md:inline">取消勾選</span>
                </button>
            </div>
        </div>
    );
};

export default SelectionBar;
