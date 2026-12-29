import { STYLE_DEFINITIONS } from '../data/styleDefinitions';
import { stripStyleHeading } from './styleHeading';
import { reportGeminiUsage, callSharedGemini } from './cloudFunctionsApi';
import { describeGeminiError, reasonFrom403Message } from './geminiErrorHints';

/**
 * 依序嘗試的型號：前一個回 404（型號停用、或新金鑰的專案不能用）就換下一個。
 * gemini-2.5-flash 已於 2026/12/1 停用，新申請的金鑰一律 404，已移除。
 */
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const MODEL_CACHE_KEY = 'gemini_working_model';
const modelUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

/**
 * 用指定金鑰呼叫 Gemini，遇到 404 自動換下一個型號；成功的型號記起來，下次直接用
 * 回傳最後一次的 Response（呼叫端自己判斷 ok）
 */
export const geminiFetch = async (key, body) => {
    const cached = localStorage.getItem(MODEL_CACHE_KEY);
    const order = cached && GEMINI_MODELS.includes(cached)
        ? [cached, ...GEMINI_MODELS.filter((m) => m !== cached)]
        : GEMINI_MODELS;
    let response;
    for (const model of order) {
        response = await fetch(modelUrl(model), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify(body),
        });
        if (response.status !== 404) {
            if (response.ok) localStorage.setItem(MODEL_CACHE_KEY, model);
            return response;
        }
    }
    return response;
};
const SHARED_MODE_KEY = 'gemini_shared_mode';

/**
 * 取得老師自己的 API Key（共享模式下不會有值，共享金鑰只在後端）
 * @returns {string} API Key
 */
export const getApiKey = () => {
    return localStorage.getItem('gemini_api_key') || '';
};

/** 是否由管理員授權、改走後端使用共享金鑰 */
export const isSharedKeyMode = () => localStorage.getItem(SHARED_MODE_KEY) === '1';

export const setSharedKeyMode = (on) => {
    if (on) {
        localStorage.setItem(SHARED_MODE_KEY, '1');
        localStorage.removeItem('gemini_api_key');
    } else {
        localStorage.removeItem(SHARED_MODE_KEY);
    }
};

/**
 * 檢查是否可以產生評語（有自己的金鑰，或被授權使用共享金鑰）
 * @returns {boolean}
 */
export const hasApiKey = () => {
    return isSharedKeyMode() || !!getApiKey();
};

/**
 * 把 Google 回的錯誤整理成一個短代碼，例如 400:API_KEY_INVALID、429:RESOURCE_EXHAUSTED
 * 只取狀態碼與英文原因代號，不含金鑰或錯誤全文
 * 403 常常沒附原因代號，改從訊息判斷成 PROJECT_DENIED／VERIFICATION_REQUIRED／KEY_LEAKED
 */
export const toErrorCode = (status, errorData) => {
    const err = errorData?.error || {};
    const reason = err.details?.find(d => d['@type']?.includes('ErrorInfo'))?.reason
        || (status === 403 && reasonFrom403Message(err.message))
        || err.status || '';
    const clean = String(reason).toUpperCase().replace(/[^A-Z_]/g, '').slice(0, 40);
    return clean ? `${status}:${clean}` : String(status);
};

// 最近一次失敗的錯誤代碼與分類，給使用量回報與批次停損用（每次產生前清掉）
let lastErrorCode = '';
let lastFailureReason = '';

/** 依 HTTP 狀態碼與錯誤代碼，回傳白話訊息並設定準確的失敗分類（不把 404/5xx 誤算成網路斷線） */
const formatGeminiFailure = (status, errorCode) => {
    const code = errorCode || String(status || 'other');
    const hint = describeGeminiError(code);
    if (status === 400 || status === 401 || status === 403) {
        lastFailureReason = 'key';
        return `❌ ${hint.title}：${hint.tip}`;
    }
    if (status === 429) {
        lastFailureReason = 'quota';
        return `❌ ${hint.title}：${hint.tip}`;
    }
    if (status === 404) {
        lastFailureReason = 'other';
        return `❌ ${hint.title}：${hint.tip}`;
    }
    lastFailureReason = 'other';
    return `❌ ${hint.title}（${code}）：${hint.tip}`;
};

