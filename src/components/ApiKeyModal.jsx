import React, { useState, useEffect, useRef } from 'react';
import { Key, CheckCircle, AlertCircle, Loader2, ExternalLink, Cloud, Gift, Eye, EyeOff, ClipboardPaste, LifeBuoy } from 'lucide-react';
import { settingsService } from '../firebase';
import { fetchSharedKeyStatus, reportKeyTest, reportKeyStep, requestKeyHelp } from '../utils/cloudFunctionsApi';
import { sendPrompt, setSharedKeyMode, toErrorCode, geminiFetch } from '../utils/geminiApi';
import { describeGeminiError, findVerifyUrl, PICK_ACCOUNT_KEY_URL } from '../utils/geminiErrorHints';
import { parseGeminiApiKey } from '../utils/apiKeyFormat';
import ModalShell from './ui/ModalShell';
import { Btn } from './atoms';

/** 步驟卡：左邊數字、右邊內容 */
const StepCard = ({ number, color, strong, children }) => (
    <li className={`${strong ? 'b-ink sh-sm' : 'b-soft'} r-card p-4 bg-white flex items-start gap-3`}>
        <span
            className="w-8 h-8 b-ink r-btn flex items-center justify-center shrink-0 font-black text-[15px]"
            style={{ background: `var(--${color})` }}
            aria-hidden="true"
        >
            {number}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
    </li>
);

