import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** 複製評語按鈕（評語工具列與收合後的卡片共用） */
const CopyButton = ({ text, disabled = false, className = '' }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = async (e) => {
        e.stopPropagation();
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
        } catch (err) {
            console.error('複製失敗，改用舊式複製:', err);
            const textArea = document.createElement('textarea');
            textArea.value = text;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const Icon = copied ? Check : Copy;
    return (
        <button
            type="button"
            onClick={handleCopy}
            disabled={disabled}
            style={{ background: copied ? 'var(--mint)' : 'var(--paper)' }}
            className={`b-ink sh-sm r-btn h-8 inline-flex items-center justify-center gap-1 text-ui-sm font-bold whitespace-nowrap btn-press disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft ${className}`}
            aria-label={copied ? '已複製' : '複製評語'}
        >
            <Icon size={15} strokeWidth={1.8} className="hidden sm:block" />
            {copied ? '已複製' : '複製'}
        </button>
    );
};

export default CopyButton;
