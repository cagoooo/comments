import { STYLE_DEFINITIONS } from '../data/styleDefinitions';

const NAMES = STYLE_DEFINITIONS.map(d => d.name).join('|');
const KNOWN_HEADINGS = new RegExp(`【(?:${NAMES})】`, 'g');
const leading = (inner) => new RegExp(`^\\s*(?:\\*\\*)?\\s*(?:風格\\s*)?【${inner}】(?:\\*\\*)?\\s*[：:]?(?:\\*\\*)?\\s*`);
const LEADING_KNOWN = leading(`(?:${NAMES})`);
const LEADING_ANY = leading('[^】\\n]{1,12}');

/**
 * 拿掉評語開頭的風格名稱（例如【質性描述】），貼到成績系統前不用再自己刪
 * - 同一則有兩種以上風格時保留，名稱是用來分辨哪一段是哪一種
 * - anyHeading：AI 剛產生、只選一種風格時用，開頭不管寫什麼【標題】都拿掉
 * @param {string} text
 * @param {{ anyHeading?: boolean }} [options]
 */
export const stripStyleHeading = (text, { anyHeading = false } = {}) => {
    if (!text || (text.match(KNOWN_HEADINGS) || []).length > 1) return text;
    return text.replace(anyHeading ? LEADING_ANY : LEADING_KNOWN, '') || text;
};
