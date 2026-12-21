/**
 * Gemini 型號備援：前一個回 404（型號停用、或金鑰的專案不能用）就換下一個。
 * gemini-2.5-flash 已於 2026/12/1 停用，新申請的金鑰一律 404，只留在最後當備援。
 * 前端 src/utils/geminiApi.js 的 GEMINI_MODELS 要一起改。
 */
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

let workingModel: string | null = null;

const modelUrl = (model: string) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

/** 用金鑰呼叫 Gemini，遇 404 換下一個型號；回傳最後一次的 Response */
export const geminiFetch = async (key: string, body: unknown, signal?: AbortSignal): Promise<Response> => {
    const order = workingModel
        ? [workingModel, ...GEMINI_MODELS.filter((m) => m !== workingModel)]
        : GEMINI_MODELS;
    let response: Response | undefined;
    for (const model of order) {
        response = await fetch(modelUrl(model), {
            method: 'POST',
            // 金鑰放在標頭，不放網址，避免出現在任何紀錄裡
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify(body),
            signal,
        });
        if (response.status !== 404) {
            if (response.ok) workingModel = model;
            return response;
        }
    }
    return response!;
};
