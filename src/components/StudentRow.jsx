import React from 'react';
import {
    Sparkles, Trash2, Heart, Clock, Loader2, Check, AlertCircle, BookOpen, ChevronDown, ChevronUp, School,
} from 'lucide-react';
import { Chip } from './atoms';
import HighlightText from './HighlightText';
import CommentAdjuster from './CommentAdjuster';
import CopyButton from './CopyButton';
import AutoTextarea from './AutoTextarea';

/**
 * 學生卡列（單一響應式元件）
 *
 * 取代既有 StudentTable (table row) + StudentCard (mobile card) 兩支元件。
 * - 桌面（≥ md）：4 欄 grid [44px checkbox][1fr 學生資訊][2fr 評語][130px 操作]
 * - 行動（< md）：grid-cols-1，內部 stack — header row（checkbox + 姓名 + 生成 + 刪除）→ 標籤 → 評語 → adjuster
 *
 * 已完成的學生可以收合成一行（isCollapsed），仍可勾選、複製，點一下展開。
 */

// ── status 推導 ─────────────────────────────────────
function deriveStatus(student, isGenerating) {
    if (isGenerating) return 'generating';
    const c = student.comment;
    if (!c || !c.trim()) return 'pending';
    if (c.includes('❌')) return 'error';
    if (c.includes('撰寫中')) return 'generating';
    return 'done';
}

/** 已經有寫好的評語，可以收合 */
export const isStudentDone = (student) => deriveStatus(student, false) === 'done';

const STATUS_META = {
    done: { label: '已完成', color: 'mint', Icon: Check },
    pending: { label: '待產生', color: 'peach', Icon: Clock },
    error: { label: '失敗', color: 'coral', Icon: AlertCircle },
    generating: { label: '產生中…', color: 'sky', Icon: Loader2 },
};

const StatusBadge = ({ status }) => {
    const m = STATUS_META[status];
    if (!m) return null;
    const { Icon } = m;
    return (
        <Chip color={m.color} soft size="sm">
            <Icon size={14} strokeWidth={2.2} className={status === 'generating' ? 'animate-spin' : ''} />
            {m.label}
        </Chip>
    );
};

// 5 色輪流（peach / mint / sky / lav / honey）
const TAG_COLORS = ['peach', 'mint', 'sky', 'lav', 'honey'];

const getWordCountColor = (length) => {
    if (length < 40) return 'text-[var(--coral-ink)]';
    if (length > 140) return 'text-[var(--peach-ink)]';
    return 'text-[var(--mint-ink)]';
};

