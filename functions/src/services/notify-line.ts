/**
 * LINE 推播通知服務 (純 Push 模式)
 *
 * 共用阿凱老師的統一 Bot Channel,推訊息到管理員 LINE。
 * 採 Flex Message 卡片格式,四種狀態色 (started / success / failed / warning)。
 *
 * Secrets:
 *   - COMMENTS_LINE_CHANNEL_ACCESS_TOKEN  Bot Channel long-lived token
 *   - COMMENTS_LINE_ADMIN_USER_ID         管理員 LINE userId (U + 32 hex)
 *   - COMMENTS_GOOGLE_CHAT_WEBHOOK        原共用聊天室（新使用者註冊、申請通知）
 *   - SMALL_TOOLS_CHAT_WEBHOOK_URL        小工具專屬聊天室（錯誤告警、老師卡住通知、每日使用日報）
 *
 * 失敗策略: best-effort, 任何錯誤皆吞掉, 不影響使用者主流程。
 *
 * 2026-11-18 起: 多個網站共用同一個 LINE 官方帳號 (免費方案每月 200 則),
 * LINE 只推「失敗」卡片 (API 錯誤) 或明確標 alwaysLine 的卡片;
 * 註冊、申請、每日日報等一般事件只發 Google Chat。
 * 2026-12-25 起: 錯誤告警、老師卡住與每日使用日報改送小工具專屬聊天室，避免被原共用聊天室淹沒。
 */
import * as logger from 'firebase-functions/logger';
import { keyProgressText, KeyStage } from '../utils/keyProgress';

const LINE_PUSH_API = 'https://api.line.me/v2/bot/message/push';
const APP_NAME = '評語產生器';
const APP_URL = 'https://cagoooo.github.io/comments/';

type CardStatus = 'started' | 'success' | 'failed' | 'warning';

// Header 背景必須用 -700/-800 系列深色,白字才有 WCAG AA 對比 (≥4.5:1)。
// -500 系列 (#10B981、#3B82F6 等) 配白字只有 2.5~3.7:1,在 LINE App 內標題看不清。
const CARD_THEMES: Record<CardStatus, { headerBg: string; headerSubColor: string; icon: string }> = {
    started: { headerBg: '#1E40AF', headerSubColor: '#BFDBFE', icon: '🆕' }, // blue-800 vs 白 ≈ 8:1
    success: { headerBg: '#065F46', headerSubColor: '#A7F3D0', icon: '✅' }, // emerald-800 vs 白 ≈ 6.5:1
    failed:  { headerBg: '#991B1B', headerSubColor: '#FECACA', icon: '❌' }, // red-800 vs 白 ≈ 7.5:1
    warning: { headerBg: '#92400E', headerSubColor: '#FDE68A', icon: '⚠️' } // amber-800 vs 白 ≈ 5.4:1
};

export type CardField = { icon?: string; label: string; value: string };

/** Google Chat 目標聊天室：default＝原共用聊天室、smallTools＝小工具專屬聊天室 */
export type ChatChannel = 'default' | 'smallTools';

export type CardSpec = {
    status: CardStatus;
    title: string;
    appName?: string;
    fields: CardField[];
    footerNote?: string;
    /** 非失敗卡也要推 LINE。預設只有 status === 'failed' 會推 LINE。 */
    alwaysLine?: boolean;
    /** Google Chat 推送目標。預設 'default'（註冊／申請）；錯誤、卡住、日報使用 'smallTools'。 */
    chatChannel?: ChatChannel;
    /** 卡片最下方的按鈕，點了直接開網頁（Google Chat 才有；純文字備援會改列網址）。 */
    link?: { text: string; url: string };
};

const OPEN_APP_LINK = { text: '開啟點石成金蜂', url: APP_URL };

/**
 * 取得 LINE 推播所需 secret (best-effort, 缺一律放棄)
 */
