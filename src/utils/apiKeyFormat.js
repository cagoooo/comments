/**
 * 貼上 Gemini API Key 時的輕量格式預檢
 *
 * Google 自 2026-05-28 起在 AI Studio 新發的金鑰為「AQ.」開頭，
 * 舊金鑰為「AIza」開頭（共 39 字），兩種皆可正常使用。
 *
 * 目標：
 * 1. 連同引號、換行或雜字一起貼進來時，自動抽出完整金鑰
 * 2. 常見誤貼（縮短省略版、網址、信箱、他家金鑰、專案編號、少一段）當場給白話提示
 * 3. 沒看過但長得像金鑰的字串直接放行交給 Google 判斷，未來 Google 再換前綴也不會擋到
 */
export const parseGeminiApiKey = (raw) => {
    const text = String(raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    const bad = (error) => ({ key: '', error });
    if (!text) return bad('請先貼上 API Key');

    // 若內容全是金鑰常見字元與空白（例如被換行切斷），先把空白接回來
    const solid = /^[\w.\-\s]+$/.test(text) ? text.replace(/\s+/g, '') : text;

    // 連同引號或其他文字一起貼進來也能找到完整金鑰
    const hit = solid.match(/AIza[\w-]{35}|AQ\.[\w.-]{30,}/);
    if (hit && !/\.{3}/.test(hit[0])) {
        return { key: hit[0], error: '' };
    }

    if (/…|\.{3}|\*{3}|•{2}/.test(text)) {
        return bad('這是縮短顯示的金鑰，中間被省略了，請按 AI Studio 金鑰旁的「複製圖示」，不要手動拖曳選取');
    }
    if (/^AIza|^AQ\./.test(solid)) {
        return bad(`金鑰看起來少了一段（目前只有 ${solid.length} 個字），請回到 AI Studio 重新按「複製圖示」再貼一次`);
    }
    if (/^https?:|:\/\/|google\.com/i.test(text)) {
        return bad('貼到的是網址，不是金鑰，請回到 AI Studio 按金鑰旁的「複製圖示」');
    }
    if (/@/.test(text)) {
        return bad('貼到的是信箱，不是金鑰，請貼上 AQ. 或 AIza 開頭的金鑰');
    }
    if (/^(sk-|gsk_|xai-)/.test(solid)) {
        return bad('這是其他 AI 服務的金鑰，這裡要貼 Google AI Studio 的 Gemini 金鑰');
    }
    if (/^(gen-lang-client|projects\/|\d+$)/.test(solid)) {
        return bad('這是專案編號，不是金鑰，請按金鑰旁的「複製圖示」');
    }
    if (!/^[\w.-]{20,}$/.test(solid)) {
        return bad('貼到的內容不像金鑰，金鑰是 AQ. 或 AIza 開頭的一長串英數字（兩種都可以用）');
    }

    // 沒看過的格式交給 Google 驗證，不預先擋掉
    return { key: solid, error: '' };
};
