import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import StudentRow, { isStudentDone } from './StudentRow';
import { Btn } from './atoms';
import { UNASSIGNED } from '../utils/classes';

const COLLAPSE_DONE_KEY = 'collapse_done_students';

/**
 * 回傳固定不變的函式，內部永遠呼叫最新的 fn
 * StudentRow 不比對事件函式；直接傳的話，改了語氣或字數後按「重生」會用到舊設定
 */
const useLatest = (fn) => {
    const ref = useRef(fn);
    ref.current = fn;
    return useCallback((...args) => ref.current?.(...args), []);
};

/** 名單空白時的說明卡 */
const EmptyCard = ({ icon, title, hint, children }) => (
    <div className="b-dash r-card p-10 text-center bg-white">
        <div className="text-4xl mb-3" aria-hidden="true">{icon}</div>
        <div className="text-[var(--ink-soft)] font-bold text-ui-lg">{title}</div>
        <div className="text-[var(--ink-soft)] text-ui-sm mt-1">{hint}</div>
        {children && <div className="mt-4">{children}</div>}
    </div>
);

/**
 * 學生列表 wrapper
 *
 * 從 table-based 改為 list-of-cards。
 * - 桌面 + 手機都用同一個 StudentRow（內部用 CSS grid 切換 layout）
 * - 頂部 strip 顯示「學生 N 人 · 已完成 · 已選」+ 全選 checkbox + 收合已完成／全部展開
 * - 底部「— 已顯示全部 N 位 —」結尾
 * - 空狀態：dashed border 卡片 + 引導文字
 */