const StudentRow = ({
    student,
    isSelected,
    isFocused,
    isGenerating,
    isGeneratingSingle,
    onToggleSelection,
    onFocus,
    onOpenSidebar,
    onRemoveTag,
    onUpdateStudent,
    onDeleteStudent,
    onGenerateSingle,
    onSaveTemplate,
    onOpenHistory,
    searchQuery = '',
    onAdjustComment,
    adjustingStudentId,
    isCollapsed = false,
    onToggleCollapse,
}) => {
    const isThisGenerating = isGeneratingSingle === student.id;
    const isThisAdjusting = adjustingStudentId === student.id;
    const status = deriveStatus(student, isThisGenerating);
    const isEmpty = !student.comment || !student.comment.trim();
    const isError = student.comment?.includes('❌');
    const canSaveTemplate = student.comment && !isError && !student.comment.includes('撰寫中');

    const handleRowClick = () => {
        if (!isGenerating && !isThisGenerating) onFocus(student.id);
    };

    const checkbox = (
        <input
            type="checkbox"
            checked={isSelected}
            disabled={isGenerating || isThisGenerating}
            onChange={(e) => { e.stopPropagation(); onToggleSelection(student.id); }}
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 cursor-pointer"
            aria-label={`選取學生 ${student.name}`}
        />
    );
    // 方框旁邊一整塊都按得到；負的外距讓版面維持原本大小
    const checkboxArea = (
        <label
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 w-11 h-11 -m-2.5 inline-flex items-center justify-center cursor-pointer"
        >
            {checkbox}
        </label>
    );
    const seatNumber = String(student.number).padStart(2, '0');

    if (isCollapsed) {
        return (
            <div
                onClick={() => onToggleCollapse(student.id)}
                className={`r-card b-ink sh-sm cursor-pointer flex items-center gap-2.5 sm:gap-4 px-3 sm:px-4 py-2 ${isSelected ? 'bg-[var(--paper-2)]' : 'bg-white'}`}
            >
                {checkboxArea}
                <span className="font-mono text-ui-md font-black shrink-0">{seatNumber}</span>
                <div className="flex-1 min-w-0 sm:flex sm:items-baseline sm:gap-4">
                    <div className="font-black text-ui-lg truncate sm:shrink-0 sm:w-28">
                        <HighlightText text={student.name} highlight={searchQuery} />
                    </div>
                    <div className="text-ui-base text-[var(--ink-soft)] truncate min-w-0">
                        <HighlightText text={student.comment} highlight={searchQuery} />
                    </div>
                </div>
                <CopyButton text={student.comment} className="shrink-0 px-2 sm:px-2.5" />
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onToggleCollapse(student.id); }}
                    className="shrink-0 h-8 px-1 inline-flex items-center justify-center gap-1 text-ui-sm font-bold text-[var(--ink-soft)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    aria-expanded="false"
                    aria-label={`展開 ${student.name}`}
                >
                    <ChevronDown size={18} strokeWidth={2} />
                    <span className="hidden sm:inline">展開</span>
                </button>
            </div>
        );
    }

    return (
        <div
            onClick={handleRowClick}
            className={[
                'r-card b-ink transition-all duration-150 overflow-hidden cursor-pointer',
                'grid grid-cols-[minmax(0,1fr)] md:grid-cols-[2.75rem_minmax(12.5rem,1fr)_minmax(0,2fr)_8.125rem]',
                isFocused ? 'sh-card -translate-x-[1px] -translate-y-[1px]' : 'sh-sm',
                isThisGenerating ? 'ring-2 ring-offset-2 ring-[var(--honey)]' : '',
            ].filter(Boolean).join(' ')}
            style={{
                background: isFocused
                    ? 'var(--honey-soft)'
                    : isSelected
                        ? 'var(--paper-2)'
                        : 'var(--card)',
            }}
        >
            {/* ── 第 1 欄：checkbox ───────────────────── */}
            <label
                onClick={(e) => e.stopPropagation()}
                className="hidden md:flex p-4 items-start justify-center border-r border-[var(--line-soft)] cursor-pointer hover:bg-[var(--honey-soft)]"
            >
                {checkbox}
            </label>

            {/* ── 第 2 欄：學生資訊（號碼 + 姓名 + status + 標籤 + 手動補充） ───────────────────── */}
            <div className="p-4 md:border-r md:border-[var(--line-soft)] space-y-3">
                {/* mobile 用 header row：NO. 方塊 + checkbox + 姓名 + status */}
                <div className="md:hidden flex items-center gap-2 mb-2">
                    {/* NO. 大方塊 — 對齊 mobile.html 設計 */}
                    <div
                        className="w-12 h-12 shrink-0 b-ink r-btn flex flex-col items-center justify-center font-black"
                        style={{ background: isFocused ? 'var(--honey)' : 'var(--honey-soft)' }}
                        aria-hidden="true"
                    >
                        <div className="text-ui-xs font-mono leading-none text-[var(--ink-soft)]">NO.</div>
                        <div className={`${seatNumber.length > 3 ? 'text-ui-xs' : 'text-ui-lg'} font-mono leading-none mt-0.5`}>
                            {seatNumber}
                        </div>
                    </div>
                    {checkboxArea}
                    <span className="font-black text-ui-lg leading-tight flex-1 min-w-0 [overflow-wrap:anywhere]">
                        <HighlightText text={student.name} highlight={searchQuery} />
                    </span>
                    {/* 很窄的手機把位置讓給姓名 */}
                    <span className="hidden min-[360px]:block shrink-0"><StatusBadge status={status} /></span>
                    {status === 'done' && (
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onToggleCollapse(student.id); }}
                            className="shrink-0 w-9 h-9 min-w-0 min-h-0 inline-flex items-center justify-center text-[var(--ink-soft)]"
                            aria-expanded="true"
                            aria-label={`收合 ${student.name}`}
                        >
                            <ChevronUp size={18} strokeWidth={2} />
                        </button>
                    )}
                </div>

                {/* desktop 用：No. + 大姓名 */}
                <div className="hidden md:block">
                    <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-ui-xs text-[var(--ink-mute)] uppercase tracking-widest">No.</span>
                        <span className="font-mono text-[1.25rem] font-black tracking-tight leading-none">
                            {seatNumber}
                        </span>
                    </div>
                    <div className="text-[1.25rem] font-black tracking-tight mt-2 leading-tight">
                        <HighlightText text={student.name} highlight={searchQuery} />
                    </div>
                </div>

                {/* status（手機放在姓名旁邊） */}
                <div className="hidden md:block">
                    <StatusBadge status={status} />
                </div>

                {/* 哪一班（看全部學生時才有） */}
                {student.className && (
                    <div className="inline-flex items-center gap-1.5 text-ui-sm font-bold text-[var(--ink-soft)] max-w-full">
                        <School size={15} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{student.className}</span>
                    </div>
                )}

                {/* 標籤區 */}
                <div>
                    <div className="text-ui-xs font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)] mb-1.5">
                        特質標籤
                    </div>

                    {/* 已選標籤 chips（滑鼠點 chip 區也可開成語庫，鍵盤用下面的按鈕） */}
                    {student.selectedTags?.length > 0 && (
                        <div
                            onClick={(e) => {
                                e.stopPropagation();
                                onFocus(student.id);
                                onOpenSidebar?.(student.id);
                            }}
                            className="flex flex-wrap gap-1.5 cursor-pointer mb-2"
                        >
                            {student.selectedTags.map((tag, idx) => (
                                <Chip
                                    key={`${tag}-${idx}`}
                                    color={TAG_COLORS[idx % TAG_COLORS.length]}
                                    soft
                                    size="sm"
                                    onClose={() => onRemoveTag(student.id, tag)}
                                >
                                    <HighlightText text={tag} highlight={searchQuery} />
                                </Chip>
                            ))}
                        </div>
                    )}

                    {/* 成語庫入口 — 大且明顯：RWD 全寬、44px 觸控目標、honey 主色，
                        點了鎖定該生並打開右側成語庫，不必再捲到頁首 */}
                    <button
                        type="button"
                        data-guide="tag-button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onFocus(student.id);
                            onOpenSidebar?.(student.id);
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 b-ink sh-btn r-btn h-11 px-3 text-ui-base sm:text-ui-md font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        style={{ background: 'var(--honey)' }}
                        title={`為 ${student.name} 開啟成語庫`}
                        aria-label={`為 ${student.name} 開啟成語庫挑選特質標籤`}
                    >
                        <BookOpen size={18} strokeWidth={2.2} />
                        開啟成語庫
                    </button>
                </div>

                {/* 手動補充 */}
                <input
                    type="text"
                    value={student.manualTraits || ''}
                    onChange={(e) => onUpdateStudent(student.id, 'manualTraits', e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="✏️ 手動輸入補充…"
                    disabled={isGenerating || isThisGenerating}
                    className="w-full px-2.5 h-9 text-ui-sm font-medium b-soft r-btn bg-white outline-none disabled:opacity-50 focus:border-[var(--ink)] focus:ring-2 focus:ring-honey-soft text-[var(--ink)] placeholder:text-[var(--ink-mute)]"
                    aria-label="手動補充特質"
                />
            </div>

            {/* ── 第 3 欄：評語 ───────────────────── */}
            <div className="p-4 min-w-0">
                <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                    <div className="flex items-center gap-2 text-ui-xs font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
                        🐝 AI 評語
                    </div>
                    <div className="flex items-center gap-1">
                        {onOpenHistory && !isEmpty && !isError && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onOpenHistory(student); }}
                                className="h-8 px-1.5 r-btn text-ui-xs font-bold text-[var(--ink-soft)] hover:text-[var(--ink)] inline-flex items-center gap-1"
                                title="查看評語歷史"
                            >
                                <Clock size={14} strokeWidth={1.8} /> 歷史
                            </button>
                        )}
                        {onSaveTemplate && canSaveTemplate && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onSaveTemplate(student); }}
                                className="h-8 px-1.5 r-btn text-ui-xs font-bold text-[var(--ink-soft)] hover:text-[var(--coral-ink)] inline-flex items-center gap-1"
                                title="收藏為範本"
                            >
                                <Heart size={14} strokeWidth={1.8} /> 收藏
                            </button>
                        )}
                        {!isEmpty && (
                            <span className={`font-mono text-ui-xs ${getWordCountColor(student.comment.length)}`}>
                                {student.comment.length} <span className="text-[var(--ink-mute)]">字</span>
                            </span>
                        )}
                    </div>
                </div>

                {isEmpty ? (
                    <div
                        className="b-dash r-btn p-4 min-h-[7.5rem] flex flex-col items-center justify-center text-center gap-2"
                        style={{ background: 'var(--well)' }}
                    >
                        <div className="text-ui-base text-[var(--ink-soft)] font-bold">
                            尚未產生評語
                        </div>
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onGenerateSingle(student.id); }}
                            disabled={isGenerating || isThisGenerating}
                            style={{ background: 'var(--honey)' }}
                            className="b-ink sh-sm r-btn px-3 h-8 text-ui-sm font-bold inline-flex items-center gap-1.5 btn-press disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        >
                            {isThisGenerating ? (
                                <Loader2 size={15} strokeWidth={1.8} className="animate-spin" />
                            ) : (
                                <Sparkles size={15} strokeWidth={1.8} />
                            )}
                            立即生成
                        </button>
                    </div>
                ) : (
                    <AutoTextarea
                        value={student.comment}
                        onChange={(e) => onUpdateStudent(student.id, 'comment', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={isThisGenerating}
                        className={[
                            'bg-lined r-btn b-soft p-3.5 leading-[1.75rem] text-ui-md tracking-[0.01em]',
                            'block w-full min-h-[7.5rem] md:min-h-[8.75rem] outline-none',
                            'text-[var(--ink)] focus:border-[var(--ink)] focus:ring-2 focus:ring-honey-soft',
                            isThisGenerating ? 'opacity-70 animate-pulse' : '',
                            isError ? 'text-[var(--coral-ink)]' : '',
                        ].filter(Boolean).join(' ')}
                        placeholder="等待 AI 魔法產生…"
                        aria-label={`${student.name} 的評語`}
                    />
                )}

                {/* 評語調整工具 */}
                {!isEmpty && !isError && onAdjustComment && (
                    <CommentAdjuster
                        comment={student.comment}
                        studentName={student.name}
                        onAdjust={(type, tone) => onAdjustComment(student.id, type, tone)}
                        isAdjusting={isThisAdjusting}
                        disabled={isGenerating || isThisGenerating}
                    />
                )}
            </div>

            {/* ── 第 4 欄：操作 ───────────────────── */}
            <div
                className="p-3 md:p-4 flex flex-row md:flex-col items-stretch gap-2 md:w-[8.125rem] md:bg-[var(--paper-2)]/40 md:border-l md:border-[var(--line-soft)]"
            >
                {/* 主動作：生成 / 重生 */}
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onGenerateSingle(student.id); }}
                    disabled={isGenerating || isThisGenerating}
                    style={{ background: isEmpty ? 'var(--honey)' : 'var(--mint)' }}
                    className="flex-1 md:flex-none b-ink sh-btn r-btn md:h-[4.375rem] py-2 md:py-0 flex flex-row md:flex-col items-center justify-center gap-1 font-black btn-press disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    aria-label={isEmpty ? `為 ${student.name} 生成評語` : `重新生成 ${student.name} 的評語`}
                >
                    {isThisGenerating ? (
                        <Loader2 size={18} strokeWidth={1.8} className="animate-spin" />
                    ) : (
                        <Sparkles size={isEmpty ? 18 : 16} strokeWidth={1.8} />
                    )}
                    <span className="text-ui-sm">
                        {isThisGenerating ? '生成中' : (isEmpty ? '生成' : '重生')}
                    </span>
                </button>

                {/* 刪除 — desktop 顯示為小 ghost；mobile 也用同樣按鈕但放在 row */}
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onDeleteStudent(student.id); }}
                    disabled={isGenerating || isThisGenerating}
                    className="md:h-9 px-2 md:px-0 r-btn text-[var(--ink-soft)] hover:text-[var(--coral-ink)] inline-flex items-center justify-center gap-1 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-soft"
                    title="刪除學生"
                    aria-label={`刪除學生 ${student.name}`}
                >
                    <Trash2 size={18} strokeWidth={1.8} />
                    <span className="text-ui-sm font-bold">刪除</span>
                </button>

                {status === 'done' && (
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onToggleCollapse(student.id); }}
                        className="hidden md:inline-flex h-9 r-btn text-ui-sm font-bold text-[var(--ink-soft)] hover:text-[var(--ink)] items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        aria-expanded="true"
                        aria-label={`收合 ${student.name}`}
                    >
                        <ChevronUp size={18} strokeWidth={1.8} /> 收合
                    </button>
                )}
            </div>
        </div>
    );
};