/**
 * 送出一段提示詞，回傳 { ok, status, text, retryDelayMs, message, errorCode }
 * - 共享模式：交給後端代為呼叫，瀏覽器拿不到共享金鑰
 * - 自己的金鑰：直接呼叫 Gemini（金鑰放標頭，不放網址）
 * 網路斷線會丟出錯誤，由呼叫端重試。
 */
export const sendPrompt = async (prompt, { maxOutputTokens } = {}) => {
    if (isSharedKeyMode()) return callSharedGemini(prompt, { maxOutputTokens });

    const response = await geminiFetch(getApiKey(), {
        contents: [{ parts: [{ text: prompt }] }],
        ...(maxOutputTokens && { generationConfig: { maxOutputTokens } }),
    });
    if (!response.ok) {
        let retryDelayMs = null;
        const errorData = await response.json().catch(() => ({}));
        if (response.status === 429) {
            const retryDelay = errorData?.error?.details?.find(d => d['@type']?.includes('RetryInfo'))?.retryDelay;
            if (retryDelay) retryDelayMs = (parseInt(retryDelay) || 0) * 1000 || null;
        }
        return { ok: false, status: response.status, retryDelayMs, errorCode: toErrorCode(response.status, errorData) };
    }
    const data = await response.json();
    return { ok: true, status: 200, text: data.candidates?.[0]?.content?.parts?.[0]?.text || '' };
};

/** 共享模式的錯誤：老師不能自己換金鑰，照後端的說明顯示 */
const sharedErrorText = (result) => `❌ ${result.message || '共享金鑰暫時無法使用，請稍後再試。'}`;

const EMPTY_RESULT = '❌ 評語生成失敗，請稍後再試。';

/**
 * 呼叫 Gemini API 產生評語
 * @param {string} name - 學生姓名
 * @param {string} combinedTraits - 合併的特質字串
 * @param {string[]} styles - 選擇的風格 ID 陣列
 * @param {object} extraSettings - 額外設定（語氣、字數）
 * @returns {Promise<string>} - 產生的評語
 */
const requestComment = async (name, combinedTraits, styles = [], extraSettings) => {
    if (!hasApiKey()) {
        return "❌ 尚未設定 API Key，請先點擊頁首的「⚙️」按鈕設定您的 Gemini API Key。";
    }

    let styleInstructions = "";
    if (styles.length > 0) {
        styleInstructions = styles.map(sId => {
            const def = STYLE_DEFINITIONS.find(d => d.id === sId);
            return def ? `風格【${def.name}】：${def.desc}` : "";
        }).join("\n");
    } else {
        styleInstructions = "風格【質性描述】：以具體的行為或表現來描述學生的優缺點。";
    }

    const toneMap = {
        'normal': '標準',
        'casual': '口語化、親切、像在聊天',
        'formal': '非常正式、莊重、適合官方文件'
    };
    const tonePrompt = `語氣要求：${toneMap[extraSettings.tone] || '標準'}`;
    const lengthPrompt = `字數限制：每段評語約 ${extraSettings.wordCount || 80} 字左右。`;

    const prompt = `你是一位「台灣」的資深班導師。請根據以下學生的姓名與特質，針對指定的每一種風格，"分別"撰寫一段學期評語。

⚠️ **極其重要的語言要求（絕對不可違反）**：
- 你的輸出「必須」且「只能」使用「正體中文（繁體中文）」
- 「嚴禁」使用任何簡體字（如：学、进、这、发、时、为、头、对、开、关、与、专、业、应、变、实、认、设、让、话、说、东、车、钟、网、视、没、级、师、习等）
- 請使用台灣慣用的繁體中文用語與詞彙
- 如果你發現輸出中有任何簡體字，請自動轉換為對應的繁體字

學生姓名：${name}
特質與觀察紀錄：${combinedTraits || "表現平穩"}

**額外條件設定：**
1. ${tonePrompt}
2. ${lengthPrompt}

請針對以下 ${styles.length || 1} 種風格逐一撰寫（請勿融合，需分開列出）：
${styleInstructions}

**撰寫重點與限制：**
1. 每種風格請獨立產出一對應的評語。
2. 請融合「特質」與「觀察紀錄」進行描述。
3. **請勿使用 Markdown 格式**（不要使用 **粗體**、*斜體*、# 標題等符號）。
4. **提到特質詞彙時，請勿使用「」或引號包裹**，請直接將特質自然融入語句中。
5. 針對負面特質（若有），請用婉轉、建議或期許的方式表達。
6. **再次強調：所有文字必須是繁體中文（正體中文），絕對禁止出現任何簡體字！**
${styles.length > 1
        ? '7. 輸出格式請清晰分隔，例如：\n【風格名稱】\n評語內容...\n(空行)\n【風格名稱】\n評語內容...'
        : '7. 直接輸出評語內容，不要加上風格名稱、標題或任何說明。'}
`;

    let retries = 0;
    const maxRetries = 3;
    const backoff = [1000, 2000, 4000];

    while (retries <= maxRetries) {
        try {
            const result = await sendPrompt(prompt);

            if (!result.ok) {
                lastErrorCode = result.errorCode || String(result.status || 'other');
                // 配額用完：有建議等待時間就等一下再試
                if (result.status === 429 && result.retryDelayMs && retries < maxRetries) {
                    await new Promise(r => setTimeout(r, Math.min(result.retryDelayMs, 10000)));
                    retries++;
                    continue;
                }
                if (isSharedKeyMode()) {
                    lastFailureReason = result.status === 429 ? 'quota' : [400, 401, 403].includes(result.status) ? 'key' : 'other';
                    return sharedErrorText(result);
                }
                // 5xx 伺服器暫時錯誤才做短重試；400/401/403/404/429 確定失敗直接回白話提示，不傻等重試
                if (result.status >= 500 && retries < maxRetries) {
                    await new Promise(r => setTimeout(r, backoff[retries]));
                    retries++;
                    continue;
                }
                return formatGeminiFailure(result.status, lastErrorCode);
            }

            // AI 回空白也算失敗（要有 ❌，才不會被當成評語蓋掉原本的）
            const text = result.text?.trim();
            if (!text) return EMPTY_RESULT;
            return styles.length > 1 ? text : stripStyleHeading(text, { anyHeading: true });
        } catch (error) {
            lastErrorCode = 'network';
            lastFailureReason = 'network';
            if (retries === maxRetries) {
                console.error("Gemini API Failed:", error);
                return "❌ 生成連線逾時，請檢查網路或稍後再試。";
            }
            await new Promise(r => setTimeout(r, backoff[retries]));
            retries++;
        }
    }
};