const StudentTable = ({
    students,
    selectedIds, // 只有畫面上看得到的
    hiddenSelectedCount = 0, // 勾過但被篩選藏起來的
    isFiltering = false,
    onClearFilters,
    isLoadFailed = false,
    emptyClass = null, // 這個班級還沒有學生時，{ name, unassignedCount, onFill, onPick, onShowAll }
    focusedStudentId,
    isGenerating,
    isGeneratingSingle,
    onToggleSelection,
    onToggleAllSelection,
    onFocusStudent,
    onOpenSidebar,
    onRemoveTag,
    onUpdateStudent,
    onDeleteStudent,
    onGenerateSingle,
    onSaveTemplate,
    onOpenHistory,
    readOnly = false, // 保留接受但目前不實作（既有也未實作）
    searchQuery = '',
    onAdjustComment,
    adjustingStudentId,
}) => {
    const total = students.length;
    const selectedCount = selectedIds.size;
    const allSelected = total > 0 && selectedCount === total;

    const rowHandlers = {
        onToggleSelection: useLatest(onToggleSelection),
        onFocus: useLatest(onFocusStudent),
        onOpenSidebar: useLatest(onOpenSidebar),
        onRemoveTag: useLatest(onRemoveTag),
        onUpdateStudent: useLatest(onUpdateStudent),
        onDeleteStudent: useLatest(onDeleteStudent),
        onGenerateSingle: useLatest(onGenerateSingle),
        onSaveTemplate: useLatest(onSaveTemplate),
        onOpenHistory: useLatest(onOpenHistory),
        onAdjustComment: useLatest(onAdjustComment),
    };

    // ── 收合已完成的學生 ──
    const [collapsedIds, setCollapsedIds] = useState(() => new Set());
    const doneIds = useMemo(() => students.filter(isStudentDone).map(s => s.id), [students]);
    const collapsedCount = doneIds.filter(id => collapsedIds.has(id)).length;
    const openDoneCount = doneIds.length - collapsedCount;

    // 上次選了收合，下次打開網頁也先收合
    const isRestored = useRef(false);
    useEffect(() => {
        if (isRestored.current || total === 0) return;
        isRestored.current = true;
        if (localStorage.getItem(COLLAPSE_DONE_KEY) === '1') setCollapsedIds(new Set(doneIds));
    }, [total, doneIds]);

    // 評語被清掉或重寫的學生自動展開，讓老師看得到新的結果
    useEffect(() => {
        const done = new Set(doneIds);
        setCollapsedIds(prev => {
            const reopened = students.filter(s => prev.has(s.id) && !done.has(s.id));
            if (reopened.length === 0) return prev;
            const next = new Set(prev);
            reopened.forEach(s => next.delete(s.id));
            return next;
        });
    }, [students, doneIds]);

    const toggleCollapse = useCallback((id) => {
        setCollapsedIds(prev => {
            const next = new Set(prev);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    }, []);

    const setAllCollapsed = (collapsed) => {
        setCollapsedIds(new Set(collapsed ? doneIds : []));
        localStorage.setItem(COLLAPSE_DONE_KEY, collapsed ? '1' : '0');
    };

    if (total === 0 && isLoadFailed) {
        return (
            <EmptyCard icon="📡" title="名單暫時讀不到" hint="資料還在雲端，請確認網路後重新整理">
                <Btn color="honey" onClick={() => window.location.reload()}>重新整理</Btn>
            </EmptyCard>
        );
    }

    if (total === 0 && isFiltering) {
        return (
            <EmptyCard icon="🔍" title="沒有符合的學生" hint="學生資料都還在，只是被搜尋或篩選條件藏起來了">
                <Btn color="honey" onClick={onClearFilters}>顯示全部學生</Btn>
            </EmptyCard>
        );
    }

    if (total === 0 && emptyClass) {
        const { id, name, unassignedCount, onFill, onPick, onShowAll } = emptyClass;
        if (id === UNASSIGNED) {
            return (
                <EmptyCard icon="🎉" title="學生都分好班了" hint="從左上角的班級名稱可以切換要看哪一班">
                    <Btn color="honey" onClick={onShowAll}>看全部學生</Btn>
                </EmptyCard>
            );
        }
        return unassignedCount > 0 ? (
            <EmptyCard icon="🏫" title={`「${name}」還沒有學生`} hint={`有 ${unassignedCount} 位學生還沒分班，要放到這一班嗎？`}>
                <div className="flex flex-wrap justify-center gap-3">
                    <Btn color="honey" onClick={onFill}>{unassignedCount} 位都放到「{name}」</Btn>
                    <Btn onClick={onPick}>我要自己挑</Btn>
                </div>
            </EmptyCard>
        ) : (
            <EmptyCard icon="🏫" title={`「${name}」還沒有學生`} hint="在上方「① 學生名單」輸入姓名，會直接加到這一班">
                <Btn onClick={onShowAll}>看全部學生</Btn>
            </EmptyCard>
        );
    }

    if (total === 0) {
        return (
            <EmptyCard icon="📝" title="還沒有學生資料" hint="在上方「① 學生名單」輸入姓名，或把 Excel 檔拖進去" />
        );
    }

    return (
        <div className="space-y-3">
            {/* 頂部 strip — 全選 + 計數 */}
            <div className="flex items-center justify-between text-ui-xs font-bold uppercase tracking-[0.18em] text-[var(--ink-soft)] px-1 flex-wrap gap-2">
                <label className="flex items-center gap-3 min-h-11 pr-2 cursor-pointer normal-case tracking-normal">
                    <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => onToggleAllSelection(students.map(s => s.id))}
                        disabled={isGenerating}
                        aria-label={allSelected ? '取消全選' : `全選畫面上的 ${total} 位`}
                    />
                    <span className="text-ui-sm">
                        學生 <span className="font-mono text-[var(--ink)]">{total}</span> 人
                        <span className="mx-1.5 text-[var(--ink-mute)]">·</span>
                        已完成 <span className="font-mono text-[var(--ink)]">{doneIds.length}</span>
                        {selectedCount > 0 && (
                            <>
                                <span className="mx-1.5 text-[var(--ink-mute)]">·</span>
                                已選 <span className="font-mono text-[var(--ink)]">{selectedCount}</span>
                            </>
                        )}
                        {hiddenSelectedCount > 0 && (
                            <span className="text-[var(--ink)]">
                                （另有 {hiddenSelectedCount} 位勾選的沒顯示，不會動到）
                            </span>
                        )}
                    </span>
                </label>

                <div className="flex items-center gap-2 normal-case tracking-normal">
                    {openDoneCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setAllCollapsed(true)}
                            className="b-ink sh-sm r-btn bg-white h-9 px-3 inline-flex items-center gap-1 text-ui-sm font-bold text-[var(--ink)] btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        >
                            <ChevronUp size={17} strokeWidth={2} /> 收合已完成 ({openDoneCount})
                        </button>
                    )}
                    {collapsedCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setAllCollapsed(false)}
                            className="b-ink sh-sm r-btn bg-white h-9 px-3 inline-flex items-center gap-1 text-ui-sm font-bold text-[var(--ink)] btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        >
                            <ChevronDown size={17} strokeWidth={2} /> 全部展開
                        </button>
                    )}
                </div>
            </div>

            {/* 列表 */}
            <div className="space-y-3">
                {students.map(student => (
                    <StudentRow
                        key={student.id}
                        student={student}
                        isSelected={selectedIds.has(student.id)}
                        isFocused={focusedStudentId === student.id}
                        isGenerating={isGenerating}
                        isGeneratingSingle={isGeneratingSingle}
                        {...rowHandlers}
                        searchQuery={searchQuery}
                        isCollapsed={collapsedIds.has(student.id) && isStudentDone(student)}
                        onToggleCollapse={toggleCollapse}
                        adjustingStudentId={adjustingStudentId}
                    />
                ))}
            </div>

            {/* 結尾 */}
            <div className="flex items-center justify-center py-6 text-ui-sm text-[var(--ink-soft)]">
                <span className="b-dash rounded-full px-4 py-1.5 font-bold">
                    — 已顯示全部 {total} 位 —
                </span>
            </div>
        </div>
    );
};

export default React.memo(StudentTable);
