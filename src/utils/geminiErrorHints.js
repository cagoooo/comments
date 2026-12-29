/**
 * Google Gemini 錯誤代碼 → 給老師看的白話說明與下一步
 * 代碼格式：400:API_KEY_INVALID、403:PROJECT_DENIED、429:RESOURCE_EXHAUSTED、network …
 * 後端日報用的對照在 functions/src/services/notify-line.ts 的 errorCodeHint，兩邊要一起改
 *
 * 403 的依據（2026-12-29 查證）：https://aistudio.google.com/docs/troubleshooting
 * Google 是「以專案為單位」決定放不放行，在同一個專案重新建立金鑰不會解決，
 * 所以 403 不可以只叫老師「重新建立金鑰」，要引導做驗證或換帳號。
 */

export const AI_STUDIO_KEY_URL = 'https://aistudio.google.com/apikey';
export const AI_STUDIO_PROJECTS_URL = 'https://aistudio.google.com/projects';
/** 先跳出 Google 選帳號畫面，再帶到金鑰頁：避免瀏覽器自動帶入學校帳號 */
export const PICK_ACCOUNT_KEY_URL = `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent(AI_STUDIO_KEY_URL)}`;

const RECHECK_STEP = { text: '回到這裡貼上金鑰，再檢查一次' };
const OTHER_ACCOUNT_STEP = {
    text: '沒看到驗證按鈕，或驗證後還是不行，可以改用另一個個人 Gmail 申請新金鑰試試（不要用學校帳號）',
    href: PICK_ACCOUNT_KEY_URL,
    linkLabel: '換一個帳號申請',
};

/** 403 專案沒被放行：先驗證，再換帳號 */
const verifySteps = (verifyUrl) => [
    {
        text: verifyUrl
            ? 'Google 給了這把金鑰專用的驗證頁，用申請金鑰的同一個帳號打開，再用手機掃 QR Code 完成驗證'
            : '用申請金鑰的同一個帳號打開 AI Studio 專案頁，看看有沒有「驗證」（Verify）按鈕，有的話按下去，用手機掃 QR Code 完成驗證',
        href: verifyUrl || AI_STUDIO_PROJECTS_URL,
        linkLabel: verifyUrl ? '前往驗證' : '打開專案頁',
    },
    OTHER_ACCOUNT_STEP,
    RECHECK_STEP,
];

/**
 * 403 沒有附英文原因代號時，從 Google 的錯誤訊息判斷是哪一種
 * 只回傳固定代號，不保留訊息全文（訊息裡可能有專案編號）
 */
export const reasonFrom403Message = (message = '') => {
    const m = String(message);
    if (/reported as leaked/i.test(m)) return 'KEY_LEAKED';
    if (/verif/i.test(m)) return 'VERIFICATION_REQUIRED';
    if (/denied access/i.test(m)) return 'PROJECT_DENIED';
    return '';
};

/** 從錯誤內容找出 Google 給的驗證網址（只接受 AI Studio 的驗證頁），找不到回空字串 */
export const findVerifyUrl = (errorData) => {
    const hit = JSON.stringify(errorData?.error || {}).match(/https:\/\/aistudio\.google\.com\/verify[\w\-/?=&]*/);
    return hit ? hit[0] : '';
};

/**
 * @param {string} code 錯誤代碼
 * @param {{ verifyUrl?: string }} [context]
 * @returns {{ title: string, tip: string, steps?: Array<{ text: string, href?: string, linkLabel?: string }> }}
 */
export const describeGeminiError = (code = '', { verifyUrl = '' } = {}) => {
    if (code.includes('API_KEY_INVALID')) {
        return { title: '金鑰打錯了，或這把金鑰已經被刪除', tip: '請到 Google AI Studio 按「複製圖示」整串貼上（新金鑰是 AQ. 開頭、舊的是 AIza 開頭，兩種都可以用）' };
    }
    if (code.includes('API_KEY_SERVICE_BLOCKED') || code.includes('SERVICE_DISABLED')) {
        return { title: '這把金鑰的專案沒有開啟 Gemini', tip: '請到 Google AI Studio 按「Create API key」重新建立一把' };
    }
    if (code.includes('HTTP_REFERRER_BLOCKED')) {
        return { title: '這把金鑰有設定網域限制', tip: '請在 Google Cloud 的金鑰設定拿掉網站限制，或加入本站網址' };
    }
    if (code.includes('KEY_LEAKED')) {
        return {
            title: '這把金鑰被 Google 判定外流，已經停用',
            tip: '請重新建立一把新金鑰，不要貼在群組、文件或公開網頁',
            steps: [
                { text: '到 AI Studio 刪掉舊金鑰，重新建立一把', href: AI_STUDIO_KEY_URL, linkLabel: '打開金鑰頁' },
                RECHECK_STEP,
            ],
        };
    }
    if (code.includes('VERIFICATION_REQUIRED')) {
        return {
            title: 'Google 要先驗證，才能使用免費額度',
            tip: '金鑰沒有貼錯，請到 AI Studio 用手機完成驗證，不用重新建立金鑰',
            steps: verifySteps(verifyUrl),
        };
    }
    if (code.includes('FAILED_PRECONDITION')) {
        return { title: '這個帳號或所在地區不能使用免費額度', tip: '請改用個人 Gmail 帳號申請金鑰（學校信箱常被擋）' };
    }
    if (code.startsWith('429')) {
        return { title: '免費額度已用完', tip: '請明天再試，或用其他 Google 帳號申請新金鑰' };
    }
    if (code.startsWith('403')) {
        return {
            title: 'Google 還沒開放這把金鑰使用 AI',
            tip: '這跟貼錯金鑰不一樣，在同一個專案重新建立金鑰通常沒有用，請先完成 Google 的驗證，或換一個個人 Gmail 申請',
            steps: verifySteps(verifyUrl),
        };
    }
    if (code.startsWith('400') || code.startsWith('401')) {
        return { title: '金鑰無效', tip: '請到 Google AI Studio 重新複製金鑰再貼上' };
    }
    if (code.startsWith('404')) {
        return { title: 'AI 型號暫時找不到（不是金鑰的問題）', tip: '請重新整理網頁取得最新版再試；仍失敗請通知管理員' };
    }
    if (code.startsWith('5')) {
        return { title: 'Google 那邊暫時出錯', tip: '金鑰本身可能沒問題，請過幾分鐘再試一次' };
    }
    if (code === 'network') {
        return { title: '網路連線失敗', tip: '請檢查網路，學校網路若擋住 Google 服務可改用手機熱點試試' };
    }
    return { title: '連線失敗', tip: '請確認金鑰是否正確' };
};
