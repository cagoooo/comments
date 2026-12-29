/**
 * 新老師「設定金鑰」走到哪一步（v2.25.0 起）
 *
 * 網頁回報三個步驟，記在 users/{uid}/usage/{date}.keySteps：
 * - open：打開「API Key 設定」　link：按了「選帳號並打開 AI Studio」　format：貼上的內容不像金鑰
 * 已經有金鑰、或用共享金鑰的老師不會回報。
 */
export const KEY_STEPS = ['open', 'link', 'format'] as const;
export type KeyStep = typeof KEY_STEPS[number];

export const isKeyStep = (v: unknown): v is KeyStep => KEY_STEPS.includes(v as KeyStep);

/** 從這一天起才有完整一天的步驟紀錄，更早的日子不顯示，免得全部被算成「沒打開設定」 */
export const KEY_STEPS_SINCE = '2026-12-30';

export type KeyStage = 'done' | 'failed' | 'format' | 'link' | 'open' | 'none';

const STAGE_ZH: Array<[KeyStage, string]> = [
    ['done', '設定好了'],
    ['failed', '檢查沒過'],
    ['format', '貼到的不是金鑰'],
    ['link', '去申請後沒回來貼'],
    ['open', '打開設定但沒去申請'],
    ['none', '還沒打開設定'],
];

export const keyStageOf = (u: {
    successCount: number;
    keyTestSuccess: number;
    failedCount: number;
    keyTestFailed: number;
    keySteps: Record<string, number>;
}): KeyStage => {
    if (u.successCount > 0 || u.keyTestSuccess > 0) return 'done';
    if (u.failedCount + u.keyTestFailed > 0) return 'failed';
    if (u.keySteps.format) return 'format';
    if (u.keySteps.link) return 'link';
    if (u.keySteps.open) return 'open';
    return 'none';
};

/** { done: 7, none: 3 } → 「設定好了 7 位、還沒打開設定 3 位」；沒有人就回空字串 */
export const keyProgressText = (counts: Partial<Record<KeyStage, number>>): string =>
    STAGE_ZH.filter(([k]) => (counts[k] || 0) > 0).map(([k, zh]) => `${zh} ${counts[k]} 位`).join('、');
