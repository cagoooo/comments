/**
 * 下載輔助函數
 * 提供 TXT、CSV、XLSX 格式的學生評語匯出功能
 */

/** 和卡片上一樣的座號，個位數補 0；名字本身就是「05號」的不用再加 */
const seatOf = (student) => (/^\d{1,3}號$/.test(student.name) ? '' : String(student.number ?? '').padStart(2, '0'));

const traitsOf = (student) => [...student.selectedTags, student.manualTraits].filter(Boolean).join('、');

/** 雙引號要寫成兩個，內容裡有逗號或引號才不會跑到隔壁欄 */
const csvCell = (value) => `"${String(value ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;

const buildCsv = (students, hasClass) => {
    const rows = students.map((s) => [
        ...(hasClass ? [s.className] : []),
        s.number, s.name, traitsOf(s), s.comment,
    ]);
    const header = [...(hasClass ? ['班級'] : []), '座號', '姓名', '特質', '評語'];
    // 開頭的 BOM 讓 Excel 正確顯示中文
    return '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
};

const buildTxt = (students) => students.map((s) => {
    const title = [s.className, seatOf(s), s.name].filter(Boolean).join(' ');
    return `【${title}】\n特質：${traitsOf(s) || '無'}\n評語：\n${s.comment}\n-------------------\n`;
}).join('');

/** 檔名不能有的符號換成底線 */
const fileNameOf = (listName) => {
    const date = new Date().toLocaleDateString('zh-TW').replace(/\//g, '-');
    return `${listName ? `${listName}_` : ''}學生評語_${date}`.replace(/[\\/:*?"<>|]/g, '_');
};

/**
 * 下載學生評語資料
 * @param {Array} students - 學生資料陣列（帶座號 number；好幾班一起下載時還有 className）
 * @param {'txt'|'csv'|'xlsx'} format - 下載格式
 * @param {string} listName - 班級名稱，會放在檔名前面
 */
export const downloadComments = async (students, format, listName = '') => {
    const fileName = fileNameOf(listName);

    // XLSX 是壓縮格式，不能用純文字改副檔名（Excel 會打不開），交給 SheetJS 產生
    if (format === 'xlsx') {
        const { downloadExcel } = await import('./excelHelper');
        downloadExcel(students, fileName, { includeManualTraits: true });
        return;
    }

    const isCsv = format === 'csv';
    const content = isCsv ? buildCsv(students, students.some((s) => s.className)) : buildTxt(students);
    const blob = new Blob([content], { type: `text/${isCsv ? 'csv' : 'plain'};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
};

export default downloadComments;
