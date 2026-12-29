/**
 * 學生資料的存檔佇列（不碰 Firebase 與 React，可直接用 node 測）
 *
 * - 打字時先合在一起，停一下才送出，不會每個字寫一次雲端
 * - 沒存成功的內容會留在佇列，畫面上的字不會被舊資料蓋回去，可以再試一次
 *
 * @param {Object} options
 * @param {(id, fields: Object) => Promise} options.write - 把欄位寫進雲端
 * @param {(state: { pending: number, failed: number, jobFailed: boolean }) => void} options.onChange
 *   還沒存好／沒存成功的學生數，以及剛才的整批動作（新增、刪除）是不是失敗
 * @param {number} [options.delay] - 停止打字多久後送出（毫秒）
 */
export const createSaveQueue = ({ write, onChange, delay = 700 }) => {
    const waiting = new Map(); // 學生 id → 還沒送出的欄位
    const sending = new Map(); // 學生 id → 已送出、等雲端回覆的欄位（可能同時有好幾包）
    const failed = new Map(); // 學生 id → 沒存成功的欄位
    const timers = new Map();
    let jobs = 0; // 新增、刪除、匯入等整批動作
    let jobFailed = false;
    let last = { pending: 0, failed: 0, jobFailed: false };

    const emit = () => {
        const next = {
            pending: new Set([...waiting.keys(), ...sending.keys()]).size + jobs,
            failed: failed.size,
            jobFailed,
        };
        if (Object.keys(next).every((key) => next[key] === last[key])) return;
        last = next;
        onChange(next);
    };

    const flush = (id) => {
        clearTimeout(timers.get(id));
        timers.delete(id);
        const fields = waiting.get(id);
        if (!fields) return Promise.resolve(true);

        waiting.delete(id);
        sending.set(id, [...(sending.get(id) || []), fields]);
        emit();

        const finish = (ok) => {
            const packs = sending.get(id);
            if (!packs?.includes(fields)) return true; // 學生已經刪掉，結果不重要了
            const rest = packs.filter((pack) => pack !== fields);
            if (rest.length > 0) sending.set(id, rest);
            else sending.delete(id);

            if (!ok) {
                // 後面有更新的內容就不用留舊的
                const newer = Object.assign({}, ...rest, waiting.get(id));
                const lost = Object.entries({ ...failed.get(id), ...fields }).filter(([key]) => !(key in newer));
                if (lost.length > 0) failed.set(id, Object.fromEntries(lost));
            }
            emit();
            return ok;
        };
        return Promise.resolve()
            .then(() => write(id, fields))
            .then(() => finish(true), (error) => {
                console.error('學生資料沒有存到雲端:', error);
                return finish(false);
            });
    };

    return {
        /** 排進佇列。now = true 立刻送出，回傳有沒有存成功 */
        push(id, fields, { now = false } = {}) {
            // 上次沒存成功的，跟著這次一起再送
            jobFailed = false;
            waiting.set(id, { ...failed.get(id), ...waiting.get(id), ...fields });
            failed.delete(id);
            clearTimeout(timers.get(id));
            if (now) return flush(id);
            timers.set(id, setTimeout(() => flush(id), delay));
            emit();
            return undefined;
        },

        /** 把還沒送出的全部送出；retry = true 連沒存成功的也再試一次 */
        async flushAll({ retry = false } = {}) {
            if (retry) {
                for (const [id, fields] of failed) waiting.set(id, { ...fields, ...waiting.get(id) });
                failed.clear();
            }
            const results = await Promise.all([...waiting.keys()].map(flush));
            return results.every(Boolean) && failed.size === 0;
        },

        /** 雲端送來名單時，把還沒存好的內容疊回去 */
        overlay(student) {
            const { id } = student;
            if (!waiting.has(id) && !sending.has(id) && !failed.has(id)) return student;
            return Object.assign({}, student, failed.get(id), ...(sending.get(id) || []), waiting.get(id));
        },

        /** 學生刪掉了，不要再寫回去（寫回去會變成只剩評語的空學生） */
        drop(ids) {
            ids.forEach((id) => {
                clearTimeout(timers.get(id));
                timers.delete(id);
                waiting.delete(id);
                sending.delete(id);
                failed.delete(id);
            });
            emit();
        },

        /** 新增、刪除等整批動作：進行中也算「還沒存好」 */
        async run(job) {
            jobs += 1;
            jobFailed = false;
            emit();
            try {
                return await job();
            } catch (error) {
                jobFailed = true;
                throw error;
            } finally {
                jobs -= 1;
                emit();
            }
        },
    };
};
