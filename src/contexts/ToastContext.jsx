import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle, XCircle, AlertCircle, Info, X } from 'lucide-react';

/**
 * Toast Context
 */
const ToastContext = createContext(null);

/**
 * Toast 類型對應樣式
 */
const TOAST_STYLES = {
    success: {
        bg: 'var(--mint)',
        icon: CheckCircle
    },
    error: {
        bg: 'var(--coral)',
        icon: XCircle
    },
    warning: {
        bg: 'var(--honey)',
        icon: AlertCircle
    },
    info: {
        bg: 'var(--sky)',
        icon: Info
    }
};

/**
 * 單一 Toast 元件
 */
const ToastItem = ({ id, message, type, onRemove }) => {
    const style = TOAST_STYLES[type] || TOAST_STYLES.info;
    const Icon = style.icon;

    return (
        <div
            style={{ background: style.bg }}
            className="b-ink sh-card r-btn text-[var(--ink)] px-4 py-3 flex items-center gap-3 min-w-[17.5rem] max-w-[min(25rem,calc(100vw-2rem))] animate-in slide-in-from-right-5 duration-300"
            role={type === 'error' ? 'alert' : 'status'}
        >
            <Icon size={20} className="shrink-0" aria-hidden="true" />
            <span className="flex-1 font-bold text-ui-base">{message}</span>
            <button
                type="button"
                onClick={() => onRemove(id)}
                className="shrink-0 p-1 hover:bg-white/30 rounded transition-colors"
                aria-label="關閉訊息"
            >
                <X size={18} />
            </button>
        </div>
    );
};

/**
 * Toast 容器
 */
const ToastContainer = ({ toasts, onRemove }) => {
    if (toasts.length === 0) return null;

    return (
        <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2">
            {toasts.map((toast) => (
                <ToastItem
                    key={toast.id}
                    {...toast}
                    onRemove={onRemove}
                />
            ))}
        </div>
    );
};

/**
 * Toast Provider
 */
export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);

    const removeToast = useCallback((id) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const showToast = useCallback((message, type = 'info', duration = 3000) => {
        const id = Date.now() + Math.random();

        setToasts(prev => [...prev, { id, message, type }]);

        // 自動移除
        if (duration > 0) {
            setTimeout(() => removeToast(id), duration);
        }

        return id;
    }, [removeToast]);

    // 快捷方法
    const toast = {
        success: (message, duration) => showToast(message, 'success', duration),
        error: (message, duration) => showToast(message, 'error', duration ?? 5000),
        warning: (message, duration) => showToast(message, 'warning', duration),
        info: (message, duration) => showToast(message, 'info', duration),
    };

    return (
        <ToastContext.Provider value={{ showToast, toast, removeToast }}>
            {children}
            <ToastContainer toasts={toasts} onRemove={removeToast} />
        </ToastContext.Provider>
    );
};

/**
 * useToast Hook
 */
export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast 必須在 ToastProvider 內使用');
    }
    return context;
};

export default ToastProvider;
