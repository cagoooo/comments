import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { findGuideTarget, headerOffset, scrollToTarget } from '../../utils/guide';
import { useModalLayer } from '../../hooks/useModalLayer';

const PAD = 8;
const GAP = 14;

/**
 * 聚光燈導覽：把畫面調暗、只亮出目前要說明的地方，旁邊放說明卡。
 *
 * steps: [{ id, target?, fallback?, title, body(where) }]
 *  - target 對應畫面上的 data-guide；沒有 target（或找不到）就置中顯示
 */
const GuidedTour = ({ steps, onFinish, onSkip, finishLabel = '開始使用' }) => {
    const [index, setIndex] = useState(0);
    const [rect, setRect] = useState(null);
    const [where, setWhere] = useState('');
    const [cardStyle, setCardStyle] = useState({ visibility: 'hidden' });
    const cardRef = useRef(null);
    const primaryRef = useRef(null);
    useModalLayer(cardRef, true, onSkip);

    const step = steps[index];
    const isLast = index === steps.length - 1;

    const resolveTarget = useCallback(() => {
        if (!step.target) return null;
        return findGuideTarget(step.target) || (step.fallback ? findGuideTarget(step.fallback) : null);
    }, [step]);

    const measure = useCallback(() => {
        const el = resolveTarget();
        if (!el) {
            setRect(null);
            setWhere('');
            return;
        }
        const r = el.getBoundingClientRect();
        const top = Math.max(4, r.top - PAD);
        const bottom = Math.min(window.innerHeight - 4, r.bottom + PAD);
        const left = Math.max(4, r.left - PAD);
        const right = Math.min(window.innerWidth - 4, r.right + PAD);
        setRect({ top, left, width: right - left, height: Math.max(0, bottom - top) });
        setWhere(el.dataset.guideWhere || '');
    }, [resolveTarget]);

    // 換步驟：先捲到定位再量
    useLayoutEffect(() => {
        const el = resolveTarget();
        if (el) scrollToTarget(el, { instant: true });
        measure();
    }, [resolveTarget, measure]);

    // 視窗大小改變、捲動、版面延遲載入時重新量
    useEffect(() => {
        const again = () => window.requestAnimationFrame(measure);
        window.addEventListener('resize', again);
        window.addEventListener('scroll', again, true);
        const timer = window.setTimeout(measure, 300);
        return () => {
            window.removeEventListener('resize', again);
            window.removeEventListener('scroll', again, true);
            window.clearTimeout(timer);
        };
    }, [measure]);

    // 說明卡位置：手機放在目標的另一側；桌機優先放下方，再放上方，最後貼底
    useLayoutEffect(() => {
        const card = cardRef.current;
        if (!card) return;
        const { innerWidth: vw, innerHeight: vh } = window;
        const height = card.offsetHeight;

        if (vw < 640) {
            const targetInLowerHalf = rect && rect.top + rect.height / 2 > vh / 2;
            if (!rect) {
                setCardStyle({ left: 12, right: 12, top: Math.max(12, (vh - height) / 2) });
            } else if (targetInLowerHalf) {
                setCardStyle({ left: 12, right: 12, top: Math.max(12, Math.min(headerOffset() + 8, rect.top - height - GAP)) });
            } else {
                setCardStyle({ left: 12, right: 12, bottom: 12 });
            }
            return;
        }

        const width = Math.min(420, vw - 32);
        if (!rect) {
            setCardStyle({ width, left: (vw - width) / 2, top: Math.max(16, (vh - height) / 2) });
            return;
        }
        const left = Math.min(Math.max(16, rect.left + rect.width / 2 - width / 2), vw - width - 16);
        const below = rect.top + rect.height + GAP;
        const above = rect.top - GAP - height;
        const sideTop = Math.min(Math.max(12, rect.top), vh - height - 12);
        const rightSide = rect.left + rect.width + GAP;
        const leftSide = rect.left - GAP - width;

        // 下方 → 上方 → 左右兩側（不蓋住目標）→ 貼底
        if (below + height <= vh - 12) setCardStyle({ width, left, top: below });
        else if (above >= 12) setCardStyle({ width, left, top: above });
        else if (leftSide >= 12) setCardStyle({ width, left: leftSide, top: sideTop });
        else if (rightSide + width <= vw - 12) setCardStyle({ width, left: rightSide, top: sideTop });
        else setCardStyle({ width, left, top: vh - height - 16 });
    }, [rect, where, index]);

    useEffect(() => {
        primaryRef.current?.focus({ preventScroll: true });
    }, [index]);

    const next = useCallback(() => {
        if (isLast) onFinish();
        else setIndex((i) => i + 1);
    }, [isLast, onFinish]);

    const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'ArrowRight') next();
            if (e.key === 'ArrowLeft') prev();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [next, prev]);

    return (
        <div className="fixed inset-0 z-[110]">
            {/* 擋住底下的點擊，避免導覽中誤觸 */}
            <div
                className="absolute inset-0"
                style={{ background: rect ? 'transparent' : 'rgba(20, 16, 10, 0.68)' }}
                aria-hidden="true"
            />
            {rect && <div className="guide-spotlight" style={rect} aria-hidden="true" />}

            <div
                ref={cardRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="guide-tour-title"
                aria-describedby="guide-tour-body"
                className="fixed b-ink sh-card r-card bg-[var(--paper)] p-4 sm:p-5 max-h-[70vh] overflow-y-auto"
                style={cardStyle}
            >
                <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-ui-sm font-bold text-[var(--ink-soft)]">
                        教學導覽 {index + 1} / {steps.length}
                    </span>
                    <button
                        type="button"
                        onClick={onSkip}
                        className="shrink-0 h-8 px-2 inline-flex items-center gap-1 text-ui-base font-bold text-[var(--ink-soft)] hover:text-[var(--ink)] r-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    >
                        略過 <X size={17} strokeWidth={2.2} />
                    </button>
                </div>

                <h2 id="guide-tour-title" className="mt-1 text-[1.125rem] sm:text-[1.25rem] font-black text-[var(--ink)] leading-snug">
                    {step.title}
                </h2>
                <div id="guide-tour-body" className="mt-2 text-ui-lg leading-relaxed text-[var(--ink)]">
                    {step.body(where)}
                </div>

                <div className="mt-3 flex gap-1" aria-hidden="true">
                    {steps.map((s, i) => (
                        <span
                            key={s.id}
                            className="h-1.5 flex-1 rounded-full"
                            style={{ background: i <= index ? 'var(--honey)' : 'var(--line-soft)' }}
                        />
                    ))}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={prev}
                        disabled={index === 0}
                        className="b-ink r-btn bg-white h-11 px-4 inline-flex items-center gap-1.5 text-ui-md font-bold btn-press disabled:invisible focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    >
                        <ArrowLeft size={18} strokeWidth={2.2} /> 上一步
                    </button>
                    <button
                        ref={primaryRef}
                        type="button"
                        onClick={next}
                        className="b-ink sh-btn r-btn h-11 px-5 inline-flex items-center gap-1.5 text-ui-lg font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        style={{ background: 'var(--honey)' }}
                    >
                        {isLast ? finishLabel : '下一步'}
                        {!isLast && <ArrowRight size={18} strokeWidth={2.2} />}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default GuidedTour;
