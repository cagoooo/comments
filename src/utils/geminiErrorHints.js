/**
 * Google Gemini 錯誤代碼 → 給老師看的白話說明與下一步
 * 代碼格式：400:API_KEY_INVALID、429:RESOURCE_EXHAUSTED、network …
 * 後端日報用的對照在 functions/src/services/notify-line.ts 的 errorCodeHint，兩邊要一起改
 */
export const describeGeminiError = (code = '') => {
    if (code.includes('API_KEY_INVALID')) {
        return { title: '金鑰打錯了，或這把金鑰已經被刪除', tip: '請到 Google AI Studio 按「複製圖示」整串貼上（新金鑰是 AQ. 開頭、舊的是 AIza 開頭，兩種都可以用）' };
    }
    if (code.includes('API_KEY_SERVICE_BLOCKED') || code.includes('SERVICE_DISABLED')) {
        return { title: '這把金鑰的專案沒有開啟 Gemini', tip: '請到 Google AI Studio 按「Create API key」重新建立一把' };
    }
    if (code.includes('HTTP_REFERRER_BLOCKED')) {
        return { title: '這把金鑰有設定網域限制', tip: '請在 Google Cloud 的金鑰設定拿掉網站限制，或加入本站網址' };
    }
    if (code.includes('FAILED_PRECONDITION')) {
        return { title: '這個帳號或所在地區不能使用免費額度', tip: '請改用個人 Gmail 帳號申請金鑰（學校信箱常被擋）' };
    }
    if (code.startsWith('429')) {
        return { title: '免費額度已用完', tip: '請明天再試，或用其他 Google 帳號申請新金鑰' };
    }
    if (code.startsWith('403')) {
        return { title: '金鑰沒有使用權限', tip: '學校信箱申請的金鑰常被限制，請改用個人 Gmail 到 Google AI Studio 重新建立並按「複製圖示」貼上' };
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
