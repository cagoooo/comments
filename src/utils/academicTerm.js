/**
 * 依台灣學制換算民國學年度與學期
 * - 上學期：8 月～隔年 1 月（8～12 月用當年民國年；1 月屬於前一民國學年度）
 * - 下學期：2 月～7 月（屬於前一民國學年度）
 *
 * 例：2026/12 → 115 學年度 上學期；2027/1 → 115 學年度 上學期；2027/6 → 115 學年度 下學期
 */
export const getAcademicTerm = (date = new Date()) => {
    const rocYear = date.getFullYear() - 1911;
    const month = date.getMonth() + 1;
    const academicYear = month >= 8 ? rocYear : rocYear - 1;
    const semester = (month >= 8 || month === 1) ? '上學期' : '下學期';
    return `${academicYear} 學年度 ${semester}`;
};
