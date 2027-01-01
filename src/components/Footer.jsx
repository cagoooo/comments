import React from 'react';
import { Heart } from 'lucide-react';
import { DISPLAY_VERSION, BUILD_SHA } from '../utils/appVersion';

// 版本號單一來源：package.json（vite.version.js 在 build 時注入），不要再手寫
const VERSION = DISPLAY_VERSION;

/**
 * 頁尾
 *
 * 含蜜蜂 icon + mono 版本資訊 + 阿凱老師署名（連結至石門國小教師頁）+ 版權年份。
 */
const Footer = () => {
    const year = new Date().getFullYear();

    return (
        <footer
            className="border-t-2 border-[var(--ink)] shrink-0"
            style={{ background: 'var(--paper-2)' }}
        >
            <div className="max-w-[92.5rem] mx-auto px-4 sm:px-6 py-3 sm:py-4">
                <div className="flex flex-col sm:flex-row items-center sm:items-stretch justify-between gap-2 sm:gap-4 text-ui-sm">

                    {/* 左：小蜜蜂 + 產品名 + 版本 */}
                    <div className="flex items-center gap-2 text-[var(--ink-soft)]">
                        <span className="text-ui-md" aria-hidden="true">🐝</span>
                        <span className="font-bold text-[var(--ink)]">點石成金蜂</span>
                        <span className="font-mono text-ui-xs text-[var(--ink-mute)]" title={`版本 ${VERSION}（${BUILD_SHA.slice(0, 7)}）`}>{VERSION}</span>
                    </div>

                    {/* 中：阿凱老師署名（akai-author-footer skill 要求） */}
                    <div className="flex items-center justify-center flex-wrap gap-x-1.5 text-[var(--ink-soft)]">
                        <span>Made with</span>
                        <Heart size={14} strokeWidth={2} style={{ color: 'var(--coral-ink)' }} fill="var(--coral)" aria-label="愛心" />
                        <span>by</span>
                        <a
                            href="https://cagoooo.github.io/Akai/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[var(--ink)] hover:text-[var(--honey-ink)] underline-offset-2 hover:underline"
                            title="阿凱老師教育科技創新專區"
                        >
                            阿凱老師
                        </a>
                        <span className="text-[var(--ink-mute)]">·</span>
                        <span className="text-[var(--ink-mute)]">桃園市石門國小</span>
                    </div>

                    {/* 右：版權年份 */}
                    <div className="font-mono text-ui-xs text-[var(--ink-mute)]">
                        © {year}
                    </div>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
