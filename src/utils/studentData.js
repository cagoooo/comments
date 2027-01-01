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
        if (!name || SUMMARY_ROW.test(name)) return null;

        const number = cell(mapping.number);
        return {
            ...(number && { number }),
            name,
            selectedTags: cell(mapping.traits).split(/[、,，]/).map((t) => t.trim()).filter(Boolean),
            manualTraits: cell(mapping.manualTraits),
            comment: cell(mapping.comment),
        };
    }).filter(Boolean);

// ───────────────────────── 名單辨識 ─────────────────────────

const CJK_NAME = /^[\u3400-\u9fff\uf900-\ufaff]{2,4}$/;
const GENDER = /^(男|女)(生|性)?$/;
/** 表格最下面常見的統計列，不是學生 */
const SUMMARY_ROW = /^(合計|總計|小計|總人數|人數|以下空白)/;

const text = (value) => String(value ?? '').trim();
const halfDigits = (value) => value.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));

/** 每個欄位認得的標題，越前面越準 */
const HEADER_WORDS = {
    number: ['座號', '學號', '編號', '號碼', 'number', 'no.', 'no'],
    name: ['學生姓名', '姓名', '名字', 'name', '學生'],
    traits: ['特質', '標籤', '特性', '性格', '優點', 'traits'],
    manualTraits: ['自訂', '手動', '補充'],
    comment: ['評語', '評價', '評論', 'comment'],
};
/** 看起來很像、其實不是這一欄 */
const NOT_THIS_COLUMN = {
    number: /電話|手機|身分證|聯絡|班級/,
    name: /家長|父|母|監護|導師|老師|教師|聯絡|緊急|班級|學校|名單|number/,
};

const headerScore = (header, field) => {
    const label = text(header).toLowerCase();
    // 標題欄都很短；太長的是「示範國小五年一班學生名單」這種大標題
    if (!label || label.length > 12 || NOT_THIS_COLUMN[field]?.test(label)) return 0;
    const words = HEADER_WORDS[field];
    const exact = words.indexOf(label);
    if (exact >= 0) return 200 - exact;
    // 兩個字母的 no 太容易誤中，只接受整格就是 no
    const partial = words.findIndex((word) => word.length > 2 || !/^[a-z.]+$/.test(word) ? label.includes(word) : false);
    return partial >= 0 ? 100 - partial : 0;
};

/** 依標題猜每個欄位在第幾欄（猜不到是 -1），同一欄不會重複使用 */
export const guessColumnMapping = (headers) => {
    const mapping = { number: -1, name: -1, traits: -1, manualTraits: -1, comment: -1 };
    const used = new Set();
    // 「自訂特質」也含有「特質」，所以先認 manualTraits
    ['name', 'number', 'manualTraits', 'traits', 'comment'].forEach((field) => {
        let best = 0;
        headers.forEach((header, index) => {
            const score = used.has(index) ? 0 : headerScore(header, field);
            if (score > best) {
                best = score;
                mapping[field] = index;
            }
        });
        if (mapping[field] >= 0) used.add(mapping[field]);
    });
    return mapping;
};

/** 沒有標題列時，看內容猜哪一欄是座號、哪一欄是姓名 */
const guessByContent = (rows) => {
    const mapping = { number: -1, name: -1, traits: -1, manualTraits: -1, comment: -1 };
    const width = Math.max(0, ...rows.map((row) => row.length));
    let bestName = 0;
    let bestNumber = 0;

    for (let column = 0; column < width; column++) {
        const cells = rows.map((row) => halfDigits(text(row[column]))).filter(Boolean);
        if (cells.length === 0) continue;
        const unique = new Set(cells).size / cells.length;
        const share = (test) => (cells.filter(test).length / rows.length) * unique;

        const nameScore = share((cell) => CJK_NAME.test(cell) && !GENDER.test(cell))
            || share((cell) => /[^\d\s]/.test(cell) && cell.length <= 30 && !GENDER.test(cell)) / 2;
        if (nameScore > bestName) {
            bestName = nameScore;
            mapping.name = column;
        }
        const numberScore = share((cell) => /^\d{1,10}號?$/.test(cell));
        if (numberScore > bestNumber) {
            bestNumber = numberScore;
            mapping.number = column;
        }
    }
    return mapping;
};

/**
 * 看懂一張表格：找出標題列在第幾列（上面可能還有大標題）、哪一欄是什麼
 * @param {Array<Array>} table - 所有列
 * @returns {{ hasHeader: boolean, headers: string[], rows: Array<Array>, mapping: Object }}
 */
