/**
 * 使用量的日期鍵一律用「台灣時間」的日子（v2.19.0 起）
 *
 * 以前用 new Date().toISOString()（世界標準時間），台灣晚上 9 點到隔天早上 8 點的使用
 * 會落在日報已經發完的那一天，永遠不會出現在任何日報裡。
 */
const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** 台灣時間的 YYYY-MM-DD */
export const taipeiDateKey = (date: Date = new Date()): string => fmt.format(date);

/** 台灣時間的 YYYY-MM */
export const taipeiYearMonth = (date: Date = new Date()): string => taipeiDateKey(date).slice(0, 7);

/** 日期鍵往前／往後推幾天（純日曆計算，不受時區影響） */
export const shiftDateKey = (key: string, days: number): string => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
