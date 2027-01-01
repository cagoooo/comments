import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Eye } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import ModalShell from './ui/ModalShell';
import { Btn } from './atoms';
import './print-modal-print.css';

/**
 * 列印與 PDF 匯出 Modal
 *
 * 統一走瀏覽器原生 window.print() + @media print（取代肥大且易縮字的 html2canvas + jsPDF），
 * 自動換頁、表頭每頁重複、學生評語不切半，列印對話框內選「另存為 PDF」即可取得清晰 PDF。
 */
const PrintModal = ({
    isOpen,
    onClose,
    students,
    currentClassName = '學生評語',
}) => {
    const { toast } = useToast();
    const [showPreview, setShowPreview] = useState(false);
    const [options, setOptions] = useState({
        includeNumber: true,
        includeTraits: true,
        onlyWithComments: false,
    });

    const isValidComment = (c) => !!c?.trim() && !c.trim().startsWith('❌');
    const studentsWithComments = students.filter(s => isValidComment(s.comment));
    const studentsToExport = options.onlyWithComments ? studentsWithComments : students;
    const today = new Date().toLocaleDateString('zh-TW');

    const handlePrintOrPdf = () => {
        if (studentsToExport.length === 0) {
            toast.warning('沒有學生資料可列印');
            return;
        }
        toast.success?.('🖨️ 即將開啟列印對話框，可選擇印表機或「另存為 PDF」') ??
            toast('🖨️ 即將開啟列印對話框，可選擇印表機或「另存為 PDF」');
        setTimeout(() => window.print(), 350);
    };

    if (!isOpen) return null;

    const renderTable = (isPrintSheet = false) => (
        <table className={isPrintSheet ? undefined : 'w-full border-collapse text-ui-sm'}>
            <thead>
                <tr style={isPrintSheet ? undefined : { background: 'var(--paper-2)' }}>
                    {options.includeNumber && (
                        <th className={isPrintSheet ? 'cps-col-num' : 'border border-[var(--ink)] p-2 w-14'}>座號</th>
                    )}
                    <th className={isPrintSheet ? 'cps-col-name' : 'border border-[var(--ink)] p-2 w-20'}>姓名</th>
                    {options.includeTraits && (
                        <th className={isPrintSheet ? 'cps-col-traits' : 'border border-[var(--ink)] p-2 w-32'}>特質</th>
                    )}
                    <th className={isPrintSheet ? 'cps-col-comment' : 'border border-[var(--ink)] p-2'}>評語</th>
                </tr>
            </thead>
            <tbody>
                {studentsToExport.map((student, index) => (
                    <tr key={student.id}>
                        {options.includeNumber && (
                            <td className={isPrintSheet ? 'cps-col-num' : 'border border-[var(--ink)] p-2 text-center font-mono'}>
                                {student.number || index + 1}
                            </td>
                        )}
                        <td className={isPrintSheet ? 'cps-col-name' : 'border border-[var(--ink)] p-2 font-bold'}>
                            {student.name}
                        </td>
                        {options.includeTraits && (
                            <td className={isPrintSheet ? 'cps-col-traits' : 'border border-[var(--ink)] p-2 text-ui-xs text-[var(--ink-soft)]'}>
                                {(student.selectedTags || []).join('、') || '—'}
                            </td>
                        )}
                        <td className={isPrintSheet ? 'cps-col-comment' : 'border border-[var(--ink)] p-2 leading-relaxed whitespace-pre-wrap'}>
                            {isValidComment(student.comment) ? student.comment : '—'}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );

    const printablePortal = typeof document !== 'undefined'
        ? createPortal(
            <div id="comments-print-sheet" style={{ display: 'none' }} aria-hidden="true">
                <div className="cps-header">
                    <h1 className="cps-title">{currentClassName} 學期評語總表</h1>
                    <p className="cps-meta">
                        共 {studentsToExport.length} 位學生 · 列印日期 {today} · 點石成金蜂
                    </p>
                </div>
                {studentsToExport.length > 0 && renderTable(true)}
            </div>,
            document.body
        )
        : null;

    return (
        <>
            <ModalShell
                open={isOpen}
                onClose={onClose}
                width={760}
                eyebrow="Print / PDF Export"
                tapeColor="peach"
                icon={<Printer size={18} strokeWidth={1.8} />}
                title="列印與 PDF 匯出"
                subtitle={
                    <>📚 <span className="font-bold text-[var(--ink)]">{currentClassName}</span> · {today}</>
                }
                footer={
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-ui-xs text-[var(--ink-soft)] hidden sm:inline">
                            瀏覽器原生排版：自動分頁、字體銳利不縮字
                        </span>
                        <Btn variant="outline" size="sm" onClick={onClose} className="ml-auto">
                            關閉
                        </Btn>
                    </div>
                }
            >
                <div className="px-5 sm:px-7 py-4 space-y-4">

                    {/* 統計 banner */}
                    <div
                        className="b-ink r-card p-4"
                        style={{
                            background: studentsWithComments.length > 0
                                ? 'var(--mint-soft)'
                                : 'var(--coral-soft)',
                        }}
                    >
                        <p className="font-black text-ui-base mb-1 uppercase tracking-wider text-[var(--ink-soft)]">
                            📊 匯出資訊
                        </p>
                        <p className="text-ui-base">
                            總學生數：<strong>{students.length}</strong> 人
                            <span className="mx-2 text-[var(--ink-mute)]">·</span>
                            有評語：<strong style={{ color: studentsWithComments.length > 0 ? 'var(--mint)' : 'var(--coral)' }}>
                                {studentsWithComments.length}
                            </strong> 人
                        </p>
                        {studentsWithComments.length === 0 && (
                            <p className="mt-2 text-ui-sm font-bold" style={{ color: 'var(--coral-ink)' }}>
                                ⚠️ 目前沒有任何學生有評語，請先生成評語後再匯出
                            </p>
                        )}
                    </div>

                    {/* 選項 */}
                    <div className="b-ink sh-sm r-card bg-white p-4">
                        <h4 className="font-black text-ui-base mb-3 uppercase tracking-wider text-[var(--ink-soft)]">
                            顯示選項
                        </h4>
                        <div className="space-y-2">
                            {[
                                { key: 'includeNumber', label: '顯示座號' },
                                { key: 'includeTraits', label: '顯示特質標籤' },
                                { key: 'onlyWithComments', label: '僅匯出有評語的學生' },
                            ].map(({ key, label }) => (
                                <label
                                    key={key}
                                    className="flex items-center gap-2 cursor-pointer p-2 b-soft r-btn hover:bg-[var(--paper-2)]"
                                >
                                    <input
                                        type="checkbox"
                                        checked={options[key]}
                                        onChange={(e) => setOptions(p => ({ ...p, [key]: e.target.checked }))}
                                    />
                                    <span className="font-bold text-ui-sm">{label}</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    {/* 預覽切換 */}
                    <Btn
                        variant="outline"
                        size="md"
                        onClick={() => setShowPreview(!showPreview)}
                        className="w-full"
                        icon={<Eye size={18} strokeWidth={1.8} />}
                    >
                        {showPreview ? '隱藏預覽' : '預覽內容'}
                    </Btn>

                    {/* 預覽 */}
                    {showPreview && (
                        <div className="b-ink sh-sm r-card bg-white p-4 max-h-72 overflow-y-auto">
                            <div className="text-center mb-4">
                                <h2 className="text-[1.125rem] font-bold">{currentClassName}</h2>
                                <p className="text-ui-xs text-[var(--ink-soft)]">{today}</p>
                            </div>
                            {studentsToExport.length === 0 ? (
                                <div className="text-center py-8 text-[var(--ink-soft)]">
                                    <div className="text-3xl mb-2" aria-hidden="true">📝</div>
                                    <p className="font-bold text-ui-base">沒有可匯出的內容</p>
                                    <p className="text-ui-xs mt-1 text-[var(--ink-mute)]">
                                        請先為學生生成評語，或取消「僅匯出有評語的學生」選項
                                    </p>
                                </div>
                            ) : (
                                renderTable(false)
                            )}
                        </div>
                    )}

                    {/* 動作：統一走瀏覽器原生列印（可印表機或另存 PDF） */}
                    <div className="space-y-1.5">
                        <Btn
                            color="mint"
                            size="lg"
                            onClick={handlePrintOrPdf}
                            disabled={studentsToExport.length === 0}
                            className="w-full"
                            icon={<Printer size={17} strokeWidth={1.8} />}
                        >
                            列印 / 儲存為 PDF
                        </Btn>
                        <p className="text-center text-ui-xs text-[var(--ink-soft)]">
                            💡 在列印視窗將「目的地」選為「另存為 PDF」，即可下載清晰且自動換頁的 PDF 檔案
                        </p>
                    </div>
                </div>
            </ModalShell>

            {printablePortal}
        </>
    );
};

export default PrintModal;
