import React, { useState, useMemo, useRef } from 'react';
import { X, Search, Star, ChevronDown, Sparkles, Check } from 'lucide-react';
import { IDIOM_CATEGORIES } from '../data/idiomData';
import { Chip } from './atoms';
import { useModalLayer } from '../hooks/useModalLayer';

/**
 * 把 15 個既有成語分類映射到 5 個 token 色（語義 mapping）：
 *   (優) → mint   (良) → sky    (可) → honey   (差) → coral
 *   服務 → peach   其他 → lav
 */
const categoryColor = (cat) => {
    if (cat === '服務') return 'peach';
    if (cat === '其他') return 'lav';
    if (cat.includes('(差)')) return 'coral';
    if (cat.includes('(可)')) return 'honey';
    if (cat.includes('(良)')) return 'sky';
    if (cat.includes('(優)')) return 'mint';
    return 'lav';
};

/**
 * 成語百寶箱（右側 sidebar / 手機底部 sheet）
 *
 * 響應式：
 *  - < sm：底部 sheet（max-h 85vh，圓角頂、translate-y）
 *  - ≥ sm：右側 sidebar（400px 寬，translate-x）
 *
 * targets：成語會加給哪些學生。只有一位時，上方列出他目前的標籤，再點一次成語就是取消
 */