// memo: 只在相關 props 變化時才 re-render（避免 30+ 列表全體重繪）
// 事件函式不比對，所以 StudentTable 必須傳固定不變、內部永遠呼叫最新版本的函式
const areEqual = (prev, next) => {
    if (prev.student.id !== next.student.id) return false;
    if (prev.student.name !== next.student.name) return false;
    if (prev.student.number !== next.student.number) return false;
    if (prev.student.className !== next.student.className) return false;
    if (prev.student.comment !== next.student.comment) return false;
    if (prev.student.manualTraits !== next.student.manualTraits) return false;
    if (prev.student.selectedTags?.length !== next.student.selectedTags?.length) return false;
    if (prev.student.selectedTags?.some((t, i) => t !== next.student.selectedTags[i])) return false;
    if (prev.isSelected !== next.isSelected) return false;
    if (prev.isFocused !== next.isFocused) return false;
    if (prev.isGenerating !== next.isGenerating) return false;
    if (prev.isGeneratingSingle !== next.isGeneratingSingle) return false;
    if (prev.adjustingStudentId !== next.adjustingStudentId) return false;
    if (prev.searchQuery !== next.searchQuery) return false;
    if (prev.isCollapsed !== next.isCollapsed) return false;
    return true;
};

export default React.memo(StudentRow, areEqual);
