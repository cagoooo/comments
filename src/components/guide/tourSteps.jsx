import React from 'react';

/**
 * 導覽內容（老師看的文字集中在這裡，要改說明只改這個檔）
 * body(where)：where 是目標元素的 data-guide-where，手機與電腦的按鈕位置不同
 */
export const buildTourSteps = ({ hasApiKey }) => [
    {
        id: 'welcome',
        title: '歡迎使用點石成金蜂 🐝',
        body: () => (
            <>
                <p>幫全班寫評語，只要照這個順序做：</p>
                <p className="mt-2 font-black">金鑰 → 名單 → 標籤 → 產生 → 匯出</p>
                <p className="mt-2">花一分鐘看一下每個按鈕在哪裡吧。</p>
            </>
        ),
    },
    {
        id: 'api-key',
        target: 'api-key',
        title: hasApiKey ? '① AI 金鑰：已經設定好了 ✓' : '① 先設定 AI 金鑰（只要一次）',
        body: (where) => (hasApiKey ? (
            <p>這一步您可以略過。之後要更換金鑰，從{where || '「API 設定」'}進去。</p>
        ) : (
            <p>
                從{where || '「API 設定」'}進去，照視窗裡的三個步驟做：
                選<b>個人 Gmail</b>申請金鑰、複製、貼上就會自動檢查。免費，設定一次以後不用再設。
            </p>
        )),
    },
    {
        id: 'names',
        target: 'name-input',
        title: '② 輸入學生名單',
        body: () => (
            <>
                <p>一行一位學生，前面可以加座號，再按「<b>加入名單</b>」。框裡淺灰色的名字只是示範，不會加進名單。</p>
                <p className="mt-2">不想打字？按「Excel 匯入」，或用「批次產生」做出 01 號、02 號…</p>
            </>
        ),
    },
    {
        id: 'tags',
        target: 'tag-button',
        fallback: 'student-list',
        title: '③ 幫學生挑特質標籤',
        body: () => (
            <p>
                每位學生卡片上都有「<b>開啟成語庫</b>」按鈕，點幾個符合的成語；也可以在下方欄位自己打字補充。
                標籤越具體，評語越像您寫的。
            </p>
        ),
    },
    {
        id: 'generate',
        target: 'generate-panel',
        title: '④ 讓 AI 寫評語',
        body: () => (
            <p>
                先選語氣和字數，再按「<b>全部生成！</b>」。只想做幾位就勾選後按「生成已選」。
                已經寫好的評語不會直接被蓋掉，會先問您。
                產生後可以直接修改文字，或按「重生」換一則。
            </p>
        ),
    },
    {
        id: 'export',
        target: 'export',
        title: '⑤ 把評語帶走',
        body: () => (
            <p>
                按 TXT、CSV 或 XLSX 下載；要列印或做學期報告，用頁面上方的列印與更多功能。
                <b>AI 寫的內容請老師看過再使用。</b>
            </p>
        ),
    },
    {
        id: 'help',
        target: 'help',
        title: '忘記怎麼用？按這裡',
        body: () => <p>右上角的「<b>教學</b>」隨時可以重看這份導覽，也會叫出快速上手步驟列。</p>,
    },
];
