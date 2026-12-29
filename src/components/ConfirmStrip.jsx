import React from 'react';
import { Btn } from './atoms';

/** 視窗裡的「確定要刪除嗎」確認列，直接出現在原本的按鈕位置 */
const ConfirmStrip = ({ message, confirmLabel = '刪除', onConfirm, onCancel, className = '' }) => (
    <div
        className={`flex flex-wrap items-center justify-end gap-2 ${className}`}
        style={{ background: 'var(--coral-soft)' }}
        role="alert"
    >
        <span className="flex-1 min-w-[10rem] text-ui-sm font-bold text-[var(--ink)]">{message}</span>
        <Btn size="sm" onClick={onCancel}>先不要</Btn>
        <Btn size="sm" color="coral" onClick={onConfirm}>{confirmLabel}</Btn>
    </div>
);

export default ConfirmStrip;
