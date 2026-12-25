import React, { useState, useEffect, useRef } from 'react';
import { Key, CheckCircle, AlertCircle, Loader2, ExternalLink, Cloud, Gift, Eye, EyeOff, ClipboardPaste } from 'lucide-react';
import { settingsService } from '../firebase';
import { fetchSharedKeyStatus, reportKeyTest } from '../utils/cloudFunctionsApi';
import { sendPrompt, setSharedKeyMode, toErrorCode, geminiFetch } from '../utils/geminiApi';
import { describeGeminiError } from '../utils/geminiErrorHints';
import { parseGeminiApiKey } from '../utils/apiKeyFormat';
import ModalShell from './ui/ModalShell';
import { Btn } from './atoms';

/**
 * API Key 設定 Modal
 *
 * Props 保留：isOpen / onClose / currentUser
 * Firebase: settingsService.subscribe/save；共享授權問後端（共享金鑰不會下載到瀏覽器）
 * 邏輯保留：共享授權檢查、test API quota 偵測、localStorage 自動同步、清除確認
 */
const ApiKeyModal = ({ isOpen, onClose, currentUser }) => {
    const [apiKey, setApiKey] = useState('');
    const [isTesting, setIsTesting] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [testResult, setTestResult] = useState(null);
    const [testCode, setTestCode] = useState('');
    const [formatError, setFormatError] = useState('');
    const [showKey, setShowKey] = useState(false);
    const [pasteNote, setPasteNote] = useState('');
    const [savedKey, setSavedKey] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [hasSharedAccess, setHasSharedAccess] = useState(false);
    const inputRef = useRef(null);

    useEffect(() => {
        if (!isOpen || !currentUser) return;
        setIsLoading(true);
        setShowKey(false);
        setPasteNote('');
        const unsub = settingsService.subscribe((settings) => {
            const stored = settings?.apiKey || '';
            setSavedKey(stored);
            setApiKey(stored);
            setIsLoading(false);
        });
        return () => unsub();
    }, [isOpen, currentUser]);

    useEffect(() => {
        if (!isOpen || !currentUser) return;
        let cancelled = false;
        fetchSharedKeyStatus()
            .catch((error) => {
                console.error('檢查共享授權失敗:', error);
                return false;
            })
            .then((authorized) => {
                if (cancelled) return;
                setHasSharedAccess(authorized);
                setSharedKeyMode(authorized);
            });
        return () => { cancelled = true; };
    }, [isOpen, currentUser]);

    /**
     * 實際問一次 Gemini 看金鑰能不能用 → { result, code }
     * result: success | quota | network | error；code: 例如 400:API_KEY_INVALID
     */
    const checkKey = async (key) => {
        const testPrompt = '回答「測試成功」這四個字';
        try {
            if (hasSharedAccess) {
                // 共享金鑰：請後端代為測試（後端自己記錄）
                const r = await sendPrompt(testPrompt, { maxOutputTokens: 10 });
                return { result: r.ok ? 'success' : r.status === 429 ? 'quota' : 'error', code: '' };
            }
            // 自己的金鑰：直接測（金鑰放標頭，不放網址）
            const res = await geminiFetch(key, {
                contents: [{ parts: [{ text: testPrompt }] }],
                generationConfig: { maxOutputTokens: 10 },
            });
            if (res.ok) return { result: 'success', code: '' };
            const data = await res.json().catch(() => ({}));
            return { result: res.status === 429 ? 'quota' : 'error', code: toErrorCode(res.status, data) };
        } catch (error) {
            console.error('API 測試失敗:', error);
            return { result: 'network', code: 'network' };
        }
    };

    const storeKey = async (key) => {
        await settingsService.save({ apiKey: key });
        setSavedKey(key);
        localStorage.setItem('gemini_api_key', key);
    };

    /**
     * 測試（必要時一起儲存）：
     * - 成功 → 儲存
     * - 金鑰錯誤／額度用完 → 不儲存，告訴老師原因
     * - 網路失敗 → 無法確認，按「儲存」時仍先存起來（學校網路可能擋 Google）
     * 自己金鑰的測試結果都回報給後端，管理員才知道誰卡在設定金鑰
     */
    const runCheck = async ({ saveOnNetworkError }) => {
        setFormatError('');
        setPasteNote('');
        let key = apiKey.trim();
        if (!hasSharedAccess) {
            const parsed = parseGeminiApiKey(apiKey);
            if (parsed.error) {
                setTestResult('format');
                setTestCode('');
                setFormatError(parsed.error);
                return;
            }
            key = parsed.key;
            if (key !== apiKey) setApiKey(key);
        }
        const { result, code } = await checkKey(key);
        setTestResult(result);
        setTestCode(code);
        if (!hasSharedAccess) {
            reportKeyTest(result === 'success', code || undefined);
            if (result === 'success' || (result === 'network' && saveOnNetworkError)) {
                try {
                    await storeKey(key);
                } catch (error) {
                    console.error('儲存 API Key 失敗:', error);
                    alert('儲存失敗，請稍後再試');
                }
            }
        }
    };

    const handleSave = async () => {
        if (!apiKey.trim() || hasSharedAccess) return;
        setIsSaving(true);
        setTestResult(null);
        await runCheck({ saveOnNetworkError: true });
        setIsSaving(false);
    };

    const handleClear = async () => {
        if (hasSharedAccess) return;
        if (!window.confirm('確定要清除 API Key 嗎？')) return;
        setIsSaving(true);
        try {
            await settingsService.save({ apiKey: '' });
            setApiKey('');
            setSavedKey('');
            setTestResult(null);
            localStorage.removeItem('gemini_api_key');
        } catch (error) {
            console.error('清除 API Key 失敗:', error);
        }
        setIsSaving(false);
    };

    const handleTest = async () => {
        setIsTesting(true);
        setTestResult(null);
        await runCheck({ saveOnNetworkError: false });
        setIsTesting(false);
    };

    const handlePasteKey = async () => {
        setPasteNote('');
        try {
            if (!navigator.clipboard?.readText) {
                throw new Error('clipboard_unavailable');
            }
            const raw = await navigator.clipboard.readText();
            if (!raw || !raw.trim()) {
                setPasteNote('剪貼簿目前沒有文字，請先回 AI Studio 點金鑰旁的「複製圖示」');
                return;
            }
            const parsed = parseGeminiApiKey(raw);
            if (parsed.error) {
                setApiKey(raw.trim().slice(0, 300));
                setTestResult('format');
                setTestCode('');
                setFormatError(parsed.error);
                return;
            }
            setApiKey(parsed.key);
            setTestResult(null);
            setFormatError('');
            setPasteNote('已貼上金鑰，按下方「💾 檢查並儲存」即可啟用');
        } catch {
            setPasteNote('瀏覽器未允許自動讀取剪貼簿，請直接點擊下方輸入框貼上（手機長按、電腦 Ctrl+V）');
            inputRef.current?.focus();
        }
    };

    const maskKey = (key) => {
        if (!key || key.length < 10) return key;
        return key.substring(0, 6) + '••••••••' + key.substring(key.length - 4);
    };

    if (!isOpen) return null;

    return (
        <ModalShell
            open={isOpen}
            onClose={onClose}
            width={560}
            eyebrow="Gemini API"
            tapeColor="honey"
            icon={<Key size={18} strokeWidth={1.8} />}
            title="API Key 設定"
            subtitle={
                <span className="inline-flex items-center gap-1.5">
                    <Cloud size={12} strokeWidth={1.8} />
                    安全儲存於您的個人帳號，不會與他人共用
                </span>
            }
            footer={
                <div className="flex items-center justify-end">
                    <Btn variant="outline" size="sm" onClick={onClose}>
                        關閉
                    </Btn>
                </div>
            }
        >
            <div className="px-5 sm:px-7 py-4 sm:py-5 space-y-4">
                {isLoading ? (
                    <div className="flex items-center justify-center py-8">
                        <Loader2 size={24} className="animate-spin text-[var(--honey)]" strokeWidth={1.8} />
                    </div>
                ) : (
                    <>
                        {/* 狀態 banner */}
                        {hasSharedAccess ? (
                            <div
                                className="b-ink r-card sh-sm p-4 flex items-center gap-3"
                                style={{ background: 'var(--mint-soft)' }}
                            >
                                <div
                                    className="w-10 h-10 b-ink r-btn flex items-center justify-center shrink-0"
                                    style={{ background: 'var(--mint)' }}
                                >
                                    <Gift size={18} strokeWidth={1.8} />
                                </div>
                                <div className="min-w-0">
                                    <p className="font-black text-[14px]">🎉 管理員已授權共享 API Key</p>
                                    <p className="text-[12px] text-[var(--ink-soft)] mt-0.5">
                                        您無需自行申請，系統已自動設定可直接使用
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div
                                className="b-ink r-card sh-sm p-4 space-y-2"
                                style={{ background: savedKey ? 'var(--mint-soft)' : 'var(--coral-soft)' }}
                            >
                                <div className="flex items-center gap-2 text-[13px] font-bold">
                                    {savedKey ? (
                                        <>
                                            <CheckCircle size={16} strokeWidth={1.8} style={{ color: 'var(--mint)' }} />
                                            <span>已設定</span>
                                            <span className="font-mono text-[12px] text-[var(--ink-soft)]">
                                                ({maskKey(savedKey)})
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <AlertCircle size={16} strokeWidth={1.8} style={{ color: 'var(--coral)' }} />
                                            <span>尚未設定 API Key</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* 取得 API Key 說明 */}
                        {!hasSharedAccess && (
                            <div className="space-y-3">
                                {/* Step 1 */}
                                <div className="b-soft r-card p-3.5 bg-white">
                                    <div className="flex items-start gap-3">
                                        <div
                                            className="w-7 h-7 b-ink r-btn flex items-center justify-center shrink-0 font-black text-[13px]"
                                            style={{ background: 'var(--sky-soft)' }}
                                        >
                                            1
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-[13px]">前往 Google AI Studio 建立並複製金鑰</p>
                                            <p className="text-[11.5px] text-[var(--ink-soft)] mt-0.5">
                                                免費額度足夠日常評語使用；按「建立 API 金鑰」後，請點金鑰旁的「複製圖示」（不要手動拖曳選取，避免只複製到省略版）
                                            </p>
                                            <a
                                                href="https://aistudio.google.com/apikey"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 mt-2 text-[12px] font-bold text-[var(--sky)] hover:underline"
                                            >
                                                <ExternalLink size={12} strokeWidth={1.8} />
                                                aistudio.google.com/apikey
                                            </a>
                                        </div>
                                    </div>
                                </div>

                                {/* Step 2 */}
                                <div className="b-soft r-card p-3.5 bg-white">
                                    <div className="flex items-start gap-3">
                                        <div
                                            className="w-7 h-7 b-ink r-btn flex items-center justify-center shrink-0 font-black text-[13px]"
                                            style={{ background: 'var(--coral-soft)' }}
                                        >
                                            2
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-[13px] text-[var(--coral)]">⚠️ 必須使用「個人 Gmail」</p>
                                            <p className="text-[11.5px] text-[var(--ink-soft)] mt-0.5">
                                                學校帳號（@xxx.edu.tw）常會沒有權限（403）或無法建立金鑰，請改用個人 Gmail 申請
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Step 3 — input */}
                                <div className="b-ink r-card sh-sm p-3.5 bg-white">
                                    <div className="flex items-start gap-3">
                                        <div
                                            className="w-7 h-7 b-ink r-btn flex items-center justify-center shrink-0 font-black text-[13px]"
                                            style={{ background: 'var(--honey-soft)' }}
                                        >
                                            3
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                                                <label
                                                    htmlFor="api-key-input"
                                                    className="block font-bold text-[13px]"
                                                >
                                                    🔑 貼上你的 API Key
                                                </label>
                                                <button
                                                    type="button"
                                                    onClick={handlePasteKey}
                                                    disabled={isTesting || isSaving}
                                                    className="inline-flex items-center gap-1 px-2.5 h-7 b-ink r-btn text-[11.5px] font-bold btn-press disabled:opacity-50"
                                                    style={{ background: 'var(--sky-soft)' }}
                                                >
                                                    <ClipboardPaste size={13} strokeWidth={2} />
                                                    一鍵貼上
                                                </button>
                                            </div>
                                            <div className="relative">
                                                <input
                                                    ref={inputRef}
                                                    id="api-key-input"
                                                    type={showKey ? 'text' : 'password'}
                                                    autoComplete="off"
                                                    spellCheck={false}
                                                    value={apiKey}
                                                    onChange={(e) => {
                                                        setApiKey(e.target.value);
                                                        setTestResult(null);
                                                        setFormatError('');
                                                        setPasteNote('');
                                                    }}
                                                    placeholder="貼上 AQ. 或 AIza 開頭的金鑰"
                                                    className="w-full pl-3 pr-11 h-11 b-ink r-btn bg-white font-mono text-[13px] outline-none focus:ring-2 focus:ring-honey-soft placeholder:text-[var(--ink-mute)]"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowKey((v) => !v)}
                                                    aria-label={showKey ? '隱藏 API Key' : '顯示 API Key'}
                                                    title={showKey ? '隱藏金鑰' : '顯示金鑰'}
                                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 r-btn flex items-center justify-center text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--paper-2)] transition-colors"
                                                >
                                                    {showKey ? <EyeOff size={16} strokeWidth={1.8} /> : <Eye size={16} strokeWidth={1.8} />}
                                                </button>
                                            </div>
                                            {pasteNote && (
                                                <p className="mt-1.5 text-[11.5px] font-bold text-[var(--sky)]">
                                                    💡 {pasteNote}
                                                </p>
                                            )}
                                            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ink-soft)]">
                                                Google 新發的金鑰為 <span className="font-mono font-bold text-[var(--ink)]">AQ.</span> 開頭、舊金鑰為 <span className="font-mono font-bold text-[var(--ink)]">AIza</span> 開頭，<strong>兩種都可以用</strong>，點眼睛可檢查有沒有貼錯
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 已鎖定（共享模式下顯示遮蔽輸入框） */}
                        {hasSharedAccess && (
                            <div className="b-soft r-card p-3.5 bg-[var(--paper-2)]/40 opacity-70">
                                <label className="block font-bold text-[13px] mb-1.5 flex items-center gap-2">
                                    🔑 Gemini API Key
                                    <span className="text-[10px] font-mono bg-[var(--ink)] text-[var(--paper)] px-2 py-0.5 rounded-full">已鎖定</span>
                                </label>
                                <input
                                    type="password"
                                    value="••••••••••••••••"
                                    disabled
                                    className="w-full px-3 h-11 b-ink r-btn bg-white font-mono text-[13px] outline-none cursor-not-allowed"
                                />
                            </div>
                        )}

                        {/* 測試結果 */}
                        {testResult && (
                            <div
                                className="b-ink r-btn p-3 flex items-start gap-2 text-[13px] font-bold"
                                style={{
                                    background: testResult === 'success'
                                        ? 'var(--mint-soft)'
                                        : testResult === 'quota' ? 'var(--peach-soft)'
                                        : 'var(--coral-soft)',
                                }}
                                role="status"
                            >
                                {testResult === 'success' ? (
                                    <>
                                        <CheckCircle size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" style={{ color: 'var(--mint)' }} />
                                        <span>連線測試成功！{hasSharedAccess ? '共享 Key 運作正常' : 'Key 已檢查並儲存'} ✨</span>
                                    </>
                                ) : testResult === 'format' ? (
                                    <>
                                        <AlertCircle size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" style={{ color: 'var(--coral)' }} />
                                        <div>
                                            <div>金鑰格式不太對，這把金鑰尚未儲存</div>
                                            <div className="text-[11px] font-normal mt-0.5 text-[var(--ink-soft)]">
                                                {formatError}
                                            </div>
                                        </div>
                                    </>
                                ) : (() => {
                                    const hint = describeGeminiError(testCode || (testResult === 'quota' ? '429' : testResult === 'network' ? 'network' : ''));
                                    const savedAnyway = testResult === 'network' && isSaving === false && savedKey === apiKey.trim() && !hasSharedAccess;
                                    return (
                                        <>
                                            <AlertCircle size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" style={{ color: testResult === 'quota' ? 'var(--peach)' : 'var(--coral)' }} />
                                            <div>
                                                <div>{hint.title}{testResult !== 'network' && !hasSharedAccess ? '，這把金鑰沒有儲存' : ''}</div>
                                                <div className="text-[11px] font-normal mt-0.5 text-[var(--ink-soft)]">
                                                    {hint.tip}
                                                    {savedAnyway ? '（目前無法確認金鑰，已先幫你存起來）' : ''}
                                                </div>
                                                {testCode && testCode !== 'network' && (
                                                    <div className="text-[10px] font-mono font-normal mt-1 text-[var(--ink-soft)]">錯誤代碼：{testCode}</div>
                                                )}
                                            </div>
                                        </>
                                    );
                                })()}
                            </div>
                        )}

                        {/* 動作按鈕 */}
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <Btn
                                color="sky"
                                onClick={handleTest}
                                disabled={(!hasSharedAccess && !apiKey.trim()) || isTesting || isSaving}
                                className="flex-1"
                                icon={isTesting
                                    ? <Loader2 size={15} strokeWidth={1.8} className="animate-spin" />
                                    : null}
                            >
                                {isTesting ? '測試中…' : '🧪 測試連線'}
                            </Btn>

                            {!hasSharedAccess && (
                                <Btn
                                    color="mint"
                                    onClick={handleSave}
                                    disabled={!apiKey.trim() || isSaving}
                                    className="flex-1"
                                    icon={isSaving
                                        ? <Loader2 size={15} strokeWidth={1.8} className="animate-spin" />
                                        : null}
                                >
                                    {isSaving ? '檢查中…' : '💾 檢查並儲存'}
                                </Btn>
                            )}
                        </div>

                        {savedKey && !hasSharedAccess && (
                            <button
                                type="button"
                                onClick={handleClear}
                                disabled={isSaving}
                                className="w-full text-center text-[12px] text-[var(--coral)] hover:underline font-bold disabled:opacity-50"
                            >
                                🗑️ 清除已儲存的 API Key
                            </button>
                        )}
                    </>
                )}
            </div>
        </ModalShell>
    );
};

export default ApiKeyModal;
