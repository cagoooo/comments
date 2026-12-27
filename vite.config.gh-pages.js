import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { versionDefine, versionJsonPlugin } from './vite.version.js'

// GitHub Pages 專用配置
export default defineConfig({
    base: '/comments/',
    define: versionDefine,
    plugins: [
        react(),
        versionJsonPlugin(),
        VitePWA({
            // prompt 模式：新版 SW 進 waiting 後不自動接管，改由 PWAUpdatePrompt 元件
            // 跳通知讓使用者自己點「更新」，不打斷正在打字的老師。
            registerType: 'prompt',
            includeAssets: ['bee.svg', 'favicon.ico', 'favicon-32.png', 'apple-touch-icon.png', 'bee-192.png', 'bee-512.png', 'bee-maskable-512.png'],
            manifest: {
                name: '點石成金蜂',
                short_name: '金蜂評語',
                description: 'AI 學生評語產生器 - 點石成金蜂🐝',
                theme_color: '#F4B826',
                background_color: '#FBF5E6',
                display: 'standalone',
                orientation: 'portrait',
                start_url: '/comments/',
                scope: '/comments/',
                icons: [
                    {
                        src: 'bee-192.png',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'any'
                    },
                    {
                        src: 'bee-512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'any'
                    },
                    {
                        src: 'bee-maskable-512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable'
                    }
                ]
            },
            workbox: {
                navigateFallbackDenylist: [/\/examples(?:\/|$)/],
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
                runtimeCaching: [
                    {
                        urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-cache',
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    },
                    {
                        urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'gstatic-fonts-cache',
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    }
                ]
            }
        })
    ],
    server: {
        port: 5173,
        open: true
    }
})