const IdiomSidebar = ({
    isOpen,
    onClose,
    targets,
    onRemoveTag,
    expandedCategories,
    onToggleCategory,
    onIdiomClick,
    userId,
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const panelRef = useRef(null);
    useModalLayer(panelRef, isOpen, onClose);

    // localStorage usage tracking（依帳號隔離）
    const storageKey = userId ? `idiom_usage_${userId}` : 'idiom_usage';

    const getUsageCount = (idiom) => {
        try {
            const usage = JSON.parse(localStorage.getItem(storageKey) || '{}');
            return usage[idiom] || 0;
        } catch {
            return 0;
        }
    };

    const recordUsage = (idiom) => {
        try {
            const usage = JSON.parse(localStorage.getItem(storageKey) || '{}');
            usage[idiom] = (usage[idiom] || 0) + 1;
            localStorage.setItem(storageKey, JSON.stringify(usage));
        } catch (e) {
            console.error('記錄成語使用失敗:', e);
        }
    };

    // 只幫一位學生選時，標出已經加過的成語
    const single = targets.length === 1 ? targets[0] : null;
    // 勾選多人時，全部的人都有才算「已加」
    const isAdded = (idiom) => targets.length > 0 && targets.every(s => s.selectedTags?.includes(idiom));

    const handleIdiomClick = (idiom) => {
        if (isAdded(idiom)) {
            targets.forEach(s => onRemoveTag(s.id, idiom));
            return;
        }
        recordUsage(idiom);
        onIdiomClick(idiom);
    };

    // 搜尋過濾
    const filteredCategories = useMemo(() => {
        if (!searchQuery.trim()) return IDIOM_CATEGORIES;
        const q = searchQuery.trim().toLowerCase();
        const result = {};
        Object.entries(IDIOM_CATEGORIES).forEach(([cat, list]) => {
            const items = list.filter(i => i.toLowerCase().includes(q));
            if (items.length) result[cat] = items;
        });
        return result;
    }, [searchQuery]);

    // 最常用前 8 個（取代 proto 的「最近使用」）
    const popularIdioms = useMemo(() => {
        if (!isOpen) return [];
        const all = Object.values(IDIOM_CATEGORIES).flat();
        return all
            .map(idiom => ({ idiom, count: getUsageCount(idiom) }))
            .filter(x => x.count > 0)
            .sort((a, b) => b.count - a.count)
            .slice(0, 8)
            .map(x => x.idiom);
    }, [isOpen, storageKey]);

    const totalResults = Object.values(filteredCategories).reduce((sum, list) => sum + list.length, 0);
    const totalIdiomCount = Object.values(IDIOM_CATEGORIES).reduce((sum, list) => sum + list.length, 0);

    return (
        <>
            {/* Backdrop */}
            <div
                onClick={onClose}
                aria-hidden="true"
                className={[
                    'fixed inset-0 z-40 bg-[var(--ink)]/30 backdrop-blur-[2px] transition-opacity',
                    isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none',
                ].join(' ')}
            />

            {/* Sidebar / BottomSheet */}
            <aside
                ref={panelRef}
                tabIndex={-1}
                inert={isOpen ? undefined : ''} // 收起來時按 Tab 不要跑進去
                className={[
                    'fixed z-50 outline-none bg-[var(--paper)] flex flex-col transition-transform duration-200 ease-out',
                    // mobile: bottom sheet
                    'inset-x-0 bottom-0 max-h-[85vh] rounded-t-[24px] border-t-2 border-x-2 border-[var(--ink)]',
                    // desktop ≥ sm: right sidebar
                    'sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-0 sm:w-[25rem] sm:max-h-none sm:rounded-none sm:border-t-0 sm:border-x-0 sm:border-l-2',
                    // shadow only on desktop（mobile 用 rounded-top 視覺已分隔）
                    'sm:sh-card',
                    isOpen
                        ? 'translate-y-0 sm:translate-x-0'
                        : 'translate-y-full sm:translate-y-0 sm:translate-x-full',
                ].join(' ')}
                aria-hidden={!isOpen}
                role="dialog"
                aria-modal="true"
                aria-label="成語百寶箱"
            >
                {/* mobile drag indicator */}
                <div className="sm:hidden flex justify-center pt-2 pb-1" aria-hidden="true">
                    <div className="w-12 h-1.5 rounded-full bg-[var(--ink)]/20" />
                </div>

                {/* Header */}
                <div className="px-4 sm:px-5 pt-2 sm:pt-5 pb-3 border-b-2 border-[var(--ink)]/10 relative">
                    {/* 紙膠帶 */}
                    <div
                        className="tape hidden sm:block"
                        style={{ top: -10, left: 30, transform: 'rotate(-3deg)' }}
                        aria-hidden="true"
                    />

                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-[1.25rem] sm:text-[1.375rem] font-black tracking-tight mt-0.5 uw inline-block">
                                成語百寶箱
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="shrink-0 w-9 h-9 b-ink sh-sm r-btn bg-white inline-flex items-center justify-center btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            aria-label="關閉成語庫"
                        >
                            <X size={18} strokeWidth={2.2} />
                        </button>
                    </div>

                    {/* 正在幫誰選 */}
                    <div className="mt-3 r-btn b-ink px-3 py-2 text-ui-md" style={{ background: 'var(--honey-soft)' }} aria-live="polite">
                        {targets.length === 0 ? (
                            <>還沒選學生，請先勾選或點一位學生</>
                        ) : single ? (
                            <>正在幫 <b className="font-black">{single.name}</b> 選標籤</>
                        ) : (
                            <>
                                會加給勾選的 <b className="font-black">{targets.length} 位</b>：
                                {targets.slice(0, 4).map(s => s.name).join('、')}{targets.length > 4 ? '…' : ''}
                            </>
                        )}
                        {single?.selectedTags.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                                {single.selectedTags.map(tag => (
                                    <Chip key={tag} color="mint" size="sm" onClose={() => onRemoveTag(single.id, tag)}>{tag}</Chip>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Search */}
                    <div className="mt-4 b-ink r-btn h-10 px-3 bg-white flex items-center gap-2 sh-sm focus-within:ring-2 focus-within:ring-honey-soft">
                        <Search size={17} strokeWidth={1.8} className="shrink-0 text-[var(--ink-soft)]" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="搜尋成語…"
                            className="flex-1 bg-transparent outline-none text-ui-base placeholder:text-[var(--ink-mute)]"
                            aria-label="搜尋成語"
                        />
                        {searchQuery ? (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="text-[var(--ink-soft)] hover:text-[var(--coral-ink)] shrink-0"
                                aria-label="清除搜尋"
                            >
                                <X size={16} strokeWidth={2.2} />
                            </button>
                        ) : (
                            <kbd className="hidden sm:inline font-mono text-ui-xs text-[var(--ink-soft)] border border-[var(--line-soft)] rounded px-1.5 py-0.5 bg-[var(--paper-2)] shrink-0">
                                /
                            </kbd>
                        )}
                    </div>

                    {searchQuery && (
                        <div className="mt-2 text-ui-xs font-mono text-[var(--ink-soft)]">
                            找到 <span className="font-bold text-[var(--ink)]">{totalResults}</span> 個結果
                        </div>
                    )}

                    {/* 最常用 chip 列 */}
                    {!searchQuery && popularIdioms.length > 0 && (
                        <div className="mt-3">
                            <div className="text-ui-xs font-bold uppercase tracking-[0.15em] text-[var(--ink-soft)] mb-2 inline-flex items-center gap-1">
                                <Star size={14} strokeWidth={1.8} /> 最常用
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {popularIdioms.map(r => (
                                    <button
                                        key={r}
                                        type="button"
                                        onClick={() => handleIdiomClick(r)}
                                        className={`px-2.5 h-8 rounded-full b-ink sh-sm text-ui-sm font-bold btn-press inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft ${isAdded(r) ? 'bg-[var(--mint)]' : 'bg-white'}`}
                                        aria-pressed={isAdded(r)}
                                    >
                                        {isAdded(r) && <Check size={15} strokeWidth={2.4} />}
                                        {r}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Category list */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-2.5">
                    {Object.entries(filteredCategories).map(([cat, list]) => {
                        const color = categoryColor(cat);
                        const isOpen = expandedCategories[cat] || !!searchQuery;
                        return (
                            <div key={cat} className="r-card b-soft bg-white overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() => onToggleCategory(cat)}
                                    className="w-full px-3.5 h-11 flex items-center gap-3 hover:bg-[var(--paper-2)]/60 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-honey-soft"
                                    aria-expanded={isOpen}
                                    aria-controls={`idiom-cat-${cat}`}
                                >
                                    <span
                                        className="w-3 h-3 rounded-full b-ink shrink-0"
                                        style={{ background: `var(--${color})` }}
                                        aria-hidden="true"
                                    />
                                    <span className="font-bold text-ui-base truncate">{cat}</span>
                                    <span className="font-mono text-ui-xs text-[var(--ink-soft)] shrink-0">{list.length}</span>
                                    <ChevronDown
                                        size={17}
                                        strokeWidth={1.8}
                                        className={`ml-auto transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                                    />
                                </button>
                                {isOpen && (
                                    <div
                                        id={`idiom-cat-${cat}`}
                                        className="px-3.5 pb-3 pt-1 flex flex-wrap gap-1.5"
                                    >
                                        {list.map(idiom => (
                                            <button
                                                key={idiom}
                                                type="button"
                                                onClick={() => handleIdiomClick(idiom)}
                                                style={{ background: isAdded(idiom) ? 'var(--mint)' : `var(--${color}-soft)` }}
                                                className="px-2.5 h-8 rounded-full b-ink sh-sm text-ui-sm font-bold btn-press inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                                                aria-pressed={isAdded(idiom)}
                                            >
                                                {isAdded(idiom) && <Check size={15} strokeWidth={2.4} />}
                                                {searchQuery ? (
                                                    <HighlightInline text={idiom} highlight={searchQuery} />
                                                ) : idiom}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {searchQuery && Object.keys(filteredCategories).length === 0 && (
                        <div className="text-center py-10">
                            <Sparkles size={32} strokeWidth={1.5} className="mx-auto mb-3 text-[var(--ink-mute)]" />
                            <p className="text-[var(--ink-soft)] font-bold text-ui-base">
                                找不到「{searchQuery}」相關的成語
                            </p>
                            <p className="text-[var(--ink-mute)] text-ui-xs mt-1">
                                換個關鍵字試試
                            </p>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-4 sm:px-5 py-3 border-t-2 border-[var(--ink)]/10 flex items-center justify-between text-ui-xs font-bold shrink-0">
                    <span className="text-[var(--ink-soft)] font-mono">共 {totalIdiomCount} 詞彙</span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="b-ink sh-sm r-btn h-9 px-4 text-ui-base font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        style={{ background: 'var(--mint)' }}
                    >
                        選好了
                    </button>
                </div>
            </aside>
        </>
    );
};

// 小型內嵌高亮（避免 import HighlightText 為了一個用法）
const HighlightInline = ({ text, highlight }) => {
    if (!highlight) return text;
    const escaped = highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((p, i) =>
        p.toLowerCase() === highlight.toLowerCase() ? (
            <mark key={i} className="px-0.5 rounded font-bold" style={{ background: 'var(--honey)', color: 'var(--ink)' }}>
                {p}
            </mark>
        ) : p
    );
};

export default IdiomSidebar;
