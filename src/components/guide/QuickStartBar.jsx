import React from 'react';
import { Check, ArrowRight, PlayCircle, X, PartyPopper } from 'lucide-react';

/**
 * 快速上手步驟列
 *
 * 依「實際資料」自動打勾，讓老師隨時知道現在在哪一步、下一步按哪裡。
 * steps: [{ id, label, hint, action, done, optional }]
 */
const QuickStartBar = ({ steps, onReplayTour, onHide }) => {
    const current = steps.find((s) => !s.done && !s.optional) || null;
    const doneCount = steps.filter((s) => s.done).length;

    return (
        <section
            aria-label="快速上手步驟"
            className="mx-3 sm:mx-6 mt-3 sm:mt-4 b-ink r-card sh-sm p-3 sm:p-4"
            style={{ background: 'var(--sky-soft)' }}
        >
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-ui-lg sm:text-[1.125rem] font-black text-[var(--ink)]">
                    🐝 快速上手
                    <span className="ml-2 font-mono text-ui-sm text-[var(--ink-soft)]">
                        {doneCount}/{steps.length}
                    </span>
                </h2>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={onReplayTour}
                        className="b-ink r-btn bg-white h-9 px-3 inline-flex items-center gap-1.5 text-ui-base font-bold btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    >
                        <PlayCircle size={18} strokeWidth={2} />
                        看教學導覽
                    </button>
                    <button
                        type="button"
                        onClick={onHide}
                        className="b-ink r-btn bg-white h-9 px-2.5 inline-flex items-center gap-1 text-ui-base font-bold btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        aria-label="收起快速上手"
                        title="收起（右上角「教學」可以再打開）"
                    >
                        <X size={18} strokeWidth={2} />
                        <span className="hidden sm:inline">收起</span>
                    </button>
                </div>
            </div>

            <ol className="mt-3 grid grid-cols-5 gap-1 sm:gap-2.5">
                {steps.map((step, index) => {
                    const isCurrent = current?.id === step.id;
                    return (
                        <li key={step.id} className="min-w-0">
                            <button
                                type="button"
                                onClick={step.action}
                                aria-current={isCurrent ? 'step' : undefined}
                                aria-label={`第 ${index + 1} 步：${step.label}${step.done ? '（已完成）' : ''}`}
                                className="w-full h-full b-ink r-btn px-0 sm:px-2 py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                                style={{
                                    background: step.done
                                        ? 'var(--mint-soft)'
                                        : isCurrent ? 'var(--honey-soft)' : 'var(--paper)',
                                    boxShadow: isCurrent ? 'var(--shadow-card)' : 'none',
                                }}
                            >
                                <span
                                    className="w-6 h-6 shrink-0 rounded-full border-2 border-[var(--ink)] inline-flex items-center justify-center text-ui-sm font-black"
                                    style={{ background: step.done ? 'var(--mint)' : isCurrent ? 'var(--honey)' : 'transparent' }}
                                >
                                    {step.done ? <Check size={16} strokeWidth={3} /> : index + 1}
                                </span>
                                <span className="text-ui-xs sm:text-ui-base font-bold leading-tight text-center [text-wrap:balance] text-[var(--ink)]">
                                    {step.label}
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ol>

            <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                {current ? (
                    <>
                        <p className="flex-1 text-ui-md sm:text-ui-lg text-[var(--ink)] leading-relaxed" role="status">
                            <span className="font-black">下一步：</span>{current.hint}
                        </p>
                        <button
                            type="button"
                            onClick={current.action}
                            className="shrink-0 b-ink sh-btn r-btn h-11 px-5 inline-flex items-center justify-center gap-2 text-ui-lg font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            style={{ background: 'var(--honey)' }}
                        >
                            帶我去
                            <ArrowRight size={18} strokeWidth={2.4} />
                        </button>
                    </>
                ) : (
                    <>
                        <p className="flex-1 inline-flex items-center gap-2 text-ui-md sm:text-ui-lg font-bold text-[var(--ink)]" role="status">
                            <PartyPopper size={18} strokeWidth={2} />
                            整個流程都走過一次了！之後忘記怎麼做，按右上角「教學」就會再出現。
                        </p>
                        <button
                            type="button"
                            onClick={onHide}
                            className="shrink-0 b-ink sh-btn r-btn h-11 px-5 text-ui-lg font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            style={{ background: 'var(--mint)' }}
                        >
                            知道了，收起
                        </button>
                    </>
                )}
            </div>
        </section>
    );
};

export default QuickStartBar;