/** 外連按鈕（開新分頁） */
const LinkBtn = ({ href, color = 'sky-soft', onClick, children }) => (
    <a
        href={href}
        onClick={onClick}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 b-ink r-btn text-[14px] font-bold btn-press text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
        style={{ background: `var(--${color})` }}
    >
        <ExternalLink size={15} strokeWidth={2} className="shrink-0" />
        {children}
    </a>
);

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
    const [verifyUrl, setVerifyUrl] = useState('');
    const [sharedMessage, setSharedMessage] = useState('');
    const [helpState, setHelpState] = useState('idle'); // idle | sending | sent | already | failed
    const [formatError, setFormatError] = useState('');
    const [showKey, setShowKey] = useState(false);
    const [pasteNote, setPasteNote] = useState('');
    const [savedKey, setSavedKey] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [hasSharedAccess, setHasSharedAccess] = useState(false);
    const [sharedChecked, setSharedChecked] = useState(false);
    const inputRef = useRef(null);
    const resultRef = useRef(null);
    const editedRef = useRef(false); // 老師已經動過輸入框，就不要被雲端設定的更新蓋掉

    // 本站登入用的是學校帳號 → 開 AI Studio 時瀏覽器很可能自動帶入學校帳號
    const isSchoolLogin = /\.edu(\.\w+)?$/i.test(currentUser?.email || '');

    useEffect(() => {
        if (!isOpen || !currentUser) return;
        setIsLoading(true);
        setShowKey(false);
        setPasteNote('');
        setTestResult(null);
        setFormatError('');
        setHelpState('idle');
        editedRef.current = false;
        const unsub = settingsService.subscribe((settings) => {
            const stored = settings?.apiKey || '';
            setSavedKey(stored);
            if (!editedRef.current) setApiKey(stored);
            setIsLoading(false);
        });
        return () => unsub();
    }, [isOpen, currentUser]);

    useEffect(() => {
        if (!isOpen || !currentUser) return;
        let cancelled = false;
        setSharedChecked(false);
        fetchSharedKeyStatus()
            .catch((error) => {
                console.error('檢查共享授權失敗:', error);
                return false;
            })
            .then((authorized) => {
                if (cancelled) return;
                setHasSharedAccess(authorized);
                setSharedKeyMode(authorized);
                setSharedChecked(true);
            });
        return () => { cancelled = true; };
    }, [isOpen, currentUser]);

    // 記錄走到哪一步：只記「還沒有金鑰、也沒有共享授權」的老師，才看得出新老師停在哪裡
    const needsKey = !isLoading && sharedChecked && !hasSharedAccess && !savedKey;
    const trackStep = (step) => { if (needsKey) reportKeyStep(step); };
    useEffect(() => {
        if (isOpen && needsKey) reportKeyStep('open');
    }, [isOpen, needsKey]);

    // 結果出現時捲到看得見的地方（手機上結果常在畫面外）
    useEffect(() => {
        if (!testResult) return;
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        resultRef.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    }, [testResult]);

    /**
     * 實際問一次 Gemini 看金鑰能不能用 → { result, code, verifyUrl? }
     * result: success | quota | network | error；code: 例如 400:API_KEY_INVALID
     */
    const checkKey = async (key) => {
        const testPrompt = '回答「測試成功」這四個字';
        try {
            if (hasSharedAccess) {
                // 共享金鑰：請後端代為測試（後端自己記錄）
                const r = await sendPrompt(testPrompt, { maxOutputTokens: 10 });
                return { result: r.ok ? 'success' : r.status === 429 ? 'quota' : 'error', code: '', message: r.message };
            }
            // 自己的金鑰：直接測（金鑰放標頭，不放網址）
            const res = await geminiFetch(key, {
                contents: [{ parts: [{ text: testPrompt }] }],
                generationConfig: { maxOutputTokens: 10 },
            });
            if (res.ok) return { result: 'success', code: '' };
            const data = await res.json().catch(() => ({}));
            return { result: res.status === 429 ? 'quota' : 'error', code: toErrorCode(res.status, data), verifyUrl: findVerifyUrl(data) };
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
     * 檢查並儲存：
     * - 成功 → 儲存
     * - 金鑰錯誤／額度用完 → 不儲存，告訴老師原因
     * - 網路失敗 → 無法確認，按「儲存」時仍先存起來（學校網路可能擋 Google）
     * 自己金鑰的測試結果都回報給後端，管理員才知道誰卡在設定金鑰
     */
    const runCheck = async (rawKey) => {
        setFormatError('');
        setPasteNote('');
        setHelpState('idle');
        let key = rawKey.trim();
        if (!hasSharedAccess) {
            const parsed = parseGeminiApiKey(rawKey);
            if (parsed.error) {
                setTestResult('format');
                setTestCode('');
                setFormatError(parsed.error);
                trackStep('format');
                return;
            }
            key = parsed.key;
            if (key !== apiKey) setApiKey(key);
        }
        const { result, code, verifyUrl: url, message } = await checkKey(key);
        if (!hasSharedAccess) {
            reportKeyTest(result === 'success', code || undefined);
            if (result === 'success' || result === 'network') {
                try {
                    await storeKey(key);
                } catch (error) {
                    console.error('儲存 API Key 失敗:', error);
                    setTestResult('unsaved');
                    setTestCode('');
                    return;
                }
            }
        }
        setTestCode(code);
        setVerifyUrl(url || '');
        setSharedMessage(message || '');
        setTestResult(result);
    };

    const handleSave = async (rawKey = apiKey) => {
        if (!rawKey.trim() || hasSharedAccess) return;
        setIsSaving(true);
        setTestResult(null);
        await runCheck(rawKey);
        setIsSaving(false);
    };

    const handleHelp = async () => {
        setHelpState('sending');
        try {
            const { alreadySent } = await requestKeyHelp(testCode);
            setHelpState(alreadySent ? 'already' : 'sent');
        } catch (error) {
            console.error('請管理員協助失敗:', error);
            setHelpState('failed');
        }
    };

    const handleClear = async () => {
        if (hasSharedAccess) return;
        if (!window.confirm('確定要清除 API Key 嗎？')) return;
        setIsSaving(true);
        try {
            await settingsService.save({ apiKey: '' });
            editedRef.current = false;
            setApiKey('');
            setSavedKey('');
            setTestResult(null);
            localStorage.removeItem('gemini_api_key');
        } catch (error) {
            console.error('清除 API Key 失敗:', error);
        }
        setIsSaving(false);
    };

    // 只有共享金鑰用得到（自己的金鑰一律「檢查並儲存」一次做完）
    const handleTest = async () => {
        setIsTesting(true);
        setTestResult(null);
        await runCheck(apiKey);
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
            editedRef.current = true;
            const parsed = parseGeminiApiKey(raw);
            if (parsed.error) {
                setApiKey(raw.trim().slice(0, 300));
                setTestResult('format');
                setTestCode('');
                setFormatError(parsed.error);
                trackStep('format');
                return;
            }
            setApiKey(parsed.key);
            await handleSave(parsed.key); // 貼上就直接檢查，少按一個按鈕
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

    const isSavedKey = Boolean(savedKey) && savedKey === apiKey.trim();
    // 共享金鑰老師自己換不了，照後端的說明顯示
    const hint = !['error', 'quota', 'network'].includes(testResult) ? null
        : hasSharedAccess && testResult !== 'network'
        ? { title: '共享金鑰目前不能用', tip: sharedMessage || '請稍後再試，或聯絡管理員' }
        : describeGeminiError(testCode || (testResult === 'quota' ? '429' : testResult === 'network' ? 'network' : ''), { verifyUrl });
    // 講清楚這把金鑰現在有沒有被存起來
    const saveNote = !hint || hasSharedAccess ? ''
        : testResult === 'network' ? '目前無法確認金鑰，已先幫您存起來'
        : isSavedKey ? '目前存的就是這把金鑰'
        : savedKey ? '這把沒有儲存，原本存好的金鑰不受影響'
        : '這把金鑰沒有儲存';

    return (
        <ModalShell
            open={isOpen}
            onClose={onClose}
            width={720}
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
                    {testResult === 'success' ? (
                        <Btn color="honey" size="lg" onClick={onClose}>
                            完成，開始寫評語
                        </Btn>
                    ) : (
                        <Btn variant="outline" onClick={onClose}>
                            關閉
                        </Btn>
                    )}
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
                                    <p className="font-black text-[16px]">🎉 管理員已授權共享 API Key</p>
                                    <p className="text-[14px] text-[var(--ink-soft)] mt-0.5">
                                        您無需自行申請，系統已自動設定可直接使用
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div
                                className="b-ink r-card sh-sm p-4 space-y-2"
                                style={{ background: savedKey ? 'var(--mint-soft)' : 'var(--coral-soft)' }}
                            >
                                <div className="flex items-center gap-2 text-[15px] font-bold flex-wrap">
                                    {savedKey ? (
                                        <>
                                            <CheckCircle size={16} strokeWidth={1.8} style={{ color: 'var(--mint)' }} />
                                            <span>已設定</span>
                                            <span className="font-mono text-[13px] text-[var(--ink-soft)]">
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
                            <ol className="space-y-3">
                                {/* 先選帳號再開 AI Studio：很多老師的瀏覽器會自動帶入學校帳號 */}
                                <StepCard number={1} color="coral-soft">
                                    <p className="font-black text-[16px]">選「個人 Gmail」，打開 Google AI Studio</p>
                                    <p className="text-[14px] leading-relaxed text-[var(--ink-soft)] mt-1">
                                        學校帳號（@xxx.edu.tw）常被 Google 擋下，請選<strong className="text-[var(--ink)]">個人 Gmail</strong>，免費額度就夠日常使用
                                    </p>
                                    {isSchoolLogin && (
                                        <p className="mt-2 px-3 py-2 r-btn text-[14px] leading-relaxed font-bold" style={{ background: 'var(--honey-soft)' }}>
                                            您現在用學校帳號登入本站，這沒有關係，只有申請金鑰時要換成個人 Gmail
                                        </p>
                                    )}
                                    <div className="mt-3">
                                        <LinkBtn href={PICK_ACCOUNT_KEY_URL} onClick={() => trackStep('link')}>選帳號並打開 AI Studio</LinkBtn>
                                    </div>
                                </StepCard>

                                <StepCard number={2} color="sky-soft">
                                    <p className="font-black text-[16px]">建立金鑰，按「複製圖示」</p>
                                    <p className="text-[14px] leading-relaxed text-[var(--ink-soft)] mt-1">
                                        按「建立 API 金鑰」，再點金鑰旁的複製圖示，不要用滑鼠拖曳選取，會只複製到一段
                                    </p>
                                </StepCard>

                                <StepCard number={3} color="honey-soft" strong>
                                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                                        <label htmlFor="api-key-input" className="block font-black text-[16px]">
                                            回來貼上金鑰
                                        </label>
                                        <button
                                            type="button"
                                            onClick={handlePasteKey}
                                            disabled={isTesting || isSaving}
                                            className="inline-flex items-center gap-1.5 px-3.5 h-10 b-ink r-btn text-[14px] font-bold btn-press disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                                            style={{ background: 'var(--sky-soft)' }}
                                        >
                                            <ClipboardPaste size={15} strokeWidth={2} />
                                            一鍵貼上並檢查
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
                                                editedRef.current = true;
                                                setApiKey(e.target.value);
                                                setTestResult(null);
                                                setFormatError('');
                                                setPasteNote('');
                                            }}
                                            placeholder="貼上 AQ. 或 AIza 開頭的金鑰"
                                            className="w-full pl-3 pr-12 h-12 b-ink r-btn bg-white font-mono text-[16px] outline-none focus:ring-2 focus:ring-honey-soft placeholder:text-[var(--ink-mute)] placeholder:text-[14px]"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowKey((v) => !v)}
                                            aria-label={showKey ? '隱藏 API Key' : '顯示 API Key'}
                                            title={showKey ? '隱藏金鑰' : '顯示金鑰'}
                                            className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 r-btn flex items-center justify-center text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--paper-2)] transition-colors"
                                        >
                                            {showKey ? <EyeOff size={18} strokeWidth={1.8} /> : <Eye size={18} strokeWidth={1.8} />}
                                        </button>
                                    </div>
                                    {pasteNote && (
                                        <p className="mt-2 text-[14px] font-bold text-[var(--ink)]" role="status">
                                            💡 {pasteNote}
                                        </p>
                                    )}
                                    <p className="mt-2 text-[13px] leading-relaxed text-[var(--ink-soft)]">
                                        <span className="font-mono font-bold text-[var(--ink)]">AQ.</span> 或 <span className="font-mono font-bold text-[var(--ink)]">AIza</span> 開頭都可以用
                                    </p>
                                </StepCard>
                            </ol>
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

                        {/* 檢查結果 */}
                        <div ref={resultRef} role="status" aria-live="polite" className="scroll-my-4 empty:hidden">
                            {testResult === 'success' && (
                                <div className="b-ink r-card p-4 flex items-start gap-3" style={{ background: 'var(--mint-soft)' }}>
                                    <CheckCircle size={22} strokeWidth={2} className="shrink-0" />
                                    <p className="text-[16px] font-black">
                                        {hasSharedAccess ? '共享金鑰運作正常 ✨' : '金鑰可以用，已經存好了 ✨'}
                                    </p>
                                </div>
                            )}
                            {testResult === 'format' && (
                                <div className="b-ink r-card p-4 flex items-start gap-3" style={{ background: 'var(--coral-soft)' }}>
                                    <AlertCircle size={22} strokeWidth={2} className="shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-[16px] font-black">金鑰格式不太對，還沒有儲存</p>
                                        <p className="text-[14px] leading-relaxed mt-1">{formatError}</p>
                                    </div>
                                </div>
                            )}
                            {testResult === 'unsaved' && (
                                <div className="b-ink r-card p-4 flex items-start gap-3" style={{ background: 'var(--coral-soft)' }}>
                                    <AlertCircle size={22} strokeWidth={2} className="shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-[16px] font-black">金鑰沒有存成功</p>
                                        <p className="text-[14px] leading-relaxed mt-1">請確認網路後，再按一次「檢查並儲存」</p>
                                    </div>
                                </div>
                            )}
                            {hint && (
                                <div
                                    className="b-ink r-card p-4 flex items-start gap-3"
                                    style={{ background: testResult === 'error' ? 'var(--coral-soft)' : 'var(--peach-soft)' }}
                                >
                                    <AlertCircle size={22} strokeWidth={2} className="shrink-0" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[16px] font-black">{hint.title}</p>
                                        <p className="text-[14px] leading-relaxed mt-1">{hint.tip}</p>
                                        {saveNote && <p className="text-[14px] leading-relaxed mt-1 font-bold">{saveNote}</p>}

                                        {!hasSharedAccess && hint.steps && (
                                            <ol className="mt-3 space-y-2.5">
                                                {hint.steps.map((step, i) => (
                                                    <li key={step.text} className="r-btn bg-white b-soft p-3 flex items-start gap-2.5 text-[14px] leading-relaxed">
                                                        <span className="font-black shrink-0">{i + 1}.</span>
                                                        <div className="min-w-0 flex-1">
                                                            <p>{step.text}</p>
                                                            {step.href && (
                                                                <div className="mt-2">
                                                                    <LinkBtn href={step.href} color={i === 0 ? 'honey-soft' : 'sky-soft'}>{step.linkLabel}</LinkBtn>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </li>
                                                ))}
                                            </ol>
                                        )}

                                        {!hasSharedAccess && testResult !== 'network' && (
                                            <div className="mt-3 pt-3 border-t-2 border-[var(--ink)]/15">
                                                {helpState === 'sent' || helpState === 'already' ? (
                                                    <p className="text-[14px] font-bold">
                                                        {helpState === 'sent' ? '✅ 已經通知管理員了' : '✅ 今天已經通知過管理員了'}
                                                    </p>
                                                ) : (
                                                    <>
                                                        <Btn
                                                            onClick={handleHelp}
                                                            disabled={helpState === 'sending'}
                                                            icon={helpState === 'sending'
                                                                ? <Loader2 size={16} strokeWidth={2} className="animate-spin" />
                                                                : <LifeBuoy size={16} strokeWidth={2} />}
                                                        >
                                                            {helpState === 'sending' ? '通知中…' : '試過還是不行，請管理員協助'}
                                                        </Btn>
                                                        <p className="text-[13px] leading-relaxed mt-1.5">
                                                            {helpState === 'failed'
                                                                ? '通知沒有送出，請確認網路後再按一次'
                                                                : '會把您的姓名、學校、信箱和錯誤代碼傳給管理員，不會傳送金鑰'}
                                                        </p>
                                                    </>
                                                )}
                                            </div>
                                        )}

                                        {testCode && testCode !== 'network' && (
                                            <p className="text-[12px] font-mono mt-2 text-[var(--ink-soft)]">錯誤代碼 {testCode}</p>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* 動作按鈕：檢查成功就會一起儲存，不再分成「測試」和「儲存」兩顆 */}
                        {hasSharedAccess ? (
                            <Btn
                                color="sky"
                                size="lg"
                                onClick={handleTest}
                                disabled={isTesting}
                                className="w-full"
                                icon={isTesting ? <Loader2 size={17} strokeWidth={2} className="animate-spin" /> : null}
                            >
                                {isTesting ? '測試中…' : '🧪 測試連線'}
                            </Btn>
                        ) : testResult !== 'success' && (
                            <Btn
                                color="mint"
                                size="lg"
                                onClick={() => handleSave()}
                                disabled={!apiKey.trim() || isSaving}
                                className="w-full"
                                icon={isSaving ? <Loader2 size={17} strokeWidth={2} className="animate-spin" /> : null}
                            >
                                {isSaving ? '檢查中…' : isSavedKey ? '🔄 重新檢查這把金鑰' : '💾 檢查並儲存'}
                            </Btn>
                        )}

                        {savedKey && !hasSharedAccess && (
                            <button
                                type="button"
                                onClick={handleClear}
                                disabled={isSaving}
                                className="w-full min-h-[40px] text-center text-[14px] text-[var(--ink-soft)] hover:underline font-bold disabled:opacity-50"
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
