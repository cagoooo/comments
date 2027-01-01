import { useState, useCallback, useEffect, useRef } from 'react';
import { studentService, setCurrentUserId } from '../firebase';
import { stripStyleHeading } from '../utils/styleHeading';
import { createSaveQueue } from '../utils/saveQueue';

/**
 * 學生資料管理 Hook（整合 Firebase）
 * 提供學生資料的 CRUD 操作，即時同步至 Firestore
 *
 * 修改先更新畫面，再排進存檔佇列；saveState 會說還有幾筆沒存好、幾筆沒存成功
 * @param {string} userId - 當前使用者 ID，用於資料隔離
 */
export const useStudents = (userId) => {
    const [students, setStudents] = useState([]);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadFailed, setIsLoadFailed] = useState(false);
    const [saveState, setSaveState] = useState({ pending: 0, failed: 0, jobFailed: false });

    const queueRef = useRef(null);
    if (!queueRef.current) {
        queueRef.current = createSaveQueue({
            write: (id, fields) => studentService.update(id, fields),
            onChange: setSaveState,
        });
    }
    const queue = queueRef.current;

    // 畫面上最新的名單；連續快速操作時也不會拿到舊的
    const latest = useRef([]);
    const change = useCallback((updater) => {
        latest.current = typeof updater === 'function' ? updater(latest.current) : updater;
        setStudents(latest.current);
    }, []);

    // 訂閱 Firestore 即時更新
    useEffect(() => {
        // 如果沒有 userId，不進行訂閱
        if (!userId) {
            change([]);
            setIsLoading(false);
            return undefined;
        }

        // 設定當前使用者 ID（用於資料隔離）
        setCurrentUserId(userId);

        setIsLoading(true);
        const unsubscribe = studentService.subscribe((data) => {
            // 將 Firestore 資料轉換為本地格式
            change(data.map(student => queue.overlay({
                ...student,
                id: parseInt(student.id) || student.id,
                selectedTags: student.selectedTags || [],
                manualTraits: student.manualTraits || '',
                comment: stripStyleHeading(student.comment || '')
            })));
            setIsLoading(false);
            setIsLoadFailed(false);
        }, null, () => {
            // 讀不到名單：保留畫面上已經有的，不要讓老師以為資料不見了
            setIsLoading(false);
            setIsLoadFailed(true);
        });

        return () => {
            queue.flushAll();
            unsubscribe();
        };
    }, [userId, change, queue]);

    // 切到別的分頁或關閉網頁前，先把還沒送出的送出去
    useEffect(() => {
        const flush = () => { if (document.visibilityState === 'hidden') queue.flushAll(); };
        document.addEventListener('visibilitychange', flush);
        return () => document.removeEventListener('visibilitychange', flush);
    }, [queue]);

    // 還有沒存好的內容就關閉網頁：瀏覽器會先問一次
    const isUnsaved = saveState.pending > 0 || saveState.failed > 0;
    useEffect(() => {
        if (!isUnsaved) return undefined;
        const warn = (e) => {
            queue.flushAll();
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [isUnsaved, queue]);

    /** 加入學生（{ number?, name }），沒存成功會丟出錯誤 */
    const addStudents = useCallback((incoming) => {
        const stamp = Date.now();
        return queue.run(() => studentService.addBatch(incoming.map((student, index) => ({
            selectedTags: [],
            manualTraits: '',
            comment: '',
            ...student,
            id: stamp + index,
        }))));
    }, [queue]);

    /**
     * 匯入學生（Excel），replaceIds 是要被換掉的舊學生
     * 先寫入新資料、成功後才刪舊的：中途失敗原本名單還在
     */
    const importStudents = useCallback(async (incoming, replaceIds = []) => {
        await addStudents(incoming);

        if (replaceIds.length > 0) {
            queue.drop(replaceIds);
            await queue.run(() => studentService.deleteBatch(replaceIds));
            setSelectedIds(new Set());
        }
    }, [addStudents, queue]);

    /** 改學生的欄位。now = true 立刻存並回傳有沒有成功，否則停止打字後才存 */
    const saveFields = useCallback((id, fields, options) => {
        change(prev => prev.map(s => s.id === id ? { ...s, ...fields } : s));
        return queue.push(id, fields, options);
    }, [change, queue]);

    const updateStudent = useCallback((id, field, value) => {
        saveFields(id, { [field]: value });
    }, [saveFields]);

    const syncComment = useCallback((id, comment) => saveFields(id, { comment }, { now: true }), [saveFields]);

    /** 把學生移到某一班 */
    const moveToClass = useCallback((ids, classId) => {
        ids.forEach(id => saveFields(id, { classId }, { now: true }));
    }, [saveFields]);

    // 刪除學生：先從畫面拿掉，雲端沒刪成功就放回來。回傳有沒有成功
    const removeStudents = useCallback(async (ids, job) => {
        const before = latest.current;
        const removing = new Set(ids);
        queue.drop(ids);
        change(prev => prev.filter(s => !removing.has(s.id)));
        setSelectedIds(prev => new Set([...prev].filter(id => !removing.has(id))));

        try {
            await queue.run(job);
            return true;
        } catch (error) {
            console.error('刪除學生失敗:', error);
            change(prev => {
                const now = new Map(prev.map(s => [s.id, s]));
                const old = new Set(before.map(s => s.id));
                return [
                    ...before.filter(s => removing.has(s.id) || now.has(s.id)).map(s => now.get(s.id) || s),
                    ...prev.filter(s => !old.has(s.id)),
                ];
            });
            return false;
        }
    }, [change, queue]);

    const deleteStudent = useCallback(
        (id) => removeStudents([id], () => studentService.delete(id)),
        [removeStudents]
    );

    const deleteStudents = useCallback(
        (ids) => removeStudents(ids, () => studentService.deleteBatch(ids)),
        [removeStudents]
    );

    const resetStudents = useCallback(
        () => removeStudents(latest.current.map(s => s.id), () => studentService.deleteAll()),
        [removeStudents]
    );

    // 切換單一選擇
    const toggleSelection = useCallback((id) => {
        setSelectedIds(prev => toggleIds(prev, [id]));
    }, []);

    // 全選／取消全選：只動傳進來的（畫面上看得到的）學生
    const toggleAllSelection = useCallback((ids) => {
        setSelectedIds(prev => toggleIds(prev, ids));
    }, []);

    const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

    // 加入標籤到指定學生
    const addTagToStudents = useCallback((targetIds, idiom) => {
        latest.current
            .filter(s => targetIds.includes(s.id) && !s.selectedTags.includes(idiom))
            .forEach(s => saveFields(s.id, { selectedTags: [...s.selectedTags, idiom] }, { now: true }));
    }, [saveFields]);

    // 移除標籤
    const removeTag = useCallback((studentId, tagToRemove) => {
        const student = latest.current.find(s => s.id === studentId);
        if (!student) return;
        saveFields(studentId, { selectedTags: student.selectedTags.filter(t => t !== tagToRemove) }, { now: true });
    }, [saveFields]);

    /** 馬上把所有修改存到雲端（包含上次沒存成功的），回傳有沒有全部成功 */
    const saveNow = useCallback(() => queue.flushAll({ retry: true }), [queue]);

    return {
        students,
        setStudents: change,
        selectedIds,
        isLoading,
        isLoadFailed,
        saveState,
        saveNow,
        addStudents,
        importStudents,
        updateStudent,
        moveToClass,
        deleteStudent,
        deleteStudents,
        resetStudents,
        toggleSelection,
        toggleAllSelection,
        clearSelection,
        addTagToStudents,
        removeTag,
        syncComment
    };
};

/** ids 全部都選了就取消，否則全部選起來；其他學生的勾選不變 */
export const toggleIds = (selected, ids) => {
    const next = new Set(selected);
    const allSelected = ids.length > 0 && ids.every(id => next.has(id));
    ids.forEach(id => (allSelected ? next.delete(id) : next.add(id)));
    return next;
};

export default useStudents;