function getLineCredentials(): { token: string; adminId: string } | null {
    const token = process.env.COMMENTS_LINE_CHANNEL_ACCESS_TOKEN?.trim();
    const adminId = process.env.COMMENTS_LINE_ADMIN_USER_ID?.trim();
    if (!token || token === 'DISABLED' || !adminId || adminId === 'DISABLED') {
        return null;
    }
    return { token, adminId };
}

/**
 * 推一張 Flex 卡片給管理員;若 Flex 失敗自動 fallback 純文字。
 * 失敗不會 throw,主流程不會被影響。
 */
async function notifyLineCard(card: CardSpec): Promise<void> {
    const creds = getLineCredentials();
    if (!creds) return;

    const flex = buildFlexBubble(card);
    const altText = `${CARD_THEMES[card.status].icon} ${card.title}`;

    try {
        const res = await fetch(LINE_PUSH_API, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Authorization': `Bearer ${creds.token}`
            },
            body: JSON.stringify({
                to: creds.adminId,
                messages: [{ type: 'flex', altText, contents: flex }]
            })
        });

        if (!res.ok) {
            const errBody = await res.text().catch(() => '');
            // 429 = 本月推播額度已用完,改純文字重送也一樣會被拒,直接略過
            if (res.status === 429) {
                logger.warn('[notify-line] LINE 本月推播額度已用完,略過', { body: errBody.substring(0, 120) });
                return;
            }
            logger.warn('[notify-line] Flex 失敗,改試純文字', {
                status: res.status,
                body: errBody.substring(0, 300)
            });

            await fetch(LINE_PUSH_API, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Authorization': `Bearer ${creds.token}`
                },
                body: JSON.stringify({
                    to: creds.adminId,
                    messages: [{ type: 'text', text: cardToPlainText(card) }]
                })
            });
        }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('[notify-line] push 失敗', { msg });
    }
}

/**
 * 取得目標聊天室對應的機密名稱
 */
export function getGoogleChatSecretName(channel: ChatChannel = 'default'): string {
    return channel === 'smallTools'
        ? 'SMALL_TOOLS_CHAT_WEBHOOK_URL'
        : 'COMMENTS_GOOGLE_CHAT_WEBHOOK';
}

/**
 * 取得 Google Chat Webhook URL (best-effort)
 */
export function getGoogleChatWebhook(channel: ChatChannel = 'default'): string | null {
    const secretName = getGoogleChatSecretName(channel);
    const url = process.env[secretName]?.trim();
    if (!url || url === 'DISABLED') {
        return null;
    }
    return url;
}

/**
 * 推送卡片到 Google Chat
 */
