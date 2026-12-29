import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** 高度會跟著內容長的輸入框，整則評語不用在框裡捲動就看得完 */
const AutoTextarea = ({ value, className = '', ...rest }) => {
    const ref = useRef(null);

    const fit = useCallback(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    }, []);

    useLayoutEffect(fit, [value, fit]);

    // 轉方向、改視窗寬度、字型晚載入時，折行會變，要重新量
    useEffect(() => {
        const el = ref.current;
        let width = el.clientWidth;
        const observer = new ResizeObserver(() => {
            if (el.clientWidth === width) return;
            width = el.clientWidth;
            fit();
        });
        observer.observe(el);
        document.fonts?.ready.then(fit);
        return () => observer.disconnect();
    }, [fit]);

    return <textarea ref={ref} rows={1} value={value} className={`resize-none overflow-hidden ${className}`} {...rest} />;
};

export default AutoTextarea;
