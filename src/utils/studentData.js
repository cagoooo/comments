/**
 * 學生資料的純函式（不碰 Firebase，可直接用 node 測）
 */

/**
 * 畫面上要顯示的座號。
 *
 * ⚠️ student.id 是資料庫的文件編號（新增當下的時間戳），不是座號，不可直接顯示。
 * 順序：匯入時帶的座號 → 「05號」這種名字 → 早期的小編號 → 在名單裡排第幾個
 */
const seatNumberOf = (student, index) => {
    const own = String(student.number ?? '').trim();
    // 開頭是 0 的（例如學號 0012）保留文字，避免 0 不見
    if (own) return /^[1-9]\d*$/.test(own) ? Number(own) : own;

    const named = String(student.name || '').match(/^(\d{1,3})號$/);
    if (named) return Number(named[1]);

    const id = Number(student.id);
    if (Number.isInteger(id) && id > 0 && id < 1000) return id;

    return index + 1;
};

/**
 * 回傳帶有 number 的「顯示用副本」。要傳整份名單（篩選前），搜尋時座號才不會跳號。
 * 副本只拿來顯示與匯出，不要整包寫回資料庫。
 */
export const withSeatNumbers = (students) =>
    students.map((student, index) => ({ ...student, number: seatNumberOf(student, index) }));

/**
 * 把 Excel 的資料列轉成學生資料（不含 id）。
 * Firestore 不接受 undefined，空格子一律轉成空字串或不帶該欄位。
 */
export const buildImportedStudents = (rows, mapping) =>
    rows.map((row) => {
        const cell = (column) => (column >= 0 ? String(row[column] ?? '').trim() : '');
        const name = cell(mapping.name);
        if (!name) return null;

        const number = cell(mapping.number);
        return {
            ...(number && { number }),
            name,
            selectedTags: cell(mapping.traits).split(/[、,，]/).map((t) => t.trim()).filter(Boolean),
            manualTraits: cell(mapping.manualTraits),
            comment: cell(mapping.comment),
        };
    }).filter(Boolean);
