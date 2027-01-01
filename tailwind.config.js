/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            // ── 點石成金蜂 設計系統（A+D Fusion）── 對應 src/styles/tokens.css
            colors: {
                ink: {
                    DEFAULT: 'var(--ink)',
                    soft: 'var(--ink-soft)',
                    mute: 'var(--ink-mute)',
                },
                paper: {
                    DEFAULT: 'var(--paper)',
                    2: 'var(--paper-2)',
                },
                honey: {
                    DEFAULT: 'var(--honey)',
                    soft: 'var(--honey-soft)',
                },
                coral: {
                    DEFAULT: 'var(--coral)',
                    soft: 'var(--coral-soft)',
                },
                mint: {
                    DEFAULT: 'var(--mint)',
                    soft: 'var(--mint-soft)',
                },
                sky: {
                    DEFAULT: 'var(--sky)',
                    soft: 'var(--sky-soft)',
                },
                lav: {
                    DEFAULT: 'var(--lav)',
                    soft: 'var(--lav-soft)',
                },
                peach: {
                    DEFAULT: 'var(--peach)',
                    soft: 'var(--peach-soft)',
                },
            },
            // 鍵盤焦點框：各元件寫的 ring-honey-soft／ring-coral-soft 在米色底上看不到，統一換成深色
            ringColor: {
                'honey-soft': 'var(--focus)',
                'coral-soft': 'var(--focus)',
            },
            ringWidth: { 2: '3px' },
            // 介面文字五級（rem，跟著 index.css 的根字級在大螢幕放大），不要再寫死 px 小字
            fontSize: {
                'ui-xs': '0.875rem',
                'ui-sm': '0.9rem',
                'ui-base': '0.95rem',
                'ui-md': '1rem',
                'ui-lg': '1.0625rem',
            },
            borderRadius: {
                card: 'var(--r-card)', // 16px
                btn: 'var(--r-btn)',   // 10px
            },
            boxShadow: {
                card: 'var(--shadow-card)', // 3px 3px 0 var(--ink)
                btn: 'var(--shadow-btn)',   // 2px 2px 0 var(--ink)
                sm0: 'var(--shadow-sm)',    // 1.5px 1.5px 0 var(--ink)
            },
            fontFamily: {
                sans: ['"Noto Sans TC"', '"Inter"', 'system-ui', 'sans-serif'],
                mono: ['"JetBrains Mono"', 'monospace'],
            },
        },
    },
    plugins: [],
}
