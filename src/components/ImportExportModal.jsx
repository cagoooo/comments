import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
    Upload, Download, FileSpreadsheet, AlertCircle, Check, Loader2, FileDown,
} from 'lucide-react';
import { parseExcelFile, downloadExcel, downloadTemplate } from '../utils/excelHelper';
import { useToast } from '../contexts/ToastContext';
import ModalShell from './ui/ModalShell';
import { buildImportedStudents, findDuplicates } from '../utils/studentData';
import ConfirmStrip from './ConfirmStrip';
import { Btn } from './atoms';

/**
 * 匯入/匯出 Modal — 2 tab：匯出選項 / 匯入欄位對應
 *
 * Props 保留：isOpen / onClose / students / onImport / currentClassName
 * - initialFile：從「學生名單」區選好的檔案，打開後直接到匯入預覽
 */
const ImportExportModal = ({
    isOpen,
    onClose,
    students,
    onImport,
    initialFile = null,
    currentClassName = '學生資料',
}) => {
    const { toast } = useToast();
    const fileInputRef = useRef(null);

    const [activeTab, setActiveTab] = useState('export');
    const [isProcessing, setIsProcessing] = useState(false);

    const [exportOptions, setExportOptions] = useState({
        includeNumber: true,
        includeName: true,
        includeTraits: true,
        includeManualTraits: true,
        includeComment: true,
    });

    const [importData, setImportData] = useState(null);
    const [columnMapping, setColumnMapping] = useState({});
    const [importMode, setImportMode] = useState('append');
    const [isDragOver, setIsDragOver] = useState(false);
    const [skipDuplicates, setSkipDuplicates] = useState(true);
    const [isConfirmingReplace, setIsConfirmingReplace] = useState(false);
    const [isMappingOpen, setIsMappingOpen] = useState(false);

    const handleFileSelect = async (file) => {
        if (!file) return;
        const validTypes = [
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'text/csv',
        ];
        if (!validTypes.includes(file.type) && !file.name.match(/\.(xlsx|xls|csv)$/i)) {
            toast.error('請選擇 Excel 或 CSV 檔案');
            return;
        }
        setIsProcessing(true);
        try {
            const { headers, rows, sheetName, mapping } = await parseExcelFile(file);
            setImportData({ headers, rows, sheetName, fileName: file.name });
            setColumnMapping(mapping);
            setImportMode('append');
            setSkipDuplicates(true);
            setIsConfirmingReplace(false);
            setIsMappingOpen(mapping.name < 0);
        } catch (error) {
            toast.error(error.message);
            setImportData(null);
        }
        setIsProcessing(false);
    };

    const handleDragOver = useCallback((e) => { e.preventDefault(); setIsDragOver(true); }, []);
    const handleDragLeave = useCallback((e) => { e.preventDefault(); setIsDragOver(false); }, []);
    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) handleFileSelect(file);
    }, []);

    useEffect(() => {
        if (!isOpen || !initialFile) return;
        setActiveTab('import');
        setImportData(null);
        handleFileSelect(initialFile);
        // 只在換檔案時讀一次
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, initialFile]);

    // 依目前選的欄位，實際會匯入的學生
    const preview = useMemo(
        () => (importData && columnMapping.name >= 0 ? buildImportedStudents(importData.rows, columnMapping) : []),
        [importData, columnMapping]
    );
    const duplicates = useMemo(
        () => (importMode === 'append' ? findDuplicates(preview, students) : preview.map(() => false)),
        [preview, students, importMode]
    );
    const duplicateCount = duplicates.filter(Boolean).length;
    const toImport = skipDuplicates ? preview.filter((_, i) => !duplicates[i]) : preview;
    // 姓名欄選錯時，常會看到一整排數字
    const looksWrong = preview.length > 0 && preview.filter(s => /^\d+$/.test(s.name)).length > preview.length / 2;

    const handleImport = async () => {
        if (!importData || columnMapping.name < 0) {
            toast.error('請至少指定姓名欄位');
            return;
        }
        if (!onImport) {
            toast.warning('正在檢視其他老師的資料，不能匯入');
            return;
        }
        if (toImport.length === 0) {
            toast.error(preview.length === 0 ? '沒有有效的學生資料' : '這些學生都已經在名單裡了');
            return;
        }
        // 「取代」會刪掉現有名單（含評語），按下去前再問一次
        if (importMode === 'replace' && students.length > 0 && !isConfirmingReplace) {
            setIsConfirmingReplace(true);
            return;
        }
        setIsConfirmingReplace(false);
        setIsProcessing(true);
        try {
            // 真的寫進去了才說成功
            await onImport(toImport, importMode);
            toast.success(`已匯入 ${toImport.length} 位學生`);
            setImportData(null);
            setColumnMapping({});
            onClose();
        } catch (error) {
            console.error('匯入學生失敗:', error);
            toast.error('匯入沒有完成，請看一下名單後再試一次');
        }
        setIsProcessing(false);
    };

    const handleExport = () => {
        if (students.length === 0) {
            toast.warning('沒有學生資料可匯出');
            return;
        }
        const filename = `${currentClassName}_${new Date().toLocaleDateString('zh-TW').replace(/\//g, '-')}`;
        downloadExcel(students, filename, exportOptions);
        toast.success(`已匯出 ${students.length} 位學生資料`);
    };

    const handleDownloadTemplate = () => {
        downloadTemplate();
        toast.info('範本下載完成');
    };

    const isPreviewing = activeTab === 'import' && Boolean(importData);

    if (!isOpen) return null;

    return (
        <ModalShell
            open={isOpen}
            onClose={onClose}
            width={680}
            eyebrow="Excel Import / Export"
            tapeColor="sky"
            icon={<FileSpreadsheet size={18} strokeWidth={1.8} />}
            title="Excel 匯入 / 匯出"
            subtitle={
                <>📚 <span className="font-bold text-[var(--ink)]">{currentClassName}</span> · {students.length} 位</>
            }
            footer={isPreviewing && isConfirmingReplace ? (
                <ConfirmStrip
                    className="b-ink r-btn p-3"
                    message={`目前的 ${students.length} 位學生和他們的標籤、評語都會刪除，換成這 ${toImport.length} 位，無法復原`}
                    confirmLabel="確定取代"
                    onCancel={() => setIsConfirmingReplace(false)}
                    onConfirm={handleImport}
                />
            ) : isPreviewing ? (
                <div className="flex gap-2.5">
                    <Btn variant="outline" onClick={() => { setImportData(null); setColumnMapping({}); }} className="flex-1">
                        重新選擇
                    </Btn>
                    <Btn
                        color="mint"
                        onClick={handleImport}
                        disabled={toImport.length === 0 || isProcessing}
                        className="flex-1"
                        icon={<Upload size={18} strokeWidth={1.8} />}
                    >
                        {isProcessing ? '匯入中…' : `匯入 ${toImport.length} 位`}
                    </Btn>
                </div>
            ) : (
                <div className="flex items-center justify-end">
                    <Btn variant="outline" size="sm" onClick={onClose}>
                        關閉
                    </Btn>
                </div>
            )}
        >
            <div className="px-5 sm:px-7 pt-4">
                {/* Tab segmented control */}
                <div className="b-ink r-btn p-1 bg-white sh-sm min-h-11 inline-flex w-full sm:w-auto mb-4">
                    <button
                        type="button"
                        onClick={() => setActiveTab('export')}
                        style={{
                            background: activeTab === 'export' ? 'var(--mint)' : 'transparent',
                            color: 'var(--ink)',
                        }}
                        className="flex-1 sm:flex-none px-4 h-9 rounded-md font-bold text-ui-base inline-flex items-center justify-center gap-1.5"
                        aria-pressed={activeTab === 'export'}
                    >
                        <Download size={17} strokeWidth={1.8} /> 匯出
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('import')}
                        style={{
                            background: activeTab === 'import' ? 'var(--coral)' : 'transparent',
                            color: 'var(--ink)',
                        }}
                        className="flex-1 sm:flex-none px-4 h-9 rounded-md font-bold text-ui-base inline-flex items-center justify-center gap-1.5"
                        aria-pressed={activeTab === 'import'}
                    >
                        <Upload size={17} strokeWidth={1.8} /> 匯入
                    </button>
                </div>
            </div>

            <div className="px-5 sm:px-7 pb-5">
                {activeTab === 'export' ? (
                    <div className="space-y-4">
                        {/* 欄位選擇 */}
                        <div className="b-ink sh-sm r-card bg-white p-4">
                            <h4 className="font-black text-ui-base mb-3 uppercase tracking-wider text-[var(--ink-soft)]">
                                匯出欄位
                            </h4>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {[
                                    { key: 'includeNumber', label: '座號' },
                                    { key: 'includeName', label: '姓名' },
                                    { key: 'includeTraits', label: '特質標籤' },
                                    { key: 'includeManualTraits', label: '自訂特質' },
                                    { key: 'includeComment', label: '評語' },
                                ].map(({ key, label }) => (
                                    <label
                                        key={key}
                                        className="flex items-center gap-2 cursor-pointer p-2 b-soft r-btn hover:bg-[var(--paper-2)]"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={exportOptions[key]}
                                            onChange={(e) => setExportOptions(p => ({ ...p, [key]: e.target.checked }))}
                                        />
                                        <span className="font-bold text-ui-sm">{label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        {/* 資訊 banner */}
                        <div
                            className="b-dash r-btn p-3 text-ui-sm text-[var(--ink)]"
                            style={{ background: 'var(--mint-soft)' }}
                        >
                            📊 將匯出 <strong>{students.length}</strong> 位學生 · 班級：<strong>{currentClassName}</strong>
                        </div>

                        <Btn
                            color="mint"
                            size="lg"
                            onClick={handleExport}
                            disabled={students.length === 0}
                            className="w-full"
                            icon={<Download size={17} strokeWidth={1.8} />}
                        >
                            匯出 Excel
                        </Btn>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {!importData ? (
                            <>
                                <div
                                    onDragOver={handleDragOver}
                                    onDragLeave={handleDragLeave}
                                    onDrop={handleDrop}
                                    onClick={() => fileInputRef.current?.click()}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
                                    className={[
                                        'b-dash r-card p-8 text-center cursor-pointer transition-all',
                                        isDragOver ? 'ring-2 ring-offset-2 ring-[var(--coral)]' : '',
                                    ].join(' ')}
                                    style={{ background: isDragOver ? 'var(--coral-soft)' : 'var(--paper-2)' }}
                                >
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept=".xlsx,.xls,.csv"
                                        onChange={(e) => {
                                            const file = e.target.files[0];
                                            e.target.value = '';
                                            handleFileSelect(file);
                                        }}
                                        className="hidden"
                                    />

                                    {isProcessing ? (
                                        <Loader2 size={40} strokeWidth={1.5} className="mx-auto text-[var(--coral-ink)] animate-spin mb-3" />
                                    ) : (
                                        <Upload size={40} strokeWidth={1.5} className="mx-auto text-[var(--ink-soft)] mb-3" />
                                    )}

                                    <p className="font-bold text-ui-md text-[var(--ink)] mb-1">
                                        {isDragOver ? '放開以上傳檔案' : '點擊或拖拽上傳 Excel 檔案'}
                                    </p>
                                    <p className="text-ui-sm text-[var(--ink-soft)]">
                                        支援 .xlsx / .xls / .csv 格式
                                    </p>
                                </div>

                                <Btn
                                    color="sky"
                                    size="md"
                                    onClick={handleDownloadTemplate}
                                    className="w-full"
                                    icon={<FileDown size={18} strokeWidth={1.8} />}
                                >
                                    下載匯入範本
                                </Btn>
                            </>
                        ) : (
                            <>
                                <div
                                    className="b-dash r-btn p-3 text-ui-sm"
                                    style={{ background: 'var(--sky-soft)' }}
                                >
                                    <p className="font-bold text-[var(--ink)]">📄 {importData.fileName}</p>
                                    <p className="text-[var(--ink-soft)] mt-0.5">請先看下面的名單對不對，再按匯入</p>
                                </div>

                                {/* 預覽：實際會加入的樣子 */}
                                {preview.length > 0 && (
                                    <div className="b-ink sh-sm r-card bg-white overflow-hidden">
                                        <div className="px-4 py-2.5 font-black text-ui-base border-b-2 border-[var(--ink)]/10">
                                            匯入預覽 <span className="text-ui-sm font-bold text-[var(--ink-soft)]">共 {preview.length} 位</span>
                                        </div>
                                        <ul className="max-h-[15rem] overflow-y-auto divide-y divide-[var(--line-soft)]" tabIndex={0} aria-label="匯入預覽名單">
                                            {preview.map((student, i) => (
                                                <li
                                                    key={i}
                                                    className={`px-4 py-1.5 flex items-baseline gap-3 text-ui-base ${duplicates[i] && skipDuplicates ? 'opacity-60' : ''}`}
                                                >
                                                    <span className="w-14 shrink-0 font-mono text-ui-sm text-[var(--ink-soft)] truncate">
                                                        {student.number || '—'}
                                                    </span>
                                                    <span className="font-bold shrink-0 max-w-[10rem] truncate">{student.name}</span>
                                                    <span className="flex-1 min-w-0 truncate text-ui-sm text-[var(--ink-soft)]">
                                                        {[...student.selectedTags, student.manualTraits, student.comment].filter(Boolean).join('、')}
                                                    </span>
                                                    {duplicates[i] && (
                                                        <span className="shrink-0 text-ui-xs font-bold px-2 rounded-full" style={{ background: 'var(--honey-soft)' }}>
                                                            已在名單
                                                        </span>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                        {duplicateCount > 0 && (
                                            <label className="flex items-center gap-2.5 px-4 py-2.5 border-t-2 border-[var(--ink)]/10 text-ui-sm font-bold cursor-pointer" style={{ background: 'var(--honey-soft)' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={skipDuplicates}
                                                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                                                />
                                                跳過已經在名單裡的 {duplicateCount} 位
                                            </label>
                                        )}
                                    </div>
                                )}

                                {looksWrong && (
                                    <div
                                        className="b-ink r-btn p-3 flex items-center gap-2 text-ui-sm font-bold text-[var(--ink)]"
                                        style={{ background: 'var(--coral-soft)' }}
                                        role="alert"
                                    >
                                        <AlertCircle size={18} strokeWidth={1.8} className="shrink-0" />
                                        姓名看起來都是數字，請在下面的「姓名」換一欄試試
                                    </div>
                                )}

                                {/* 欄位對應 */}
                                <details
                                    className="b-ink sh-sm r-card bg-white p-4"
                                    open={isMappingOpen}
                                    onToggle={(e) => setIsMappingOpen(e.currentTarget.open)}
                                >
                                    <summary className="font-black text-ui-base cursor-pointer">
                                        名單不對？調整欄位
                                    </summary>
                                    <p className="text-ui-sm text-[var(--ink-soft)] mt-1 mb-3">選 Excel 的哪一欄要當成姓名、座號</p>
                                    <div className="space-y-2.5">
                                        {[
                                            { key: 'number', label: '座號', required: false },
                                            { key: 'name', label: '姓名', required: true },
                                            { key: 'traits', label: '特質標籤', required: false },
                                            { key: 'manualTraits', label: '自訂特質', required: false },
                                            { key: 'comment', label: '評語', required: false },
                                        ].map(({ key, label, required }) => (
                                            <div key={key} className="flex items-center gap-3">
                                                <span className="w-16 font-bold text-ui-sm text-[var(--ink)]">
                                                    {label}
                                                    {required && <span style={{ color: 'var(--coral-ink)' }}>*</span>}
                                                </span>
                                                <select
                                                    value={columnMapping[key] ?? -1}
                                                    onChange={(e) => {
                                                        setColumnMapping(p => ({ ...p, [key]: parseInt(e.target.value) }));
                                                        setIsConfirmingReplace(false);
                                                    }}
                                                    className="flex-1 px-3 h-9 b-ink r-btn font-medium text-ui-sm bg-white outline-none focus:ring-2 focus:ring-honey-soft"
                                                    aria-label={`${label} 對應欄位`}
                                                >
                                                    <option value={-1}>-- 不匯入 --</option>
                                                    {importData.headers.map((header, idx) => (
                                                        <option key={idx} value={idx}>
                                                            {header || `欄位 ${idx + 1}`}
                                                        </option>
                                                    ))}
                                                </select>
                                                {columnMapping[key] >= 0 && (
                                                    <Check size={18} strokeWidth={2} style={{ color: 'var(--mint-ink)' }} className="shrink-0" />
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </details>

                                {/* 匯入模式 */}
                                <div className="b-ink sh-sm r-card bg-white p-4">
                                    <h4 className="font-black text-ui-base mb-3 uppercase tracking-wider text-[var(--ink-soft)]">
                                        匯入模式
                                    </h4>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { val: 'append', label: '新增', desc: '保留現有學生', color: 'mint' },
                                            { val: 'replace', label: '取代', desc: '清除現有學生', color: 'coral' },
                                        ].map(opt => (
                                            <button
                                                key={opt.val}
                                                type="button"
                                                onClick={() => { setImportMode(opt.val); setIsConfirmingReplace(false); }}
                                                style={{
                                                    background: importMode === opt.val ? `var(--${opt.color}-soft)` : 'var(--card)',
                                                }}
                                                className="b-ink r-btn p-3 text-left btn-press"
                                                aria-pressed={importMode === opt.val}
                                            >
                                                <p className="font-black text-ui-base">{opt.label}</p>
                                                <p className="text-ui-xs text-[var(--ink-soft)] mt-0.5">{opt.desc}</p>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {columnMapping.name < 0 && (
                                    <div
                                        className="b-ink r-btn p-3 flex items-center gap-2 text-ui-sm font-bold"
                                        style={{ background: 'var(--coral-soft)', color: 'var(--ink)' }}
                                        role="alert"
                                    >
                                        <AlertCircle size={18} strokeWidth={1.8} />
                                        看不出哪一欄是姓名，請在上面的「姓名」選一欄
                                    </div>
                                )}

                            </>
                        )}
                    </div>
                )}
            </div>
        </ModalShell>
    );
};

export default ImportExportModal;
