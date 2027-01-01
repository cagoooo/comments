import React, { useRef, useState } from 'react';
import { Plus, Eraser, Hash, FileSpreadsheet, Upload, ArrowRight } from 'lucide-react';
import { Card, StickerTab } from './atoms';

/**
 * 學生名單輸入面板（Step 1）
 *
 * 新設計：紙質卡片 + peach StickerTab + bg-lined textarea + 紙膠帶頂部裝飾。
 * 保留既有 Excel 拖拽 / 檔案選擇 / 批次產生座號 / disabled-while-generating 行為。
 */
const InputPanel = ({
    rawInput,
    setRawInput,
    numberCount,
    setNumberCount,
    onGenerateStudents,
    onGenerateNumbers,
    onClearInput,
    onImportFile, // 選了 Excel 檔 → 打開匯入視窗預覽
    parsedNames, // 目前輸入框辨識出來的學生（{ number?, name }）
    duplicateCount,
    isGenerating,
    targetClassName = '', // 目前看的班級，新學生會加到這一班
}) => {
    const fileInputRef = useRef(null);
    const [isDragOver, setIsDragOver] = useState(false);

    const count = parsedNames.length;
    const numbered = parsedNames.filter(s => s.number);

    const handleDragOver = (e) => { e.preventDefault(); setIsDragOver(true); };
    const handleDragLeave = (e) => { e.preventDefault(); setIsDragOver(false); };
    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onImportFile(file);
    };

    return (
        <div className="relative pt-4 flex-1 w-full" data-guide="name-input">
            <Card className="overflow-visible">
                <StickerTab color="peach" number="1">學生名單</StickerTab>

                {/* 頂部裝飾紙膠帶 */}
                <div
                    className="tape"
                    style={{ top: -10, right: 60, transform: 'rotate(8deg)' }}
                    aria-hidden="true"
                />

                <div className="p-4 sm:p-5 pt-7 grid grid-cols-1 md:grid-cols-[1fr_8.75rem] gap-3 sm:gap-4">

                    {/* ── 左：textarea + 座號 row ───────────────────── */}
                    <div className="flex flex-col gap-3">
                        {/* textarea（紙線稿背景） */}
                        <div
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            className={[
                                'b-ink r-btn bg-lined relative min-h-[10rem]',
                                isDragOver ? 'ring-2 ring-offset-2 ring-[var(--sky)]' : '',
                            ].join(' ')}
                            style={{ boxShadow: 'inset 0 1px 0 rgba(31,27,22,0.04)' }}
                        >
                            {count > 0 && (
                                <div className="absolute top-2.5 right-3 text-ui-sm font-bold text-[var(--ink-soft)] pointer-events-none z-10">
                                    {count} 位
                                </div>
                            )}

                            <textarea
                                value={rawInput}
                                onChange={(e) => setRawInput(e.target.value)}
                                disabled={isGenerating}
                                placeholder={[
                                    '在這裡打字，一行一位學生，例如：',
                                    '王小明',
                                    '2 李大華（可以加座號）',
                                    '也能從 Excel 複製貼上',
                                ].join('\n')}
                                className="w-full min-h-[10rem] p-4 pt-4 bg-transparent outline-none text-ui-md leading-[1.75rem] resize-none text-[var(--ink)] placeholder:text-[var(--ink-mute)] placeholder:leading-[1.75rem]"
                                aria-label="學生名單輸入區"
                            />

                            {isDragOver && (
                                <div className="absolute inset-0 bg-[var(--sky-soft)] border-2 border-dashed border-[var(--sky)] rounded-[var(--r-btn)] flex flex-col items-center justify-center text-[var(--ink)] z-20">
                                    <Upload size={28} strokeWidth={1.8} className="mb-2" />
                                    <span className="font-bold text-ui-base">放開以匯入 Excel</span>
                                </div>
                            )}
                        </div>

                        {/* 辨識結果：有認出座號或重複時才說 */}
                        {(numbered.length > 0 || duplicateCount > 0) && (
                            <div className="text-ui-sm text-[var(--ink-soft)] leading-relaxed" role="status">
                                {numbered.length > 0 && (
                                    <div>
                                        認出座號：
                                        <span className="font-bold text-[var(--ink)]">
                                            {numbered.slice(0, 3).map(s => `${s.number} 號 ${s.name}`).join('、')}
                                        </span>
                                        {numbered.length > 3 && ` 等 ${numbered.length} 位`}
                                    </div>
                                )}
                                {duplicateCount > 0 && (
                                    <div>
                                        有 <span className="font-bold text-[var(--ink)]">{duplicateCount} 位</span> 已經在名單裡，按「加入名單」時會先問您
                                    </div>
                                )}
                            </div>
                        )}

                        {targetClassName && (
                            <div className="text-ui-sm text-[var(--ink-soft)]">
                                新加入的學生會放在「<span className="font-bold text-[var(--ink)]">{targetClassName}</span>」
                            </div>
                        )}

                        {/* 批次產生座號 */}
                        <div
                            className="b-ink r-btn flex items-center gap-1.5 sm:gap-3 lg:gap-1.5 xl:gap-3 px-2 sm:px-3.5 lg:px-2 xl:px-3.5 h-12"
                            style={{ background: 'var(--peach-soft)' }}
                        >
                            <Hash size={17} strokeWidth={1.8} className="shrink-0 hidden sm:block lg:hidden xl:block" />
                            <span className="font-bold text-ui-base shrink-0">批次產生</span>
                            <input
                                type="number"
                                min="1"
                                max="100"
                                value={numberCount}
                                onChange={(e) => setNumberCount(Number(e.target.value))}
                                disabled={isGenerating}
                                className="w-12 sm:w-14 lg:w-12 xl:w-14 h-9 shrink-0 bg-white text-center b-ink r-btn font-mono font-bold text-ui-base outline-none disabled:opacity-50"
                                aria-label="座號數量"
                            />
                            <span className="font-bold text-ui-base shrink-0">個座號</span>
                            <button
                                onClick={onGenerateNumbers}
                                disabled={isGenerating}
                                className="ml-auto h-9 min-h-0 px-2 sm:px-3 lg:px-2 xl:px-3 bg-white b-ink r-btn font-bold text-ui-sm btn-press sh-sm inline-flex items-center gap-1 shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            >
                                產生序號 <ArrowRight size={14} strokeWidth={1.8} className="hidden sm:block lg:hidden xl:block" />
                            </button>
                        </div>
                    </div>

                    {/* ── 右：3 顆 CTA 按鈕 ───────────────────── */}
                    <div className="flex flex-row md:flex-col gap-2 sm:gap-2.5">
                        {/* 加入名單（主要） */}
                        <button
                            onClick={onGenerateStudents}
                            disabled={isGenerating || !rawInput.trim()}
                            style={{ background: 'var(--mint)' }}
                            className="b-ink sh-btn r-btn flex-1 md:flex-none md:h-[5.5rem] py-3 md:py-0 flex flex-col items-center justify-center gap-1 font-black btn-press disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            aria-label="加入學生名單"
                        >
                            <Plus size={22} strokeWidth={1.8} />
                            <span className="text-ui-base sm:text-ui-md">加入名單</span>
                        </button>

                        {/* Excel 匯入 */}
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isGenerating}
                            style={{ background: 'var(--sky-soft)' }}
                            className="b-ink sh-sm r-btn flex-1 md:flex-none md:h-11 py-2.5 md:py-0 flex items-center justify-center gap-2 font-bold text-ui-sm sm:text-ui-base btn-press disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            title="從 Excel 匯入學生"
                            aria-label="從 Excel 檔案匯入學生"
                        >
                            <FileSpreadsheet size={17} strokeWidth={1.8} />
                            <span>Excel</span>
                            <span className="hidden md:inline">匯入</span>
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={(e) => {
                                const file = e.target.files[0];
                                e.target.value = ''; // 同一個檔案改完可以再選一次
                                if (file) onImportFile(file);
                            }}
                            className="hidden"
                        />

                        {/* 只清掉輸入框的字，不會動到已加入的學生（刪除全班在下載列右邊） */}
                        <button
                            onClick={onClearInput}
                            disabled={isGenerating || !rawInput}
                            className="b-dash r-btn flex-1 md:flex-none md:h-11 py-2.5 md:py-0 flex items-center justify-center gap-2 font-bold text-ui-sm sm:text-ui-base text-[var(--ink-soft)] hover:text-[var(--coral-ink)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-soft"
                            title="只清空輸入框，不會刪除已加入的學生"
                            aria-label="清空輸入框，不會刪除已加入的學生"
                        >
                            <Eraser size={17} strokeWidth={1.8} className="hidden sm:block" />
                            <span>清空輸入框</span>
                        </button>
                    </div>
                </div>
            </Card>
        </div>
    );
};

export default InputPanel;
