import React from 'react';
import Card from './Card';

/**
 * KPI — 統計小卡（用於儀表板 / 頁首 quick stats）
 *
 * @param {Object} props
 * @param {string} props.label - 上方小標籤（uppercase）
 * @param {React.ReactNode} props.value - 主要數值（會用 font-mono 強調）
 * @param {React.ReactNode} [props.sub] - 副標說明文字
 * @param {'honey'|'coral'|'mint'|'sky'|'lav'|'peach'} [props.accent='honey'] - 數值方塊的 soft 底色
 */
const KPI = ({ label, value, sub, accent = 'honey' }) => (
    <Card className="px-3 py-2.5 lg:px-4 lg:py-3">
        {/* 手機、平板寬度不夠左右並排，改成數字在上、說明在下，字才不會被切掉 */}
        <div className="flex flex-col items-start gap-1.5 lg:flex-row lg:items-center lg:gap-3">
            <div
                className="min-w-10 px-1.5 h-10 r-btn b-ink flex items-center justify-center font-mono font-bold text-ui-lg shrink-0"
                style={{ background: `var(--${accent}-soft)` }}
            >
                {value}
            </div>
            <div className="leading-tight min-w-0">
                <div className="text-ui-xs text-[var(--ink-soft)] font-bold uppercase tracking-wide">
                    {label}
                </div>
                {sub != null ? (
                    <div className="text-ui-sm text-[var(--ink-soft)] mt-0.5">{sub}</div>
                ) : null}
            </div>
        </div>
    </Card>
);

export default KPI;
