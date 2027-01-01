# 點石成金蜂🐝 - AI 評語產生器

> 🎓 專為教師設計的學生評語智慧生成工具，讓撰寫評語變得輕鬆又高效！

[![Version](https://img.shields.io/badge/version-2.21.0-blue.svg)](https://github.com/cagoooo/comments)
[![React](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://reactjs.org/)
[![Firebase](https://img.shields.io/badge/Firebase-12.7-orange.svg)](https://firebase.google.com/)
[![Gemini](https://img.shields.io/badge/Gemini-3.5_Flash_Lite-brightgreen.svg)](https://ai.google.dev/)

![Demo](https://img.shields.io/badge/Demo-Live-success.svg)

🌐 **線上使用：[點石成金蜂🐝 評語優化網頁版](https://cagoooo.github.io/comments/)**

---

## ✨ 功能特色

### 🤖 AI 智慧生成
- **Gemini 3.5 Flash Lite API** - 採用最新 Google Gemini 模型生成高品質評語（自動備援 `gemini-3.1-flash-lite`）
- **多元風格選擇** - 支援「質性描述」、「量化分析」、「鼓勵激勵」等多種評語風格
- **字數與語氣調整** - 可自訂評語長度與正式程度

### 📝 成語庫與標籤
- **豐富成語分類** - 涵蓋資賦、學業、品德、人際、服務等多種類別
- **常用成語排序** - 依使用頻率自動排序，提高效率
- **帳號隔離儲存** - 每位教師獨立保存常用成語記錄

### 💾 資料管理
- **Firebase 雲端同步** - 資料安全儲存，跨裝置存取
- **班級管理系統** - 建立多個班級，分類管理學生資料
- **🆕 班級學校關聯** - 不同學校可建立同名班級，資料獨立
- **範本庫收藏** - 收藏優秀評語，快速套用
- **評語歷史版本** - 追蹤修改記錄，隨時回溯

### 📤 匯入/匯出
- **Excel 匯入** - 快速匯入學生名單與標籤
- **多格式匯出** - 支援 TXT、JSON、Excel、PDF 等格式
- **列印功能** - 美觀排版，直接列印

### 🔐 使用者認證
- **Google 登入** - 安全便捷的 OAuth 認證
- **管理員審核** - 教師帳號需經管理員審核啟用
- **API Key 隔離** - 每位教師獨立管理個人 API Key
- **🆕 共享 API Key** - 管理員可授權教師使用付費 API Key
- **🆕 管理員編輯** - 管理員可編輯所有老師的學生資料

### 📱 跨平台支援
- **PWA 離線支援** - 可安裝至桌面，離線也能使用部分功能
- **RWD 響應式設計** - 完美支援桌機、平板、手機

---

## 🚀 快速開始

### 環境需求
- Node.js 20+（前端開發）；Cloud Functions 執行環境為 Node.js 22（`functions/package.json`，2026-09-29 由 Node 20 升級）
- npm 或 yarn

### 安裝與執行

```bash
# Clone 專案
git clone https://github.com/cagoooo/comments.git
cd comments

# 安裝相依套件
npm install

# 啟動開發伺服器
npm run dev
```

### 建置生產版本

```bash
# 標準建置
npm run build

# GitHub Pages 建置
npm run build:gh-pages
```

---

## 🔧 技術架構

| 類別 | 技術 |
|------|------|
| **前端框架** | React 18 + Vite 6 |
| **樣式** | Tailwind CSS 3 |
| **後端服務** | Firebase (Auth, Firestore) |
| **AI 模型** | Google Gemini 2.5 Flash |
| **部署** | Firebase Hosting / GitHub Pages |
| **圖示** | Lucide React |

---

## 📁 專案結構

```
h:\comments\
├── src/
│   ├── components/         # React 元件 (26+)
│   ├── firebase/           # Firebase 服務模組
│   ├── hooks/              # Custom Hooks
│   ├── utils/              # 工具函數
│   ├── data/               # 靜態資料 (成語、風格定義)
│   └── contexts/           # React Context
├── public/                 # 靜態資源
├── firestore.rules         # Firestore 安全規則
├── firebase.json           # Firebase 配置
└── package.json            # 專案設定
```

---

## 🏆 版本歷史

| 版本 | 日期 | 主要更新 |
|------|------|----------|
| v2.29.0 | 2027-01-02 | 🏫 學生可以真正分班：勾選後「換班級」，名單、產生、下載、列印和刪除都只算目前那一班；☑️ 勾選後畫面下方出現動作列；🎚️ 語氣、字數、風格會記住上次的選擇；📄 下載檔加上班級和座號，搜尋中會先問要下載哪些；⌨️ 鍵盤操作與文字對比改善 |
| v2.28.2 | 2027-01-02 | 📐 各種螢幕寬度檢查：手機輸入框不再被壓扁、學生名字完整顯示、平板按鈕更好按、iPad 橫放時座號數量看得到 |
| v2.28.1 | 2027-01-02 | 📱 手機下方切換列改成貼齊底部的細長一列，不再擋住大塊畫面 |
| v2.28.0 | 2026-12-29 | ☑️ 全選和刪除只動畫面上看得到的學生，刪除前列出名字；💾 打字停下來才存一次，左下角顯示儲存中／已儲存／沒存到並可再試一次，註冊失敗會說明原因；📋 貼名單自動分開座號和姓名、提醒重複，Excel 匯入前先預覽名單；📝 套用範本要先選學生並自動換名字，套用或還原前先把舊評語存進歷史 |
| v2.19.0 | 2026-12-20 | 🕘 使用紀錄改用台灣時間換日，日報改為每天早上 07:30 報告昨天一整天（以前晚上 9 點到隔天早上 8 點的使用不會出現在日報）；🔑 API 設定按儲存會先檢查金鑰，失敗不儲存並說明原因與錯誤代碼，測試結果也會記錄；🆘 老師同一天卡住 5 次（金鑰無效／額度用完／金鑰測試失敗）立即通知管理員；📊 使用儀表板顯示失敗原因與「需要關心的老師」 |
| v2.18.2 | 2026-12-20 | 🔎 使用量多記 Google 回的原始錯誤代碼（例如 400:API_KEY_INVALID、429:RESOURCE_EXHAUSTED），自己的金鑰與共享金鑰都有；每日報告顯示前三名錯誤代碼與白話說明，卡住的老師旁邊標出主要錯誤代碼 |
| v2.18.1 | 2026-12-20 | 🩺 批次產生遇到金鑰無效或額度用完會立刻停下，不再整班白跑，失敗時保留原本評語；使用量會記錄失敗原因，每日報告顯示失敗原因、今日新老師與「整天都沒成功」的老師，最高使用改以成功次數排名 |
| v2.18.0 | 2026-12-16 | 🔐 被授權的老師改由後端代為呼叫 Gemini，共享金鑰不再下載到老師的瀏覽器；資料庫規則改為只有管理員能讀共享設定；共享模式每日上限 100 次 |
| v2.17.2 | 2026-12-16 | 🔐 後端產生評語入口改為只限管理員與被授權教師；使用量儀表板開始記錄網頁產生的次數；管理面板授權名單顯示學校 |
| v2.17.1 | 2026-12-16 | 🔧 修正 Excel 匯入沒有作用、下載列的 XLSX 檔打不開、座號顯示成一長串數字、1024 寬頁首按鈕斷行 |
| v2.17.0 | 2026-12-16 | 🧭 新增引導教學：首次登入自動導覽、快速上手步驟列、右上角「教學」可隨時重看；修正手機底部列多出的「0」 |
| v2.16.0 | 2026-11-26 | 🔔 新版本通知加上版本比對（不再重複跳出）並顯示版本號、舊分頁自動載入最新版、登入頁桌機版面放大 |
| v2.15.0 | 2026-01-27 | ⚡ 鍵盤快捷鍵、評語範本分類、循環依賴修復 |
| v2.9.0 | 2026-01-27 | 🚀 註冊流程優化 (移除 API Key 必填)、自動審核與班級建立、API Key 來源限制修正 |
| v2.8.1 | 2026-01-15 | 📝 登入頁面優化、申請表單驗證、自動新增班級流程優化 |
| v2.8.0 | 2026-01-15 | 🏫 班級學校關聯、管理員編輯功能、學校資訊顯示優化 |
| v2.7.0 | 2026-01-12 | 🏫 班級管理優化、查看經營者學生資料 |
| v2.6.2 | 2026-01-12 | 🇹🇼 繁體中文強制輸出、禁用簡體字 |
| v2.6.1 | 2026-01-12 | 🔔 管理員通知徽章、WebView 登入優化 |
| v2.6.0 | 2026-01-12 | 🆕 管理員 API Key 共享功能 |
| v2.5.2 | 2026-01-12 | API Key 配額檢測優化 |
| v2.5.1 | 2026-01-12 | API Key 驗證優化、版本號更新 |
| v2.5.0 | 2026-01-12 | 升級至 Gemini 2.5 Flash API |
| v2.4.1 | 2026-01-11 | API Key 測試驗證優化 |
| v2.4.0 | 2026-01-11 | 成語帳號隔離、API 配額處理 |
| v2.3.0 | 2026-01-11 | WebView 偵測、RWD 修復 |
| v2.0.0 | 2026-01-11 | Google 登入、管理員審核、班級管理 |
| v1.0.0 | 2026-01-10 | 初版：AI 評語生成、Firebase 持久化 |

---

## 📖 使用說明

1. **登入系統** - 使用 Google 帳號登入（需管理員審核）
2. **設定 API Key** - 前往設定，輸入您的 Gemini API Key
3. **輸入學生名單** - 手動輸入或 Excel 匯入
4. **選擇成語標籤** - 為學生選擇適合的特質描述
5. **生成評語** - 點擊生成按鈕，AI 自動撰寫評語
6. **編輯與匯出** - 微調評語後匯出使用

---

## 🤝 貢獻

歡迎提交 Issue 或 Pull Request！

---

## 📄 授權

本專案採用 MIT License 授權 - 詳見 [LICENSE](LICENSE) 檔案

---

<p align="center">
  Made with ❤️ for Teachers<br>
  <strong>點石成金蜂🐝</strong> - 讓評語寫作變簡單
</p>

---

<!-- BEGIN:PROJECT_GUIDE -->
## 專案導覽

點石成金蜂

- 專案定位：實用工具／自動化原型
- Repository：`cagoooo/comments`
- 可見性：公開
- 主要技術：JavaScript、React、Vite、Firebase、Tailwind CSS
- 線上入口：<https://cagoooo.github.io/comments/>

### 可以怎麼應用

- 解決特定工作流程中的重複操作或資訊整理需求
- 作為相近工具的功能原型與程式碼參考
- 串接新的資料來源、服務或介面後延伸到其他情境

這些是依目前專案定位整理的延伸方向，不代表所有情境都已內建完成；實作前請先確認現有功能與資料格式。

### 技術與專案結構

- `README.md`
- `docs`
- `firebase.json`
- `functions`
- `index.html`
- `package.json`
- `public`
- `src`
- `vite.config.gh-pages.js`
- `vite.config.js`

檔案結構會隨版本演進；若本節與程式碼不一致，以目前預設分支的原始碼為準。

### 本機執行

```bash
npm install
# dev
npm run dev
# build
npm run build
```
請以 `package.json` 的 `scripts` 為準；若專案需要雲端服務，請先建立自己的環境變數與測試專案。

### 給 AI Agent 的接手指南

1. 先閱讀本 README、`AGENTS.md`（若有）、套件腳本與部署設定。
2. 先從入口檔、設定檔與資料流確認真實行為，不要只依 repo 名稱推測。
3. 修改前檢查環境變數、外部服務、檔案格式與失敗處理。
4. 完成後執行既有檢查，並以最小可重現案例驗證主要流程。
5. 不要捏造尚未存在的功能；README 與實作有落差時，應同時更新文件。
6. 提交前只納入本次任務檔案，並記錄實際執行過的驗證。

### 安全與資料注意事項

- 不要提交 `.env`、服務帳號、API 金鑰、token、學生個資或正式環境匯出資料。
- 使用 Firebase、Supabase、Google API 或其他雲端服務時，請建立自己的測試專案並套用最小權限。
- 若要公開衍生作品，請先確認程式碼、圖片、音訊、字型與教材內容的授權。

### 貢獻與客製化

歡迎依教學現場、活動或工作流程需求進行 fork／客製化。建議在變更說明中交代使用情境、主要修改、測試方式，以及是否影響資料格式或部署設定。
<!-- END:PROJECT_GUIDE -->

<!-- akai-edu-tools:backlink -->

---

## 🔗 阿凱老師教育工具集

這個專案是[阿凱老師教育工具集](https://cagoooo.github.io/Akai/)的 **#23 點石成金蜂🐝 評語優化網頁版**，由桃園市龍潭區石門國民小學阿凱老師開發。

- 工具介紹頁：[https://cagoooo.github.io/Akai/tool/23/](https://cagoooo.github.io/Akai/tool/23/)
- 線上使用：[https://cagoooo.github.io/comments/](https://cagoooo.github.io/comments/)
- 教學情境文章：[https://cagoooo.github.io/Akai/blog/comments-23-web-version/](https://cagoooo.github.io/Akai/blog/comments-23-web-version/)
- 全部工具（上百個教育工具與原始碼）：[https://cagoooo.github.io/Akai/](https://cagoooo.github.io/Akai/)

想改造成自己的版本？到上面的教學情境文章，按左下角「複製 AI 開發提示詞」，貼給 ChatGPT、Claude、Gemini 等 AI 助手，就能參考這份原始碼開始規劃。