export const readTable = (table) => {
    const filled = table.filter((row) => row?.some((cell) => text(cell)));
    const headerIndex = filled.slice(0, 15).findIndex((row) => guessColumnMapping(row).name >= 0
        // 「學生」也可能只是某一格的內容，要有姓名字樣，或同一列還有別的標題
        && (row.some((cell) => /姓名|名字|^name$/i.test(text(cell))) || row.filter((cell) => text(cell)).length > 1));

    if (headerIndex >= 0) {
        const headers = Array.from(filled[headerIndex], text);
        return { hasHeader: true, headers, rows: filled.slice(headerIndex + 1), mapping: guessColumnMapping(headers) };
    }
    const width = Math.max(0, ...filled.map((row) => row.length));
    return {
        hasHeader: false,
        headers: Array.from({ length: width }, (_, i) => `第 ${i + 1} 欄`),
        rows: filled,
        mapping: guessByContent(filled),
    };
};

/** 一行字拆成座號和姓名：「1 王小明」「2.李大華」「3號張小恩」「04陳小安」 */
const parseLine = (line) => {
    const match = halfDigits(line).match(/^(\d{1,10})(?:\s*(?:號|[.、,，:：)）\-])\s*|\s+|(?=[\u3400-\u9fff]))(.+)$/);
    // 「05號」是座號代替名字，整個留著；「5 年級」「3D」這類也不拆
    if (!match || /^(號|年|班|月|日|組|位)/.test(match[2])) return [{ name: line }];
    const name = match[2].trim().replace(/\s+(男|女)生?$/, '');
    if (!name) return [{ name: line }];
    // 「05」是座號 5；四碼以上是學號，前面的 0 要留著
    return [{ number: match[1].length <= 3 ? String(Number(match[1])) : match[1], name }];
};

/**
 * 把貼進輸入框的名單變成學生。看得懂：
 * 一行一個名字、前面有座號、從 Excel 複製的好幾欄、用頓號或逗號隔開的一整串
 * @returns {Array<{ number?: string, name: string }>}
 */
export const parseNameList = (input) => {
    const lines = input.split(/\r?\n/).filter((line) => line.trim());
    const isTable = lines.filter((line) => line.trim().includes('\t')).length > lines.length / 2;

    if (isTable) {
        const { rows, mapping } = readTable(lines.map((line) => line.split('\t')));
        if (mapping.name >= 0) {
            const columns = { ...mapping, traits: -1, manualTraits: -1, comment: -1 };
            return rows.flatMap((row) => {
                const [student] = buildImportedStudents([row], columns);
                if (student) return [{ ...(student.number && { number: student.number }), name: student.name }];
                // 混在表格裡、只有一格的名字也要算進去
                const cells = row.map(text).filter(Boolean);
                return cells.length === 1 && !SUMMARY_ROW.test(cells[0]) ? parseLine(cells[0]) : [];
            });
        }
    }
    return lines.flatMap((raw) => {
        const line = raw.replace(/\t+/g, ' ').trim();
        const pieces = line.split(/[、,，;；]\s*/).filter(Boolean);
        if (pieces.length > 1 && pieces.every((piece) => CJK_NAME.test(piece))) return pieces.map((name) => ({ name }));
        return parseLine(line);
    });
};

/**
 * 找出已經在名單裡的學生。同名但座號不同的當成不同人（同班同名同姓）
 * @returns {boolean[]} 對應 incoming 每一位是不是重複
 */
export const findDuplicates = (incoming, existing) => {
    const seen = new Map();
    const remember = ({ name, number }) => {
        if (!seen.has(name)) seen.set(name, []);
        seen.get(name).push(text(number));
    };
    existing.forEach(remember);
    return incoming.map((student) => {
        const number = text(student.number);
        const isDuplicate = (seen.get(student.name) || []).some((other) => !other || !number || other === number);
        remember(student);
        return isDuplicate;
    });
};

/** 從 existing 找出和 incoming 是同一位的學生（同名、座號沒有衝突），每位只配對一次 */
export const findSameStudents = (incoming, existing) => {
    const left = [...existing];
    return incoming.flatMap(({ name, number }) => {
        const index = left.findIndex((s) => s.name === name
            && (!text(s.number) || !text(number) || text(s.number) === text(number)));
        return index < 0 ? [] : left.splice(index, 1);
    });
};

/**
 * 範本是照另一位學生寫的，套用時把名字換成這一位
 * 「陳小安」→ 全名；評語裡常只寫「小安」→ 換成這一位的名字（不含姓）
 */
export const personalizeComment = (content, fromName, toName) => {
    const from = text(fromName);
    const to = text(toName);
    if (from.length < 2 || !to || from === to) return content;
    const givenName = (name) => (/^[\u3400-\u9fff]{3,4}$/.test(name) ? name.slice(-2) : name);
    const swapped = content.split(from).join('\u0000');
    const short = givenName(from);
    return swapped.split(short).join(givenName(to)).split('\u0000').join(to);
};