/**
 * 調整評語（縮短、增加細節、換種說法）
 * @param {string} originalComment - 原始評語
 * @param {string} adjustType - 調整類型：'shorter' | 'detailed' | 'rephrase'
 * @param {number} tone - 語氣程度：1(正式) - 5(親切)
 * @returns {Promise<string>} - 調整後的評語
 */
const requestAdjust = async (originalComment, adjustType, tone = 3) => {
    if (!hasApiKey()) {
        return "❌ 尚未設定 API Key，請先設定後再試。";
    }

    if (!originalComment || originalComment.includes('❌')) {
        return "❌ 無法調整此評語。";
    }

    // 語氣對照表
    const toneDescriptions = {
        1: '非常正式、莊重、適合官方文件',
        2: '稍微正式、專業但不失親和',
        3: '標準、中性的語氣',
        4: '稍微親切、溫暖、友善',
        5: '非常親切、口語化、像在聊天'
    };

    // 調整類型對照表
    const adjustInstructions = {
        shorter: '請將評語精簡縮短約 30-50%，保留核心內容和重點，去除冗餘描述。',
        detailed: '請將評語增加更多細節和具體描述，擴展約 30-50%，使內容更加豐富完整。',
        rephrase: '請用不同的表達方式重新撰寫這段評語，保持相同的核心意思但使用不同的詞彙和句式。'
    };

    const prompt = `你是一位專業的文字編輯。請根據以下要求調整這段學期評語。

⚠️ **極其重要的語言要求（絕對不可違反）**：
- 你的輸出「必須」且「只能」使用「正體中文（繁體中文）」
- 「嚴禁」使用任何簡體字
- 請使用台灣慣用的繁體中文用語與詞彙

**原始評語：**
${originalComment}

**調整要求：**
${adjustInstructions[adjustType] || adjustInstructions.rephrase}

**語氣要求：**
${toneDescriptions[tone] || toneDescriptions[3]}

**輸出限制：**
1. 直接輸出調整後的評語，不要加任何標題或說明
2. 請勿使用 Markdown 格式
3. 保持評語的專業性和正面積極的態度
4. 所有文字必須是繁體中文
`;

    let retries = 0;
    const maxRetries = 3;
    const backoff = [1000, 2000, 4000];

    while (retries <= maxRetries) {
        try {
            const result = await sendPrompt(prompt);

            if (!result.ok) {
                lastErrorCode = result.errorCode || String(result.status || 'other');
                if (isSharedKeyMode()) {
                    lastFailureReason = result.status === 429 ? 'quota' : [400, 401, 403].includes(result.status) ? 'key' : 'other';
                    return sharedErrorText(result);
                }
                if (result.status >= 500 && retries < maxRetries) {
                    await new Promise(r => setTimeout(r, backoff[retries]));
                    retries++;
                    continue;
                }
                return formatGeminiFailure(result.status, lastErrorCode);
            }

            return stripStyleHeading(result.text?.trim()) || "❌ 調整失敗，請稍後再試。";
        } catch (error) {
            lastErrorCode = 'network';
            lastFailureReason = 'network';
            if (retries === maxRetries) {
                console.error("Gemini API Adjust Failed:", error);
                return "❌ 連線逾時，請檢查網路或稍後再試。";
            }
            await new Promise(r => setTimeout(r, backoff[retries]));
            retries++;
        }
    }
};

