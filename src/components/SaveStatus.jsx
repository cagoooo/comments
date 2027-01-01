import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CloudOff, Loader2 } from 'lucide-react';

/** 存超過這麼久還沒好，就提醒先不要關網頁 */
const SLOW_AFTER = 8000;
const SAVED_VISIBLE = 2000;

const useOnline = () => {
    const [online, setOnline] = useState(() => navigator.onLine);
    useEffect(() => {
        const update = () => setOnline(navigator.onLine);
        window.addEventListener('online', update);
        window.addEventListener('offline', update);
        return () => {
            window.removeEventListener('online', update);
            window.removeEventListener('offline', update);
        };
    }, []);
    return online;
};

/**
 * 左下角的存檔狀態：儲存中 → 已儲存（兩秒後消失）；離線或沒存成功會一直顯示到處理好
 */
const SaveStatus = ({ saveState, onRetry }) => {
    const { pending, failed, jobFailed } = saveState;
    const online = useOnline();
    const [phase, setPhase] = useState('idle'); // idle | saving | slow | saved
    const wasSaving = useRef(false);

    const isSaving = pending > 0;
    useEffect(() => {
        if (isSaving) {
            wasSaving.current = true;
            setPhase('saving');
            const timer = setTimeout(() => setPhase('slow'), SLOW_AFTER);
            return () => clearTimeout(timer);
        }
        if (!wasSaving.current) return undefined;
        wasSaving.current = false;
        // 新增或刪除失敗時會另外跳訊息，這裡不能說「已儲存」
        if (jobFailed) {
            setPhase('idle');
            return undefined;
        }
        setPhase('saved');
        const timer = setTimeout(() => setPhase('idle'), SAVED_VISIBLE);
        return () => clearTimeout(timer);
    }, [isSaving, jobFailed]);

    const view = (() => {
        if (!online && (isSaving || failed > 0)) {
            return { tone: 'var(--honey-soft)', icon: <CloudOff size={18} />, label: '目前沒有網路，連上後會自動儲存，請先不要關閉網頁' };
        }
        if (failed > 0) {
            return { tone: 'var(--coral-soft)', icon: <AlertTriangle size={18} />, label: `有 ${failed} 位學生的修改沒存到`, canRetry: true };
        }
        if (phase === 'slow') {
            return { tone: 'var(--honey-soft)', icon: <Loader2 size={18} className="animate-spin" />, label: '存得比較久，請先不要關閉網頁' };
        }
        if (phase === 'saving') {
            return { tone: 'var(--card)', icon: <Loader2 size={16} className="animate-spin" />, label: '儲存中…' };
        }
        if (phase === 'saved') return { tone: 'var(--mint-soft)', icon: <Check size={16} strokeWidth={2.4} />, label: '已儲存' };
        return null;
    })();

    return (
        <div
            className="fixed z-[45] left-3 bottom-[calc(60px+env(safe-area-inset-bottom)+var(--dock,0px))] md:left-6 md:bottom-[calc(1.5rem+var(--dock,0px))] max-w-[calc(100vw-1.5rem)]"
            role={view?.canRetry ? 'alert' : 'status'}
        >
            {view && (
                <div
                    className="b-ink sh-sm r-btn px-3 py-2 inline-flex items-center gap-2 text-ui-sm font-bold text-[var(--ink)]"
                    style={{ background: view.tone }}
                >
                    <span className="shrink-0" aria-hidden="true">{view.icon}</span>
                    <span>{view.label}</span>
                    {view.canRetry && (
                        <button
                            type="button"
                            onClick={onRetry}
                            className="shrink-0 b-ink r-btn bg-white h-9 px-3 font-black btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                        >
                            再試一次
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default SaveStatus;
