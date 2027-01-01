/**
 * Excel 匯入/匯出工具
 * 使用 SheetJS (xlsx) 處理 Excel 檔案
 */
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { readTable } from './studentData';

/**
 * 解析 Excel 檔案
 * @param {File} file - Excel 檔案
 * @returns {Promise<{ headers: string[], rows: Array<Array>, mapping: Object, sheetName: string }>}
 */
export const parseExcelFile = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });

                // 每個工作表都看一下：有「姓名」標題的優先（前面可能是封面或說明），再來比誰的資料多
                const sheets = workbook.SheetNames.map((sheetName) => ({
                    sheetName,
                    ...readTable(XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 })),
                })).filter((sheet) => sheet.rows.length > 0);

                if (sheets.length === 0) {
                    reject(new Error('檔案裡沒有資料，請確認名單在這個檔案裡'));
                    return;
                }
                const rank = (sheet) => (sheet.hasHeader ? 1e6 : 0) + (sheet.mapping.name >= 0 ? 1e5 : 0) + sheet.rows.length;
                resolve(sheets.reduce((best, sheet) => (rank(sheet) > rank(best) ? sheet : best)));
            } catch (error) {
                reject(new Error('無法解析檔案，請確認是有效的 Excel 檔案'));
            }
        };

        reader.onerror = () => {
            reject(new Error('讀取檔案失敗'));
        };

        reader.readAsArrayBuffer(file);
    });
};

/**
 * 將學生資料轉換為 Excel 格式
 * @param {Array} students - 學生資料陣列
 * @param {Object} options - 選項
 * @returns {ArrayBuffer} Excel 檔案 buffer
 */
export const studentsToExcel = (students, options = {}) => {
    const {
        includeNumber = true,
        includeName = true,
        includeTraits = true,
        includeComment = true,
        includeManualTraits = false
    } = options;

    // 建立資料陣列
    const data = [];

    // 標題列
    const headers = [];
    // 好幾班一起匯出時，最前面加一欄班級
    const hasClass = students.some((student) => student.className);
    if (hasClass) headers.push('班級');
    if (includeNumber) headers.push('座號');
    if (includeName) headers.push('姓名');
    if (includeTraits) headers.push('特質標籤');
    if (includeManualTraits) headers.push('自訂特質');
    if (includeComment) headers.push('評語');
    data.push(headers);

    // 資料列
    students.forEach((student, index) => {
        const row = [];
        if (hasClass) row.push(student.className || '');
        if (includeNumber) row.push(student.number || index + 1);
        if (includeName) row.push(student.name || '');
        if (includeTraits) row.push((student.selectedTags || []).join('、'));
        if (includeManualTraits) row.push(student.manualTraits || '');
        if (includeComment) row.push(student.comment || '');
        data.push(row);
    });

    // 建立工作表
    const worksheet = XLSX.utils.aoa_to_sheet(data);

    // 設定欄寬
    worksheet['!cols'] = [
        ...(hasClass ? [{ wch: 12 }] : []), // 班級
        { wch: 6 },   // 座號
        { wch: 10 },  // 姓名
        { wch: 30 },  // 特質
        { wch: 20 },  // 自訂特質
        { wch: 60 }   // 評語
    ];

    // 建立活頁簿
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '學生評語');

    // 產生 buffer
    return XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
};

/**
 * 下載 Excel 檔案
 * @param {Array} students - 學生資料
 * @param {string} filename - 檔案名稱
 * @param {Object} options - 選項
 */
export const downloadExcel = (students, filename = '學生評語', options = {}) => {
    const buffer = studentsToExcel(students, options);
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    saveAs(blob, `${filename}.xlsx`);
};

/**
 * 產生匯入範本
 */
export const downloadTemplate = () => {
    const data = [
        ['座號', '姓名', '特質標籤', '自訂特質'],
        [1, '王小明', '認真、負責', '愛護小動物'],
        [2, '李小華', '活潑、熱心', ''],
        [3, '張大偉', '乖巧、勤勞', '音樂天賦'],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    worksheet['!cols'] = [
        { wch: 6 },
        { wch: 10 },
        { wch: 30 },
        { wch: 20 }
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '匯入範本');

    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    saveAs(blob, '學生資料匯入範本.xlsx');
};

export default {
    parseExcelFile,
    studentsToExcel,
    downloadExcel,
    downloadTemplate
};