// ── 對外函式：呼叫 Gemini 後回報使用量給儀表板 ──────────────────
// 沒設定金鑰、或評語本身不能調整時，根本沒有呼叫 Gemini，不記錄。
// 共享模式由後端代為呼叫，後端自己記帳，這裡不重複回報。
const NOT_CALLED = ['尚未設定 API Key', '無法調整此評語'];
const isFailure = (text) => !text || text.startsWith('❌');

/**
 * 失敗原因分類（給使用量儀表板與每日報告看是哪一種問題）
 * key：金鑰無效／權限被拒　quota：額度用完　network：連線逾時　other：型號/伺服器/其他
 */
export const classifyFailure = (text, code = '') => {
    const c = String(code || '');
    if (c.startsWith('429')) return 'quota';
    if (c.startsWith('400') || c.startsWith('401') || c.startsWith('403')) return 'key';
    if (c === 'network') return 'network';
    if (c.startsWith('404') || c.startsWith('5')) return 'other';

    if (!text) return 'other';
    if (text.includes('免費額度已用完') || text.includes('額度已用完')) return 'quota';
    if (
        text.includes('API Key 無效') ||
        text.includes('金鑰打錯') ||
        text.includes('金鑰無效') ||
        text.includes('還沒開放這把金鑰') ||
        text.includes('要先驗證') ||
        text.includes('判定外流') ||
        text.includes('專案沒有開啟 Gemini') ||
        text.includes('網域限制') ||
        text.includes('不能使用免費額度')
    ) return 'key';
    if (text.includes('逾時') || text.includes('網路連線失敗')) return 'network';
    return 'other';
};

/**
 * 這種失敗再試下一位學生也一樣會失敗（金鑰壞了、額度用完、AI 型號找不到），批次產生應該立刻停下
 */
export const isFatalFailure = (text) => {
    if (!isFailure(text)) return false;
    const reason = lastFailureReason || classifyFailure(text, lastErrorCode);
    if (reason === 'network') return false; // 連線問題可能下一位就好了
    if (isSharedKeyMode()) return true;     // 共享模式的其他錯誤（額度、金鑰、權限）老師無法自行排除
    if (text.includes('AI 型號暫時找不到') || lastErrorCode.startsWith('404')) return true;
    return reason === 'key' || reason === 'quota';
};

const withUsage = (request) => async (...args) => {
    lastErrorCode = '';
    lastFailureReason = '';
    const text = await request(...args);
    if (!isSharedKeyMode() && !NOT_CALLED.some((msg) => text?.includes(msg))) {
        const failed = isFailure(text);
        const reason = failed ? (lastFailureReason || classifyFailure(text, lastErrorCode)) : undefined;
        // 有回應但內容是空的 → empty
        reportGeminiUsage(!failed, reason, failed ? (lastErrorCode || 'empty') : undefined);
    }
    return text;
};

export const callGeminiAPI = withUsage(requestComment);
export const adjustComment = withUsage(requestAdjust);

export default callGeminiAPI;