async function notifyGoogleChatCard(card: CardSpec): Promise<void> {
    const channel: ChatChannel = card.chatChannel || 'default';
    const secretName = getGoogleChatSecretName(channel);
    const webhookUrl = getGoogleChatWebhook(channel);
    if (!webhookUrl) {
        logger.info(`[notify-google-chat] 未設定 ${secretName}，跳過 Google Chat 通知`, { channel });
        return;
    }

    const theme = CARD_THEMES[card.status];
    const now = new Intl.DateTimeFormat('zh-TW', {
        timeZone: 'Asia/Taipei',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(new Date());

    const widgets: Array<Record<string, unknown>> = card.fields.map((f) => ({
        decoratedText: {
            topLabel: f.label,
            text: (f.icon ? `${f.icon} ` : '') + (f.value || '—'),
            wrapText: true
        }
    }));

    if (card.footerNote) {
        widgets.push({
            decoratedText: {
                topLabel: '時間與備註',
                text: `🕒 ${now} · ${card.footerNote}`,
                wrapText: true
            }
        });
    } else {
        widgets.push({
            decoratedText: {
                topLabel: '時間',
                text: `🕒 ${now}`,
                wrapText: true
            }
        });
    }

    if (card.link) {
        widgets.push({
            buttonList: {
                buttons: [
                    { text: card.link.text, onClick: { openLink: { url: card.link.url } } }
                ]
            }
        });
    }

    const summaryFields = card.fields.slice(0, 2).map((f) => `${f.label}: ${f.value}`).join(' | ');
    const platformName = card.appName || APP_NAME;
    // 手機推播只看得到 text 這行，表情符號後先放【平台名】，同一個 Chat 空間收多個系統時才分得出來
    const textSummary = `${theme.icon} 【${platformName}】${card.title}${summaryFields ? ` (${summaryFields})` : ''}`;

    const payload = {
        text: textSummary,
        cardsV2: [
            {
                cardId: `c-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
                card: {
                    header: {
                        title: `${theme.icon} ${card.title}｜${platformName}`,
                        subtitle: platformName
                    },
                    sections: [
                        {
                            widgets: widgets
                        }
                    ]
                }
            }
        ]
    };

    try {
        const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json; charset=utf-8'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const errBody = await res.text().catch(() => '');
            logger.warn('[notify-google-chat] 卡片發送失敗，改試純文字', {
                channel,
                secretName,
                status: res.status,
                body: errBody.substring(0, 300)
            });

            const fallbackRes = await fetch(webhookUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json; charset=utf-8'
                },
                body: JSON.stringify({
                    text: cardToPlainText(card)
                })
            });
            const fallbackData = await fallbackRes.json().catch(() => null) as { name?: string } | null;
            const fallbackMessage = fallbackData?.name || '';
            logger.info(`[notify-google-chat] 純文字備援推送完成 message=${fallbackMessage}`, {
                channel,
                secretName,
                status: fallbackRes.status,
                chatMessage: fallbackMessage
            });
            return;
        }

        const resData = await res.json().catch(() => null) as { name?: string } | null;
        const chatMessage = resData?.name || '';
        logger.info(`[notify-google-chat] 推送成功 message=${chatMessage}`, {
            channel,
            secretName,
            status: res.status,
            chatMessage
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('[notify-google-chat] 推送失敗', { channel, secretName, msg });
    }
}

/**
 * 推送通知給管理員
 * - Google Chat: 每張卡片都發
 * - LINE: 只有失敗卡片 (或 alwaysLine) 才推,節省共用官方帳號的每月額度
 */
export async function notifyAdminCard(card: CardSpec): Promise<void> {
    const sendLine = card.status === 'failed' || card.alwaysLine === true;
    await Promise.allSettled([
        sendLine ? notifyLineCard(card) : Promise.resolve(),
        notifyGoogleChatCard(card)
    ]);
}


function buildFlexBubble(card: CardSpec) {
    const theme = CARD_THEMES[card.status];
    const now = new Intl.DateTimeFormat('zh-TW', {
        timeZone: 'Asia/Taipei',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(new Date());

    // Header: icon 與標題分兩行,標題用 lg + bold,深背景 + 白字確保高對比
    const headerContents: Array<Record<string, unknown>> = [
        {
            type: 'text',
            text: theme.icon,
            color: '#FFFFFF',
            size: 'xl'
        },
        {
            type: 'text',
            text: card.title,
            color: '#FFFFFF',
            weight: 'bold',
            size: 'lg',
            wrap: true,
            margin: 'sm'
        }
    ];
    if (card.appName) {
        headerContents.push({
            type: 'text',
            text: card.appName,
            color: theme.headerSubColor,
            size: 'sm',
            margin: 'xs'
        });
    }

    // Body label: icon 放外側獨立 box(只 1.5字寬),label/value 用 4:6 flex,
    // 並把 label 字數控制在 4 字內,避免中文被截斷成 "事" / "觸..."
    const bodyContents = card.fields.map((f) => {
        const row: Array<Record<string, unknown>> = [];
        if (f.icon) {
            row.push({
                type: 'text',
                text: f.icon,
                size: 'sm',
                flex: 0,
                color: '#64748B'
            });
        }
        row.push(
            {
                type: 'text',
                text: f.label,
                color: '#64748B',
                size: 'sm',
                flex: f.icon ? 3 : 4,
                weight: 'bold'
            },
            {
                type: 'text',
                text: f.value || '—',
                color: '#0F172A',
                size: 'sm',
                flex: 6,
                wrap: true
            }
        );
        return {
            type: 'box',
            layout: 'horizontal',
            spacing: 'sm',
            contents: row
        };
    });

    return {
        type: 'bubble',
        size: 'mega',
        header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: theme.headerBg,
            paddingAll: '16px',
            spacing: 'none',
            contents: headerContents
        },
        body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'md',
            paddingAll: '16px',
            contents: bodyContents
        },
        footer: {
            type: 'box',
            layout: 'vertical',
            paddingAll: '12px',
            contents: [
                {
                    type: 'text',
                    text: card.footerNote ? `${now} · ${card.footerNote}` : now,
                    color: '#94A3B8',
                    size: 'xs',
                    align: 'end',
                    wrap: true
                }
            ]
        }
    };
}

function cardToPlainText(card: CardSpec): string {
    const theme = CARD_THEMES[card.status];
    return [
        `${theme.icon} ${card.title}`,
        card.appName ? `(${card.appName})` : '',
        '',
        ...card.fields.map((f) => `${f.icon || ''} ${f.label}：${f.value || '—'}`),
        card.footerNote ? `\n${card.footerNote}` : '',
        card.link ? `\n${card.link.text}：${card.link.url}` : ''
    ]
        .filter(Boolean)
        .join('\n')
        .substring(0, 4900);
}

/* ------------------------------------------------------------------ */
/* 業務專用的便捷 helper                                                */
/* ------------------------------------------------------------------ */

/**
 * 新使用者 Google 註冊
 */
export async function notifyUserCreated(params: {
    uid: string;
    email: string;
    displayName: string;
    role: string;
}): Promise<void> {
    await notifyAdminCard({
        status: 'started',
        title: '新使用者註冊',
        appName: APP_NAME,
        fields: [
            { icon: '👤', label: '姓名', value: params.displayName },
            { icon: '📧', label: '信箱', value: params.email },
            { icon: '🏷️', label: '角色', value: roleToZh(params.role) },
            { icon: '🆔', label: 'UID', value: params.uid.substring(0, 12) + '…' }
        ],
        link: OPEN_APP_LINK
    });
}

/**
 * 使用者提交學校班級申請 (自動審核通過)
 */
export async function notifyApplicationSubmitted(params: {
    uid: string;
    email: string;
    displayName: string;
    schoolName: string;
    schoolCity: string;
    requestedClasses: string[];
    autoApproved: boolean;
}): Promise<void> {
    await notifyAdminCard({
        status: 'success',
        title: params.autoApproved ? '使用者資料已自動審核通過' : '使用者提交申請',
        appName: APP_NAME,
        fields: [
            { icon: '👤', label: '姓名', value: params.displayName },
            { icon: '📧', label: '信箱', value: params.email },
            { icon: '🏫', label: '學校', value: `${params.schoolName}${params.schoolCity ? ` (${params.schoolCity})` : ''}` },
            { icon: '👥', label: '班級', value: params.requestedClasses.length > 0 ? params.requestedClasses.join('、') : '—' },
            { icon: '🎯', label: '狀態', value: params.autoApproved ? '已自動核准為教師' : '待管理員審核' }
        ],
        link: OPEN_APP_LINK
    });
}

/**
 * API 使用障礙 / Cloud Function 錯誤告警
 *
 * 含簡易節流: 同一個 errorKey 在 60 秒內只會推一次,避免洗版。
 * (per-instance memory,跨 instance 仍可能重複,但已能擋住常見的瞬時連續錯誤)
 */
const errorThrottle = new Map<string, number>();
const ERROR_THROTTLE_MS = 60 * 1000;

export async function notifyApiError(params: {
    endpoint: string;
    userEmail?: string;
    userUid?: string;
    errorMessage: string;
    errorKey?: string;
    extraFields?: CardField[];
}): Promise<void> {
    const throttleKey = params.errorKey || `${params.endpoint}::${params.errorMessage.substring(0, 50)}`;
    const lastSent = errorThrottle.get(throttleKey);
    const now = Date.now();
    if (lastSent && now - lastSent < ERROR_THROTTLE_MS) {
        return;
    }
    errorThrottle.set(throttleKey, now);

    // 清掉太舊的紀錄 (避免 map 無限長大)
    for (const [k, t] of errorThrottle.entries()) {
        if (now - t > ERROR_THROTTLE_MS * 10) errorThrottle.delete(k);
    }

    const fields: CardField[] = [
        { icon: '🔌', label: '端點', value: params.endpoint },
        { icon: '💬', label: '錯誤', value: params.errorMessage.substring(0, 280) }
    ];
    if (params.userEmail) fields.push({ icon: '📧', label: '用戶', value: params.userEmail });
    if (params.userUid) fields.push({ icon: '🆔', label: 'UID', value: params.userUid.substring(0, 12) + '…' });
    if (params.extraFields) fields.push(...params.extraFields);

    await notifyAdminCard({
        status: 'failed',
        title: 'API 使用障礙',
        appName: APP_NAME,
        fields,
        footerNote: '同類錯誤 60 秒內只推一次',
        chatChannel: 'smallTools'
    });
}

/**
 * 每日使用量彙整報告
 *
 * 把當日 usage 統計用 Flex Message 推給管理員。
 * 由 dailyUsageReport Cloud Scheduler 每日 07:30 (Asia/Taipei) 觸發，報告昨天一整天。
 */
export async function notifyDailyReport(params: {
    dateLabel: string;          // 例：'5/18'
    activeTeacherCount: number;
    totalApiCalls: number;
    successCount: number;
    failedCount: number;
    topUser?: { displayName: string; calls: number } | null;   // calls = 成功產生次數
    totalTeachers: number;
    newTeacherCount?: number;
    failReasons?: Record<string, number>;
    failCodes?: Record<string, number>;
    keyTestFailed?: number;   // 在「API 設定」按測試／儲存時失敗的次數（不算在評語生成裡）
    keyProgress?: Partial<Record<KeyStage, number>>;   // 當天新老師設定金鑰走到哪一步
    stuckTeachers?: Array<{ displayName: string; schoolName?: string; failedCount: number; isNewToday: boolean; keyTestOnly?: boolean; mainReason?: string; mainCode?: string }>;
}): Promise<void> {
    const successRate = params.totalApiCalls > 0
        ? Math.round((params.successCount / params.totalApiCalls) * 100)
        : 0;

    const teacherValue = params.newTeacherCount
        ? `${params.activeTeacherCount} / ${params.totalTeachers} 位（當天新加入 ${params.newTeacherCount} 位）`
        : `${params.activeTeacherCount} / ${params.totalTeachers} 位`;

    const fields: CardField[] = [
        { icon: '👥', label: '活躍教師', value: teacherValue },
        { icon: '✍️', label: '評語生成', value: `${params.totalApiCalls} 次` },
        { icon: '✅', label: '成功率', value: `${successRate}%（${params.successCount} 次）` },
    ];

    if (params.failedCount > 0) {
        const reasons = Object.entries(params.failReasons || {})
            .filter(([, n]) => n > 0)
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => `${failReasonZh(k)} ${n}`)
            .join('、');
        fields.push({ icon: '❌', label: '失敗', value: reasons ? `${params.failedCount} 次（${reasons}）` : `${params.failedCount} 次` });

        const codes = Object.entries(params.failCodes || {})
            .filter(([, n]) => n > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([k, n]) => `${k}${errorCodeHint(k) ? `（${errorCodeHint(k)}）` : ''} ×${n}`)
            .join('、');
        if (codes) fields.push({ icon: '🔎', label: '錯誤代碼', value: codes });
    }

    if (params.keyTestFailed && params.keyTestFailed > 0) {
        fields.push({ icon: '🔑', label: '金鑰設定失敗', value: `${params.keyTestFailed} 次（在 API 設定測試金鑰時）` });
    }

    const progress = keyProgressText(params.keyProgress || {});
    if (progress) fields.push({ icon: '🧭', label: '新老師設定金鑰', value: progress });

    const stuck = params.stuckTeachers || [];
    if (stuck.length > 0) {
        const list = stuck.slice(0, 3).map(t => {
            const tag = [
                t.schoolName || '',
                t.isNewToday ? '新老師' : '',
                t.keyTestOnly ? '卡在設定金鑰' : '',
                t.mainCode && t.mainCode !== 'unknown' ? [errorCodeHint(t.mainCode), t.mainCode].filter(Boolean).join(' ') : (t.mainReason ? failReasonZh(t.mainReason) : ''),
            ].filter(Boolean).join('·');
            return `${t.displayName} ${t.failedCount} 次${tag ? `（${tag}）` : ''}`;
        }).join('、');
        fields.push({ icon: '🆘', label: '整天都沒成功', value: stuck.length > 3 ? `${list} 等 ${stuck.length} 位` : list });
    }

    if (params.topUser && params.topUser.calls > 0) {
        fields.push({
            icon: '🏆',
            label: '最高使用',
            value: `${params.topUser.displayName} · 成功 ${params.topUser.calls} 次`
        });
    }

    // 失敗率 ≥ 20% 升級為 warning 狀態（深橘色 header）讓管理員容易注意到
    const status: CardStatus = ((params.totalApiCalls > 0 && params.failedCount / params.totalApiCalls >= 0.2) || stuck.length > 0)
        ? 'warning'
        : 'success';

    // 失敗全部集中在「整天都沒成功」的老師身上 → 是個人設定問題，不是系統壞掉
    const allFromStuck = params.failedCount > 0 && stuck.reduce((s, t) => s + t.failedCount, 0) === params.failedCount;
    const footerNote = params.totalApiCalls === 0 && stuck.length === 0
        ? '當天無人使用 API'
        : allFromStuck && params.successCount > 0
            ? '失敗都集中在上面的老師，其他人正常，系統沒有壞'
            : undefined;

    await notifyAdminCard({
        status,
        title: `${params.dateLabel} 使用日報（全天）`,
        appName: APP_NAME,
        fields,
        footerNote,
        chatChannel: 'smallTools'
    });
}

/** 常見 Gemini 錯誤代碼的白話說明（管理員看卡片就知道要請老師做什麼） */
export function errorCodeHint(code: string): string {
    if (code.includes('API_KEY_INVALID')) return '金鑰打錯或已刪除';
    if (code.includes('API_KEY_SERVICE_BLOCKED') || code.includes('SERVICE_DISABLED')) return '金鑰的專案沒開 Gemini';
    if (code.includes('API_KEY_HTTP_REFERRER_BLOCKED')) return '金鑰有網域限制';
    if (code.includes('KEY_LEAKED')) return '金鑰被判定外流已停用，要重新建立';
    if (code.includes('VERIFICATION_REQUIRED')) return 'Google 要老師先用手機完成驗證';
    if (code.includes('FAILED_PRECONDITION')) return '所在地區或帳號不能用免費額度';
    if (code.startsWith('429')) return '額度用完';
    if (code.startsWith('403')) return 'Google 還沒放行這個專案，要先驗證或換個人 Gmail';
    if (code.startsWith('400')) return '請求被拒';
    if (code.startsWith('404')) return 'AI 型號停用或新金鑰不能用，請確認網站已換新型號';
    if (code.startsWith('5')) return 'Google 端暫時出錯';
    if (code === 'network') return '連線逾時';
    if (code === 'empty') return 'AI 回了空白內容';
    return '';
}

function failReasonZh(reason: string): string {
    switch (reason) {
        case 'key': return '金鑰無效';
        case 'quota': return '額度用完';
        case 'network': return '連線逾時';
        case 'other': return '其他';
        default: return '未分類';
    }
}

function roleToZh(role: string): string {
    switch (role) {
        case 'admin': return '管理員';
        case 'teacher': return '教師';
        case 'pending_info': return '待填寫資料';
        case 'pending_review': return '待審核';
        case 'pending': return '待審核';
        default: return role || '—';
    }
}
