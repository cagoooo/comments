import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';

// Data
import { IDIOM_CATEGORIES } from './data/idiomData';
import { STYLE_DEFINITIONS } from './data/styleDefinitions';

// Utils
import { callGeminiAPI, hasApiKey, adjustComment, setSharedKeyMode, isFatalFailure } from './utils/geminiApi';
import { fetchSharedKeyStatus } from './utils/cloudFunctionsApi';

// Context
import { useToast } from './contexts/ToastContext';
import { downloadComments } from './utils/downloadHelper';

// Hooks
import { useDialog } from './hooks/useDialog';
import { useStudents, toggleIds } from './hooks/useStudents';
import { useTheme } from './hooks/useTheme';
import { useGuide } from './hooks/useGuide';
import { useWritingPrefs } from './hooks/useWritingPrefs';
import { isLayerOpen } from './hooks/useModalLayer';
import { guideTo, guideToSoon } from './utils/guide';
import { withSeatNumbers, parseNameList, findDuplicates, findSameStudents, personalizeComment } from './utils/studentData';
import { UNASSIGNED, classIdOf, classesFor, countByClass, resolveClassView, studentsInClass } from './utils/classes';

// Components (核心元件 - 同步載入)
import Header from './components/Header';
import Footer from './components/Footer';
import MobileTabBar from './components/MobileTabBar';
import Dialog from './components/Dialog';
import LoadingOverlay from './components/LoadingOverlay';
import InputPanel from './components/InputPanel';
import GeneratePanel from './components/GeneratePanel';
import StyleBar from './components/StyleBar';
import StudentTable from './components/StudentTable';
import IdiomSidebar from './components/IdiomSidebar';
import DataLoading from './components/DataLoading';
import InstallPrompt from './components/InstallPrompt';
import LazyLoading from './components/LazyLoading';
import SearchBar from './components/SearchBar';
import SaveStatus from './components/SaveStatus';
import SelectionBar from './components/SelectionBar';
import { Btn } from './components/atoms';
import QuickStartBar from './components/guide/QuickStartBar';
import GuidedTour from './components/guide/GuidedTour';
import { buildTourSteps } from './components/guide/tourSteps';

// Lazy Components (Modal 元件 - 動態載入)
const StyleModal = lazy(() => import('./components/StyleModal'));
const ApiKeyModal = lazy(() => import('./components/ApiKeyModal'));
const TemplateModal = lazy(() => import('./components/TemplateModal'));
const ClassModal = lazy(() => import('./components/ClassModal'));
const MoveClassModal = lazy(() => import('./components/MoveClassModal'));
const HistoryModal = lazy(() => import('./components/HistoryModal'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const ImportExportModal = lazy(() => import('./components/ImportExportModal'));
const PrintModal = lazy(() => import('./components/PrintModal'));
const DashboardModal = lazy(() => import('./components/DashboardModal'));
const UsageDashboardModal = lazy(() => import('./components/UsageDashboardModal'));
const SemesterReportModal = lazy(() => import('./components/SemesterReportModal'));

import { stripStyleHeading } from './utils/styleHeading';

// Firebase
import { templateService, classService, historyService, settingsService, adminConfigService, userService, USER_ROLES, studentService } from './firebase';

/** 有寫好的評語（空白、錯誤訊息都不算） */
const hasRealComment = (student) => Boolean(student.comment?.trim()) && !student.comment.includes('❌');

/** 「陳小安、林大宇、黃美樂 等 12 位」 */
const nameSummary = (list, max = 6) => {
    const names = list.slice(0, max).map(s => s.name).join('、');
    return list.length > max ? `${names} 等 ${list.length} 位` : `${names}，共 ${list.length} 位`;
};

/** 等太久就回傳 fallback（離線時雲端寫入不會失敗，只會一直等） */
const withTimeout = (promise, ms, fallback) => Promise.race([
    promise,
    new Promise(resolve => { setTimeout(() => resolve(fallback), ms); }),
]);

/** 批次產生被老師按「停止」時的記號 */
const STOPPED = Symbol('stopped');

/**
 * 點石成金蜂🐝 - AI 評語產生器
 * 主應用元件
 */
const App = ({ currentUser, onLogout, isAdmin }) => {
    // --- Toast Hook ---
    const { toast } = useToast();

    // --- 對話框 Hook ---
    const { dialog, closeDialog, showConfirm, showChoice, showAlert } = useDialog();

    // --- 管理員面板 ---
    const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);

    // --- 主題（light / dark / system，跨裝置 Firestore 同步） ---
    const { pref: themePref, effectiveMode, setPref: setThemePref, cycle: cycleTheme } = useTheme(currentUser?.uid);

    // --- 學生資料 Hook (Firebase 同步，使用者資料隔離) ---
    const {
        students,
        setStudents,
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
    } = useStudents(currentUser?.uid);

    // --- 引導教學（要放在 useStudents 後面，settings 需要先有使用者 ID） ---
    const { state: guide, isReady: isGuideReady, update: updateGuide } = useGuide(currentUser?.uid);
    const [isTourOpen, setIsTourOpen] = useState(false);

    // --- 語氣、字數、評語風格：記住上次的選擇（一樣要放在 useStudents 後面） ---
    const { prefs: writingPrefs, change: changeWritingPrefs } = useWritingPrefs(currentUser?.uid);
    const globalStyles = writingPrefs.styles;
    const extraSettings = useMemo(
        () => ({ tone: writingPrefs.tone, wordCount: writingPrefs.wordCount }),
        [writingPrefs.tone, writingPrefs.wordCount]
    );

    // --- 本地狀態 ---
    const [rawInput, setRawInput] = useState('');
    const [numberCount, setNumberCount] = useState(30);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    // 從某張學生卡片打開成語庫時，只幫這一位選；從頁首或底部選單打開則是 null
    const [sidebarStudentId, setSidebarStudentId] = useState(null);
    const toggleSidebar = (open) => {
        setSidebarStudentId(null);
        setIsSidebarOpen(open);
    };
    const openSidebarFor = (studentId) => {
        setSidebarStudentId(studentId);
        setIsSidebarOpen(true);
    };
    const [isGenerating, setIsGenerating] = useState(false);
    const [focusedStudentId, setFocusedStudentId] = useState(null);
    const [progress, setProgress] = useState({ current: 0, total: 0 });
    const stopBatchRef = React.useRef(null); // 批次產生中才有值，呼叫就立刻停止
    const [isMobile, setIsMobile] = useState(false);

    // 風格設定
    const [isStyleModalOpen, setIsStyleModalOpen] = useState(false);

    // API Key 設定
    const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
    const [apiKeyConfigured, setApiKeyConfigured] = useState(hasApiKey());

    // 單一學生生成狀態
    const [isGeneratingSingle, setIsGeneratingSingle] = useState(null);

    // 評語調整狀態
    const [adjustingStudentId, setAdjustingStudentId] = useState(null);

    // 範本庫
    const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
    const [templateCount, setTemplateCount] = useState(0);

    // 班級管理
    const [isClassModalOpen, setIsClassModalOpen] = useState(false);
    const [isMoveClassOpen, setIsMoveClassOpen] = useState(false);
    const [classes, setClasses] = useState([]);
    // 目前看哪一班，記在這台裝置（電腦和手機可以各看各的）
    const classViewKey = `class_view_${currentUser?.uid}`;
    const [savedClassId, setSavedClassId] = useState(() => localStorage.getItem(classViewKey));

    // 歷史記錄
    const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
    const [historyStudent, setHistoryStudent] = useState(null);

    // Excel 匯入/匯出
    const [isImportExportOpen, setIsImportExportOpen] = useState(false);

    // 列印與 PDF 匯出
    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

    // 班級統計儀表板
    const [isDashboardOpen, setIsDashboardOpen] = useState(false);
    const [isUsageDashboardOpen, setIsUsageDashboardOpen] = useState(false);
    const [isSemesterReportOpen, setIsSemesterReportOpen] = useState(false);

    // 待審核用戶數量（管理員用）
    const [pendingCount, setPendingCount] = useState(0);

    // 查看其他用戶學生（管理員用）
    const [viewingUser, setViewingUser] = useState(null);
    const [viewingStudents, setViewingStudents] = useState([]);

    // 搜尋與篩選
    const [searchQuery, setSearchQuery] = useState('');
    const [searchFilters, setSearchFilters] = useState({
        hasComment: null,  // true: 有評語, false: 無評語, null: 不篩選
        hasTag: null       // true: 有標籤, false: 無標籤, null: 不篩選
    });

    // 目前的班級：沒選就是全部學生。產生、刪除、匯入取代都只動 classStudents
    const myClasses = useMemo(() => classesFor(currentUser, classes, isAdmin), [currentUser, classes, isAdmin]);
    const { id: currentClassId, name: currentClassName } = resolveClassView(savedClassId, myClasses);
    const classStudents = useMemo(
        () => studentsInClass(students, currentClassId, myClasses),
        [students, currentClassId, myClasses]
    );
    const classCounts = useMemo(() => countByClass(students, myClasses), [students, myClasses]);
    const isRealClass = Boolean(currentClassId) && currentClassId !== UNASSIGNED;
    const hasManyClasses = myClasses.length > 1;

    // 顯示用名單（帶座號）：畫面、匯出、列印、報告都用這份
    const displayStudents = useMemo(() => {
        if (viewingUser) return withSeatNumbers(viewingStudents);
        const numbered = withSeatNumbers(classStudents);
        // 好幾班混在一起看時，標出每位是哪一班
        if (currentClassId || !hasManyClasses) return numbered;
        const names = new Map(myClasses.map(cls => [cls.id, cls.name]));
        return numbered.map(s => ({ ...s, className: names.get(classIdOf(s, myClasses)) || '' }));
    }, [classStudents, viewingStudents, viewingUser, currentClassId, hasManyClasses, myClasses]);
    const listName = viewingUser ? `${viewingUser.displayName} 的學生` : currentClassName;

    // 計算篩選後的學生列表
    const filteredStudents = useMemo(() => {
        return displayStudents.filter(student => {
            // 搜尋篩選
            if (searchQuery.trim()) {
                const query = searchQuery.toLowerCase();
                const matchName = student.name?.toLowerCase().includes(query);
                const matchTag = student.selectedTags?.some(tag => tag.toLowerCase().includes(query));
                const matchComment = student.comment?.toLowerCase().includes(query);
                const matchManual = student.manualTraits?.toLowerCase().includes(query);

                if (!matchName && !matchTag && !matchComment && !matchManual) {
                    return false;
                }
            }

            // 評語篩選
            if (searchFilters.hasComment !== null) {
                const hasComment = student.comment && student.comment.trim() && !student.comment.includes('❌');
                if (searchFilters.hasComment && !hasComment) return false;
                if (!searchFilters.hasComment && hasComment) return false;
            }

            // 標籤篩選
            if (searchFilters.hasTag !== null) {
                const hasTag = student.selectedTags && student.selectedTags.length > 0;
                if (searchFilters.hasTag && !hasTag) return false;
                if (!searchFilters.hasTag && hasTag) return false;
            }

            return true;
        });
    }, [displayStudents, searchQuery, searchFilters]);

    const isFiltering = Boolean(searchQuery.trim()) || searchFilters.hasComment !== null || searchFilters.hasTag !== null;
    const clearFilters = () => {
        setSearchQuery('');
        setSearchFilters({ hasComment: null, hasTag: null });
    };

    // 從 Firebase 同步 API Key 到 localStorage（使用者隔離 + 共享 API Key 支援）
    useEffect(() => {
        if (!currentUser) {
            // 用戶登出時清除 API Key
            localStorage.removeItem('gemini_api_key');
            setSharedKeyMode(false);
            setApiKeyConfigured(false);
            return;
        }

        // 切換用戶時，先清除舊的 API Key，避免用到別人的
        localStorage.removeItem('gemini_api_key');
        setSharedKeyMode(false);
        setApiKeyConfigured(false);

        // 先問後端是否被授權使用共享金鑰（共享金鑰本身只在後端，不會下載到瀏覽器）
        let cancelled = false;
        let unsubscribe = null;
        fetchSharedKeyStatus()
            .catch((error) => {
                console.error('檢查共享金鑰授權失敗:', error);
                return false;
            })
            .then((authorized) => {
                if (cancelled) return;
                if (authorized) {
                    setSharedKeyMode(true);
                    setApiKeyConfigured(true);
                    return;
                }
                // 沒有共享授權 → 使用老師自己的金鑰
                unsubscribe = settingsService.subscribe((settings) => {
                    if (settings?.apiKey) {
                        localStorage.setItem('gemini_api_key', settings.apiKey);
                        setApiKeyConfigured(true);
                    } else {
                        localStorage.removeItem('gemini_api_key');
                        setApiKeyConfigured(false);
                    }
                });
            });
        return () => {
            cancelled = true;
            if (unsubscribe) unsubscribe();
        };
    }, [currentUser]);

    // 訂閱範本數量
    useEffect(() => {
        const unsubscribe = templateService.subscribe((templates) => {
            setTemplateCount(templates.length);
        });
        return () => unsubscribe();
    }, []);

    // 訂閱班級列表
    useEffect(() => {
        const unsubscribe = classService.subscribe((data) => {
            setClasses(data);
        });
        return () => unsubscribe();
    }, []);

    // 換班級：勾選、篩選、點過的學生都清掉，免得動到看不見的那一班
    const selectClass = (classId) => {
        setSavedClassId(classId);
        if (classId) localStorage.setItem(classViewKey, classId);
        else localStorage.removeItem(classViewKey);
        setViewingUser(null);
        clearSelection();
        clearFilters();
        setFocusedStudentId(null);
    };

    // 訂閱待審核用戶數量（僅管理員）
    useEffect(() => {
        if (!isAdmin) {
            setPendingCount(0);
            return;
        }

        const unsubscribe = userService.subscribeAll((users) => {
            const pending = users.filter(u =>
                u.role === USER_ROLES.PENDING_REVIEW || u.role === USER_ROLES.PENDING
            );
            setPendingCount(pending.length);
        });
        return () => unsubscribe();
    }, [isAdmin]);

    // 訂閱正在查看的用戶學生資料（管理員用）
    useEffect(() => {
        if (!viewingUser) {
            setViewingStudents([]);
            return;
        }

        const unsubscribe = studentService.subscribeByUserId(viewingUser.id, (data) => {
            const formattedData = data.map(student => ({
                ...student,
                id: parseInt(student.id) || student.id,
                selectedTags: student.selectedTags || [],
                manualTraits: student.manualTraits || '',
                comment: stripStyleHeading(student.comment || '')
            }));
            setViewingStudents(formattedData);
        });

        return () => unsubscribe();
    }, [viewingUser]);

    // 管理員查看模式下的選取狀態
    const [viewingSelectedIds, setViewingSelectedIds] = useState(new Set());
    // 管理員查看模式下的聚焦學生
    const [viewingFocusedStudentId, setViewingFocusedStudentId] = useState(null);

    // 處理管理員查看其他用戶學生
    const handleViewUserStudents = (user) => {
        setViewingUser(user);
        setViewingSelectedIds(new Set());
        setViewingFocusedStudentId(null);
    };

    // 返回自己的學生資料
    const handleBackToMyStudents = () => {
        setViewingUser(null);
        setViewingSelectedIds(new Set());
        setViewingFocusedStudentId(null);
    };

    // ===== 管理員編輯其他用戶學生的函數 =====

    // 切換查看模式下的選取
    const toggleViewingSelection = (id) => {
        setViewingSelectedIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(id)) {
                newSet.delete(id);
            } else {
                newSet.add(id);
            }
            return newSet;
        });
    };

    // 全選/取消全選（查看模式）
    const toggleViewingAllSelection = (ids) => {
        setViewingSelectedIds(prev => toggleIds(prev, ids));
    };

    // 已勾選、而且畫面上看得到的學生。產生和刪除只動這些，不會動到被篩選藏起來的
    const checkedIds = viewingUser ? viewingSelectedIds : selectedIds;
    const visibleSelected = useMemo(
        () => filteredStudents.filter(s => checkedIds.has(s.id)),
        [filteredStudents, checkedIds]
    );
    const visibleSelectedIds = useMemo(() => new Set(visibleSelected.map(s => s.id)), [visibleSelected]);

    // 更新查看中用戶的學生
    const updateViewingStudent = async (id, field, value) => {
        if (!viewingUser) return;

        // 樂觀更新本地狀態
        setViewingStudents(prev => prev.map(s =>
            s.id === id ? { ...s, [field]: value } : s
        ));

        // 同步到 Firebase
        try {
            const student = viewingStudents.find(s => s.id === id);
            if (student) {
                await studentService.updateByUserId(viewingUser.id, id, { ...student, [field]: value });
            }
        } catch (error) {
            console.error('管理員更新學生失敗:', error);
        }
    };

    // 移除查看中用戶學生的標籤
    const removeViewingTag = async (studentId, tagToRemove) => {
        if (!viewingUser) return;

        const student = viewingStudents.find(s => s.id === studentId);
        if (!student) return;

        const newTags = student.selectedTags.filter(t => t !== tagToRemove);

        // 樂觀更新
        setViewingStudents(prev => prev.map(s =>
            s.id === studentId ? { ...s, selectedTags: newTags } : s
        ));

        // 同步到 Firebase
        try {
            await studentService.updateByUserId(viewingUser.id, studentId, { selectedTags: newTags });
        } catch (error) {
            console.error('管理員移除標籤失敗:', error);
        }
    };

    // 刪除查看中用戶的學生
    const deleteViewingStudent = async (id) => {
        if (!viewingUser) return;

        // 樂觀更新
        setViewingStudents(prev => prev.filter(s => s.id !== id));
        setViewingSelectedIds(prev => {
            const newSet = new Set(prev);
            newSet.delete(id);
            return newSet;
        });

        // 同步到 Firebase
        try {
            await studentService.deleteByUserId(viewingUser.id, id);
        } catch (error) {
            console.error('管理員刪除學生失敗:', error);
        }
    };

    // 刪除查看模式下的已選學生
    const deleteViewingSelected = async () => {
        if (!viewingUser || viewingSelectedIds.size === 0) return;

        const idsToDelete = Array.from(viewingSelectedIds);

        // 樂觀更新
        setViewingStudents(prev => prev.filter(s => !viewingSelectedIds.has(s.id)));
        setViewingSelectedIds(new Set());

        // 同步到 Firebase
        try {
            for (const id of idsToDelete) {
                await studentService.deleteByUserId(viewingUser.id, id);
            }
        } catch (error) {
            console.error('管理員批次刪除學生失敗:', error);
        }
    };

    // 為查看模式的學生加入標籤
    const addTagToViewingStudents = async (studentIds, tag) => {
        if (!viewingUser || studentIds.length === 0) return;

        // 樂觀更新
        setViewingStudents(prev => prev.map(student => {
            if (studentIds.includes(student.id)) {
                const newTags = student.selectedTags.includes(tag)
                    ? student.selectedTags
                    : [...student.selectedTags, tag];
                return { ...student, selectedTags: newTags };
            }
            return student;
        }));

        // 同步到 Firebase
        try {
            for (const id of studentIds) {
                const student = viewingStudents.find(s => s.id === id);
                if (student && !student.selectedTags.includes(tag)) {
                    const newTags = [...student.selectedTags, tag];
                    await studentService.updateByUserId(viewingUser.id, id, { selectedTags: newTags });
                }
            }
        } catch (error) {
            console.error('管理員加入標籤失敗:', error);
        }
    };

    // 成語分類展開狀態
    const [expandedCategories, setExpandedCategories] = useState({
        "資賦 (優)": true,
        "學業 (優)": true,
    });

    // 偵測螢幕尺寸
    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);



    // --- 功能函數 ---

    // 把輸入框的名單加進來：自動認座號，已經在名單裡的先問
    const parsedNames = useMemo(() => parseNameList(rawInput), [rawInput]);
    // 看某一班時，別班的同名學生不算重複，還沒分班的要算（可能就是同一位）
    const unassignedStudents = useMemo(
        () => (hasManyClasses ? studentsInClass(students, UNASSIGNED, myClasses) : []),
        [students, myClasses, hasManyClasses]
    );
    const duplicateFlags = useMemo(
        () => findDuplicates(parsedNames, isRealClass ? [...classStudents, ...unassignedStudents] : students),
        [parsedNames, students, classStudents, unassignedStudents, isRealClass]
    );

    // 新加入的學生放在目前看的班級；只帶一個班就直接放那一班
    const targetClassId = isRealClass ? currentClassId : (myClasses.length === 1 ? myClasses[0].id : null);
    const withClass = (list) => (targetClassId ? list.map(s => ({ ...s, classId: targetClassId })) : list);

    const handleGenerateStudents = () => {
        if (parsedNames.length === 0) return;

        const submit = async (list, moving = []) => {
            const original = rawInput;
            setRawInput('');
            guideToSoon('student-list');
            if (moving.length > 0) moveToClass(moving.map(s => s.id), currentClassId);
            if (list.length === 0) return;
            try {
                await addStudents(withClass(list));
            } catch {
                // 名單放回輸入框，不用重打
                setRawInput(current => current || original);
                toast.error('名單沒有加入成功，已經放回輸入框，請再按一次「加入名單」');
            }
        };

        const fresh = parsedNames.filter((_, i) => !duplicateFlags[i]);
        const repeated = parsedNames.filter((_, i) => duplicateFlags[i]);
        if (repeated.length === 0) {
            submit(parsedNames);
            return;
        }
        // 名字已經在「還沒分班」裡：移過來就好，不要變成兩位
        const moving = isRealClass ? findSameStudents(repeated, unassignedStudents) : [];
        showChoice(
            `有 ${repeated.length} 位已經在名單裡`,
            `重複的是：${nameSummary(repeated)}${moving.length > 0 ? `。其中 ${moving.length} 位還沒分班，可以直接移到「${currentClassName}」` : ''}`,
            [
                ...(moving.length > 0 ? [{
                    label: fresh.length > 0
                        ? `把 ${moving.length} 位移過來，再加入新的 ${fresh.length} 位`
                        : `把 ${moving.length} 位移到「${currentClassName}」`,
                    onClick: () => submit(fresh, moving),
                }] : []),
                ...(fresh.length > 0 ? [{ label: `只加入新的 ${fresh.length} 位`, color: moving.length > 0 ? 'paper' : 'mint', onClick: () => submit(fresh) }] : []),
                { label: `是同名的學生，${parsedNames.length} 位都加入`, color: 'paper', onClick: () => submit(parsedNames) },
            ]
        );
    };

    // 產生座號
    const handleGenerateNumbers = () => {
        if (numberCount < 1) return;
        const numbers = [];
        for (let i = 1; i <= numberCount; i++) {
            const numStr = i < 10 ? `0${i}` : `${i}`;
            numbers.push(`${numStr}號`);
        }
        // 已經在框裡的座號不重複加（按兩次也不會變兩倍）
        setRawInput(prev => {
            const lines = prev.split('\n').map(line => line.trim()).filter(Boolean);
            const existing = new Set(lines);
            return [...lines, ...numbers.filter(n => !existing.has(n))].join('\n');
        });
    };

    // 雲端沒刪成功時，學生會放回名單，要告訴老師
    const reportDelete = async (deleting) => {
        if (await deleting === false) toast.error('刪除沒有成功，學生已經放回名單，請再試一次');
    };

    // 刪除全班（看某一班時只刪那一班，看全部時刪掉每一班）
    const handleResetList = () => {
        const written = classStudents.filter(hasRealComment).length;
        const detail = written > 0 ? `名單、標籤和 ${written} 則寫好的評語` : '名單和標籤';
        const who = currentClassId ? `「${currentClassName}」` : (hasManyClasses ? '每一班，總共 ' : '全部 ');
        const others = currentClassId && students.length > classStudents.length ? '其他班級不會動到。' : '';
        showConfirm(
            currentClassId ? `刪除「${currentClassName}」的學生` : (hasManyClasses ? '刪除所有班級的學生' : '刪除全班資料'),
            `會刪除${who}${classStudents.length} 位學生的${detail}，刪除後無法復原，需要留底請先下載。${others}`,
            () => {
                reportDelete(currentClassId ? deleteStudents(classStudents.map(s => s.id)) : resetStudents());
                closeDialog();
            }
        );
    };

    // 把學生移到某一班
    const handleMoveToClass = (ids, cls) => {
        moveToClass(ids, cls.id === UNASSIGNED ? null : cls.id);
        clearSelection();
        setIsMoveClassOpen(false);
        toast.success(cls.id === UNASSIGNED ? `${ids.length} 位改成還沒分班` : `已把 ${ids.length} 位放到「${cls.name}」`);
    };

    // 刪除已選
    const handleDeleteSelected = () => {
        if (visibleSelected.length === 0) return;
        const written = visibleSelected.filter(hasRealComment).length;
        const detail = written > 0 ? `標籤和 ${written} 則寫好的評語` : '標籤';
        showConfirm(
            `刪除 ${visibleSelected.length} 位學生`,
            `會刪除：${nameSummary(visibleSelected, 10)}。他們的${detail}也會一起刪除，刪除後無法復原。`,
            () => {
                reportDelete(deleteStudents(visibleSelected.map(s => s.id)));
                closeDialog();
            }
        );
    };

    // 刪除單一學生：已經挑過標籤或寫過內容的先問，避免誤觸
    const requestDeleteStudent = (studentId) => {
        const student = displayStudents.find(s => s.id === studentId);
        if (!student) return;
        const remove = viewingUser ? deleteViewingStudent : deleteStudent;
        const parts = [
            hasRealComment(student) && '評語',
            student.selectedTags.length > 0 && '標籤',
            student.manualTraits?.trim() && '補充內容',
        ].filter(Boolean);
        if (parts.length === 0) {
            reportDelete(remove(studentId));
            return;
        }
        showConfirm('刪除學生', `會刪除「${student.name}」和已經寫好的${parts.join('、')}，刪除後無法復原。`, () => {
            reportDelete(remove(studentId));
            closeDialog();
        });
    };

    // 成語會加給誰：從卡片打開的那一位 → 已勾選的學生 → 剛點過的那一位
    const idiomTargets = (() => {
        const focused = viewingUser ? viewingFocusedStudentId : focusedStudentId;
        if (sidebarStudentId) return displayStudents.filter(s => s.id === sidebarStudentId);
        if (checkedIds.size > 0) return displayStudents.filter(s => checkedIds.has(s.id));
        return displayStudents.filter(s => s.id === focused);
    })();

    // 點擊成語
    const handleIdiomClick = (idiom) => {
        if (idiomTargets.length === 0) {
            showAlert("請先點選某位學生的「標籤區」，或勾選學生，再點擊成語加入。");
            return;
        }
        const targetIds = idiomTargets.map(s => s.id);
        if (viewingUser) addTagToViewingStudents(targetIds, idiom);
        else addTagToStudents(targetIds, idiom);
    };

    // 切換成語分類
    const toggleCategory = (cat) => {
        setExpandedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
    };

    // 切換風格
    const toggleGlobalStyle = (styleId) => {
        const isSelected = globalStyles.includes(styleId);
        if (!isSelected && globalStyles.length >= 2) return;
        changeWritingPrefs({
            styles: isSelected ? globalStyles.filter(id => id !== styleId) : [...globalStyles, styleId],
        });
    };

    /**
     * 按下「全部生成」「生成已選」或快捷鍵：已經有寫好的評語就先問，不直接蓋掉
     */
    const requestBatchGenerate = (onlySelected = false) => {
        if (isGenerating || viewingUser) return;
        const targets = classStudents.filter(s => onlySelected ? visibleSelectedIds.has(s.id) : true);
        if (targets.length === 0) return;

        // 沒有金鑰一定失敗，直接帶去設定
        if (!hasApiKey()) {
            toast.info('要先設定 AI 金鑰才能產生評語');
            setIsApiKeyModalOpen(true);
            return;
        }

        const missing = targets.filter(s => !hasRealComment(s));
        const writtenCount = targets.length - missing.length;
        if (writtenCount === 0) {
            runBatchGenerate(targets);
            return;
        }

        const scope = onlySelected ? '選取的' : (!currentClassId && hasManyClasses ? '所有班級' : '全班');
        const historyNote = '重寫前會先把舊評語存進每位學生的「歷史」，之後可以還原。';
        const rewrite = {
            label: `${scope} ${targets.length} 位都重寫`,
            color: 'peach',
            onClick: () => runBatchGenerate(targets),
        };

        if (missing.length > 0) {
            showChoice(
                `有 ${writtenCount} 位已經寫好評語`,
                `要保留這些評語，只幫其他 ${missing.length} 位產生嗎？${historyNote}`,
                [{ label: `只產生還沒有的 ${missing.length} 位`, onClick: () => runBatchGenerate(missing) }, rewrite]
            );
        } else {
            showChoice(`${scope} ${targets.length} 位都有評語了`, `要全部重寫嗎？${historyNote}`, [rewrite]);
        }
    };

    /**
     * 批次生成評語（整合 Firebase 同步）
     * - 要重寫的學生，先把舊評語存進歷史；存不進去就不重寫，避免救不回來
     * - 按「停止」會立刻結束：已完成的保留，正在產生的那一位恢復原本的評語
     */
    const runBatchGenerate = async (targets) => {
        const total = targets.length;
        let stopped = false;
        const stopSignal = new Promise(resolve => {
            stopBatchRef.current = () => { stopped = true; resolve(STOPPED); };
        });
        const orStop = (promise) => Promise.race([promise, stopSignal]);
        const showComment = (id, comment) => setStudents(prev => prev.map(s =>
            s.id === id ? { ...s, comment } : s
        ));

        setIsGenerating(true);
        setProgress({ current: 0, total });

        let successCount = 0;
        let errorCount = 0;
        let fatalMessage = '';

        for (let i = 0; i < total && !stopped; i++) {
            const student = targets[i];
            const previousComment = student.comment || '';

            if (hasRealComment(student)) {
                try {
                    if (await orStop(historyService.add(student.id, previousComment, globalStyles)) === STOPPED) break;
                } catch (e) {
                    console.error('儲存歷史失敗，保留原本評語:', e);
                    errorCount++;
                    setProgress(prev => ({ ...prev, current: i + 1 }));
                    continue;
                }
            }

            // 清空當前評語（顯示產生中）
            showComment(student.id, '');

            const combinedTraits = [
                ...student.selectedTags,
                student.manualTraits
            ].filter(Boolean).join("、");

            const aiComment = await orStop(callGeminiAPI(student.name, combinedTraits, globalStyles, extraSettings));
            if (aiComment === STOPPED) {
                showComment(student.id, previousComment);
                break;
            }

            if (aiComment.includes("❌")) {
                errorCount++;
                // 失敗時保留原本的評語，不把錯誤訊息寫進雲端蓋掉老師之前的成果
                showComment(student.id, previousComment || aiComment);
                // 金鑰無效、額度用完：下一位一樣會失敗，直接停下來，不要白跑整班
                if (isFatalFailure(aiComment)) {
                    fatalMessage = aiComment.replace(/^❌\s*/, '');
                    break;
                }
            } else {
                successCount++;
                showComment(student.id, aiComment);
                await orStop(syncComment(student.id, aiComment));
            }

            setProgress(prev => ({ ...prev, current: i + 1 }));
        }

        stopBatchRef.current = null;
        setIsGenerating(false);
        setProgress({ current: 0, total: 0 });

        // 帶老師去看結果
        if (successCount > 0) guideToSoon('student-list');

        // Toast 通知 - 根據結果顯示不同類型
        const untouched = total - successCount - errorCount;
        if (fatalMessage) {
            const done = successCount > 0 ? `已完成 ${successCount} 位，` : '';
            toast.error(`${done}已暫停批次產生：${fatalMessage}`);
        } else if (stopped && untouched > 0) {
            const failedText = errorCount > 0 ? `，${errorCount} 位失敗` : '';
            toast.info(`已停止，完成 ${successCount} 位${failedText}，其他 ${untouched} 位沒有變動`);
        } else if (errorCount > 0 && successCount === 0) {
            // 全部失敗（多半是連線問題）
            toast.error(`生成失敗，請檢查網路後再試一次`);
        } else if (errorCount > 0) {
            // 部分失敗
            toast.warning(`完成 ${successCount} 位，${errorCount} 位失敗`);
        } else {
            // 全部成功
            toast.success(`✨ 已完成 ${total} 位學生的評語生成！`);
        }
    };

    // 下載處理（支援管理員檢視模式）
    const handleDownload = (format) => {
        const download = async (list) => {
            try {
                await downloadComments(list, format, viewingUser || currentClassId ? listName : '');
            } catch (error) {
                console.error('下載失敗:', error);
                toast.error('下載沒有成功，請確認網路後再試一次');
                return;
            }
            markExported();
            const missing = list.filter(s => !hasRealComment(s)).length;
            if (missing > 0) toast.warning(`已下載 ${list.length} 位，其中 ${missing} 位還沒有評語`, 5000);
            else toast.success(`已下載 ${list.length} 位的評語`);
        };

        const all = displayStudents.length;
        const shown = filteredStudents.length;
        if (shown === all) {
            download(displayStudents);
            return;
        }
        // 正在搜尋或篩選：先問要全部還是只要看到的，不要默默少人
        showChoice(
            '要下載哪些學生？',
            shown > 0
                ? `您正在搜尋或篩選，畫面上只有 ${shown} 位，名單裡總共有 ${all} 位。`
                : `您正在搜尋或篩選，畫面上沒有學生，名單裡總共有 ${all} 位。`,
            [
                { label: `全部 ${all} 位`, onClick: () => download(displayStudents) },
                ...(shown > 0 ? [{ label: `只要畫面上的 ${shown} 位`, color: 'paper', onClick: () => download(filteredStudents) }] : []),
            ]
        );
    };

    // ===== 引導教學 =====
    const markExported = () => {
        if (!guide.exported) updateGuide({ exported: true });
    };

    const openTour = () => {
        setIsSidebarOpen(false);
        if (guide.hidden) updateGuide({ hidden: false });
        setIsTourOpen(true);
    };

    const closeTour = () => {
        setIsTourOpen(false);
        updateGuide({ tourSeen: true });
    };

    const finishTour = () => {
        closeTour();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        // 看完導覽還沒有金鑰 → 直接打開設定，不用自己找按鈕（很多新老師停在這一步）
        if (!apiKeyConfigured) setIsApiKeyModalOpen(true);
    };

    // 第一次登入自動播放一次（等資料載完，畫面上的目標才找得到）
    useEffect(() => {
        if (!isGuideReady || isLoading || guide.tourSeen) return undefined;
        const timer = window.setTimeout(() => setIsTourOpen(true), 600);
        return () => window.clearTimeout(timer);
    }, [isGuideReady, isLoading, guide.tourSeen]);

    const hasComment = students.some(s => s.comment?.trim() && !s.comment.includes('❌'));
    const quickSteps = [
        {
            id: 'api-key',
            label: 'AI 金鑰',
            hint: '用個人 Gmail 申請免費的 AI 金鑰，設定一次就好，沒有金鑰不能產生評語。',
            done: apiKeyConfigured,
            action: () => setIsApiKeyModalOpen(true),
        },
        {
            id: 'names',
            label: '學生名單',
            hint: '在「學生名單」框裡一行打一位學生，按「加入名單」。',
            done: students.length > 0,
            action: () => guideTo('name-input', { focus: 'textarea' }),
        },
        {
            id: 'tags',
            label: '挑標籤',
            hint: '在學生卡片按「開啟成語庫」，挑幾個符合的特質。',
            done: students.some(s => s.selectedTags?.length > 0 || s.manualTraits?.trim()),
            // 不挑標籤也能產生評語；已經產生過就不再卡在這一步
            optional: hasComment,
            action: () => (guideTo('tag-button') || guideTo('name-input')),
        },
        {
            id: 'generate',
            label: '產生評語',
            hint: '選好語氣和字數，按「全部生成！」。',
            done: hasComment,
            action: () => guideTo('generate-actions'),
        },
        {
            id: 'export',
            label: '下載列印',
            hint: '看過內容後，按 TXT、CSV 或 XLSX 把評語帶走。',
            done: guide.exported,
            action: () => guideTo('export'),
        },
    ];

    /**
     * 換掉評語之前，先把舊的存進歷史。存不進去就回傳 false，呼叫的地方不要覆蓋
     */
    const backupComment = async (student) => {
        if (!hasRealComment(student)) return true;
        try {
            const saved = navigator.onLine && await withTimeout(
                historyService.add(student.id, student.comment, globalStyles).then(() => true), 8000, false
            );
            if (saved) return true;
        } catch (e) {
            console.error('儲存歷史失敗，保留原本評語:', e);
        }
        toast.error(`${student.name} 的舊評語沒有備份成功，先保留原本的，請確認網路後再試一次`);
        return false;
    };

    // 單一學生即時生成
    const handleSingleGenerate = async (studentId) => {
        const student = students.find(s => s.id === studentId);
        if (!student) return;

        // 沒有金鑰一定失敗，直接帶去設定
        if (!hasApiKey()) {
            toast.info('要先設定 AI 金鑰才能產生評語');
            setIsApiKeyModalOpen(true);
            return;
        }

        setIsGeneratingSingle(studentId);

        if (!await backupComment(student)) {
            setIsGeneratingSingle(null);
            return;
        }

        const combinedTraits = [
            ...student.selectedTags,
            student.manualTraits
        ].filter(Boolean).join("、");

        const aiComment = await callGeminiAPI(student.name, combinedTraits, globalStyles, extraSettings);

        // 失敗時保留原本的評語，錯誤訊息不寫進雲端
        const failed = aiComment.includes("❌");
        const nextComment = failed && hasRealComment(student) ? student.comment : aiComment;
        setStudents(prev => prev.map(s =>
            s.id === studentId ? { ...s, comment: nextComment } : s
        ));

        // 同步到 Firebase
        if (!failed) await syncComment(studentId, aiComment);

        setIsGeneratingSingle(null);

        // Toast 通知 - 根據結果顯示不同類型
        if (aiComment.includes("❌")) {
            toast.error(`${student.name}：${aiComment.replace("❌ ", "")}`);
        } else {
            toast.success(`✨ ${student.name} 的評語已生成！`);
        }
    };

    // 管理員查看模式下的單一學生即時生成
    const handleViewingSingleGenerate = async (studentId) => {
        if (!viewingUser) return;

        const student = viewingStudents.find(s => s.id === studentId);
        if (!student) return;

        setIsGeneratingSingle(studentId);

        const combinedTraits = [
            ...student.selectedTags,
            student.manualTraits
        ].filter(Boolean).join("、");

        const aiComment = await callGeminiAPI(student.name, combinedTraits, globalStyles, extraSettings);

        // 失敗時保留原本的評語，錯誤訊息不寫進老師的資料
        const failed = aiComment.includes("❌");
        const nextComment = failed && hasRealComment(student) ? student.comment : aiComment;
        setViewingStudents(prev => prev.map(s =>
            s.id === studentId ? { ...s, comment: nextComment } : s
        ));

        // 同步到 Firebase
        try {
            if (!failed) await studentService.updateByUserId(viewingUser.id, studentId, { comment: aiComment });
        } catch (error) {
            console.error('管理員同步評語失敗:', error);
        }

        setIsGeneratingSingle(null);

        // Toast 通知
        if (aiComment.includes("❌")) {
            toast.error(`${student.name}：${aiComment.replace("❌ ", "")}`);
        } else {
            toast.success(`✨ ${student.name} 的評語已生成！`);
        }
    };

    // 儲存評語為範本
    const handleSaveTemplate = async (student) => {
        try {
            await templateService.add({
                content: student.comment,
                studentName: student.name,
                tags: student.selectedTags,
                styles: globalStyles
            });
            toast.success("❤️ 評語已收藏到範本庫！");
        } catch (error) {
            console.error('儲存範本失敗:', error);
            toast.error('儲存範本失敗，請稍後再試');
        }
    };

    // 套用範本：換成這位學生的名字，舊評語先進歷史。回傳有沒有套用
    const handleApplyTemplate = async (studentId, template) => {
        const student = students.find(s => s.id === studentId);
        if (!student || !await backupComment(student)) return false;

        syncComment(studentId, personalizeComment(template.content, template.studentName, student.name));
        toast.success(hasRealComment(student)
            ? `已套用到 ${student.name}，原本的評語在「歷史」裡可以還原`
            : `已套用到 ${student.name}`);
        return true;
    };

    // 還原歷史版本。目前的評語如果還沒在歷史裡，先存一份
    const handleRestoreComment = async (comment, isCurrentKept) => {
        const student = students.find(s => s.id === historyStudent?.id);
        if (!student) return false;
        if (!isCurrentKept && !await backupComment(student)) return false;

        syncComment(student.id, comment);
        const kept = hasRealComment(student) ? '，剛才的版本也留在「歷史」裡' : '';
        toast.success(`已還原 ${student.name} 的評語${kept}`);
        return true;
    };

    // 調整評語（縮短/擴展/換說法）
    const handleAdjustComment = async (studentId, adjustType, tone) => {
        const student = students.find(s => s.id === studentId);
        if (!student || !student.comment) return;

        setAdjustingStudentId(studentId);

        if (!await backupComment(student)) {
            setAdjustingStudentId(null);
            return;
        }

        const adjustedComment = await adjustComment(student.comment, adjustType, tone);

        // 調整失敗就維持原本的評語，不把錯誤訊息寫進去
        if (!adjustedComment.includes("❌")) {
            setStudents(prev => prev.map(s =>
                s.id === studentId ? { ...s, comment: adjustedComment } : s
            ));
            await syncComment(studentId, adjustedComment);
        }

        setAdjustingStudentId(null);

        // Toast 通知
        if (adjustedComment.includes("❌")) {
            toast.error(`${student.name}：${adjustedComment.replace("❌ ", "")}`);
        } else {
            const typeLabels = { shorter: '精簡', detailed: '詳細', rephrase: '改寫' };
            toast.success(`✨ ${student.name} 的評語已${typeLabels[adjustType] || '調整'}！`);
        }
    };

    // 處理 Excel 匯入（失敗時丟出錯誤，由匯入視窗顯示）
    const handleImportStudents = async (newStudents, mode) => {
        await importStudents(withClass(newStudents), mode === 'replace' ? classStudents.map(s => s.id) : []);
        guideToSoon('student-list');
    };

    // 在「學生名單」區選了 Excel → 打開匯入視窗先預覽
    const [importFile, setImportFile] = useState(null);
    const openImportWith = (file) => {
        setImportFile(file);
        setIsImportExportOpen(true);
    };

    // Ctrl+S 和「再試一次」：真的存到雲端了才說存好了
    const saveAndReport = async () => {
        if (!navigator.onLine) {
            toast.warning('目前沒有網路，連上後會自動儲存，請先不要關閉網頁', 5000);
            return;
        }
        const result = await withTimeout(saveNow(), 8000, 'slow');
        if (result === 'slow') toast.warning('還在儲存，請先不要關閉網頁', 5000);
        else if (result) toast.success('已經存好了');
        else toast.error('還是沒有存到，請確認網路後再試一次，先不要關閉網頁');
    };

    // 登出前先存好，沒存到的話讓老師決定
    const handleLogout = async () => {
        if (saveState.pending === 0 && saveState.failed === 0) {
            onLogout();
            return;
        }
        if (navigator.onLine && await withTimeout(saveNow(), 5000, false)) {
            onLogout();
            return;
        }
        showChoice('有修改還沒存到雲端', '現在登出的話，剛才的修改會不見。可以先確認網路，等存好再登出。', [
            { label: '先不登出，再存一次', onClick: saveAndReport },
            { label: '還是要登出', color: 'peach', onClick: onLogout },
        ]);
    };

    // 全域搜尋 ref（給 ⌘K 用）
    const searchBarRef = React.useRef(null);

    // 鍵盤快捷鍵 (移至此處以確保依賴函數已定義)
    useEffect(() => {
        const handleKeyDown = (e) => {
            // Ctrl+S: 馬上存到雲端並回報結果
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                e.preventDefault();
                saveAndReport();
            }

            // Ctrl+G: 生成評語
            if ((e.ctrlKey || e.metaKey) && e.key === 'g') {
                e.preventDefault();
                if (isGenerating || isLayerOpen()) return;

                if (focusedStudentId) {
                    handleSingleGenerate(focusedStudentId);
                } else {
                    requestBatchGenerate(visibleSelectedIds.size > 0);
                }
            }

            // Ctrl+K / Cmd+K: 聚焦搜尋框
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (isLayerOpen()) return;
                searchBarRef.current?.focus();
                searchBarRef.current?.select();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isGenerating, focusedStudentId, visibleSelectedIds, handleSingleGenerate, requestBatchGenerate, saveAndReport]);

    return (
        <div className="min-h-screen max-w-full overflow-x-hidden text-[var(--ink)] font-sans flex flex-col relative pb-[calc(3.5rem+var(--dock,0px))] md:pb-[var(--dock,0px)]">{/* pb-14 給 < md 的 MobileTabBar 留空間 */}

            {/* 資料載入中 */}
            {isLoading && <DataLoading />}

            {/* 對話框 */}
            <Dialog dialog={dialog} closeDialog={closeDialog} />

            {/* 存檔狀態（儲存中／已儲存／沒存到） */}
            {!isLoading && <SaveStatus saveState={saveState} onRetry={saveAndReport} />}

            {/* 生成中載入層 */}
            {isGenerating && <LoadingOverlay progress={progress} onStop={() => stopBatchRef.current?.()} />}

            {/* Lazy Modal 區塊 - 使用 Suspense 包裹 */}
            <Suspense fallback={<LazyLoading />}>
                {/* 風格選擇 Modal */}
                <StyleModal
                    isOpen={isStyleModalOpen}
                    onClose={() => setIsStyleModalOpen(false)}
                    globalStyles={globalStyles}
                    toggleGlobalStyle={toggleGlobalStyle}
                />

                {/* API Key 設定 Modal */}
                <ApiKeyModal
                    isOpen={isApiKeyModalOpen}
                    onClose={() => {
                        setIsApiKeyModalOpen(false);
                        setApiKeyConfigured(hasApiKey());
                        // 剛設定好金鑰 → 帶到下一步
                        if (!apiKeyConfigured && hasApiKey() && students.length === 0) {
                            guideToSoon('name-input');
                        }
                    }}
                    currentUser={currentUser}
                />

                {/* 範本庫 Modal */}
                <TemplateModal
                    isOpen={isTemplateModalOpen}
                    onClose={() => setIsTemplateModalOpen(false)}
                    onApplyTemplate={handleApplyTemplate}
                    students={viewingUser ? [] : displayStudents}
                    defaultStudentId={focusedStudentId}
                />

                {/* 班級管理 Modal */}
                <ClassModal
                    isOpen={isClassModalOpen}
                    onClose={() => setIsClassModalOpen(false)}
                    currentClassId={currentClassId}
                    onSelectClass={selectClass}
                    currentUser={currentUser}
                    onViewUserStudents={handleViewUserStudents}
                    students={students}
                />

                {/* 把勾選的學生移到某一班 */}
                <MoveClassModal
                    isOpen={isMoveClassOpen}
                    onClose={() => setIsMoveClassOpen(false)}
                    students={visibleSelected}
                    classes={myClasses}
                    counts={classCounts}
                    onMove={(cls) => handleMoveToClass(visibleSelected.map(s => s.id), cls)}
                />

                {/* 歷史記錄 Modal */}
                <HistoryModal
                    isOpen={isHistoryModalOpen}
                    onClose={() => {
                        setIsHistoryModalOpen(false);
                        setHistoryStudent(null);
                    }}
                    student={historyStudent}
                    onRestore={handleRestoreComment}
                />

                {/* 管理員面板 */}
                <AdminPanel
                    isOpen={isAdminPanelOpen}
                    onClose={() => setIsAdminPanelOpen(false)}
                    currentUser={currentUser}
                />

                {/* Excel 匯入/匯出 */}
                <ImportExportModal
                    isOpen={isImportExportOpen}
                    onClose={() => {
                        setIsImportExportOpen(false);
                        setImportFile(null);
                    }}
                    initialFile={importFile}
                    students={displayStudents}
                    onImport={viewingUser ? null : handleImportStudents}
                    currentClassName={listName}
                />

                {/* 列印與 PDF 匯出 */}
                <PrintModal
                    isOpen={isPrintModalOpen}
                    onClose={() => setIsPrintModalOpen(false)}
                    students={displayStudents}
                    currentClassName={listName}
                />

                {/* 班級統計儀表板 */}
                <DashboardModal
                    isOpen={isDashboardOpen}
                    onClose={() => setIsDashboardOpen(false)}
                    students={displayStudents}
                    currentClassName={listName}
                />

                {/* 使用量儀表板（API 配額 / 30 天趨勢 / admin 全校排行）*/}
                <UsageDashboardModal
                    isOpen={isUsageDashboardOpen}
                    onClose={() => setIsUsageDashboardOpen(false)}
                    isAdmin={isAdmin}
                />

                {/* 學期評語報告 PDF（封面 + 學生名單 + 每生一頁 + 統計）*/}
                <SemesterReportModal
                    isOpen={isSemesterReportOpen}
                    onClose={() => setIsSemesterReportOpen(false)}
                    students={displayStudents}
                    currentClassName={listName}
                    currentUser={currentUser}
                />
            </Suspense>

            {/* 頁首 */}
            <Header
                isSidebarOpen={isSidebarOpen}
                setIsSidebarOpen={toggleSidebar}
                onOpenSettings={() => setIsApiKeyModalOpen(true)}
                onOpenTemplates={() => setIsTemplateModalOpen(true)}
                onOpenClasses={() => setIsClassModalOpen(true)}
                onOpenAdmin={() => setIsAdminPanelOpen(true)}
                onOpenImportExport={() => setIsImportExportOpen(true)}
                onOpenPrint={() => { setIsPrintModalOpen(true); markExported(); }}
                onOpenDashboard={() => setIsDashboardOpen(true)}
                onOpenUsageDashboard={() => setIsUsageDashboardOpen(true)}
                onOpenSemesterReport={() => { setIsSemesterReportOpen(true); markExported(); }}
                onOpenGuide={openTour}
                themePref={themePref}
                effectiveMode={effectiveMode}
                onSetTheme={setThemePref}
                onCycleTheme={cycleTheme}
                onLogout={handleLogout}
                hasApiKey={apiKeyConfigured}
                templateCount={templateCount}
                currentClassName={currentClassName}
                currentUser={currentUser}
                isAdmin={isAdmin}
                pendingCount={pendingCount}
            />

            <div className="flex flex-col flex-1 w-full mx-auto relative">

                {/* 快速上手步驟列 */}
                {isGuideReady && !isLoading && !guide.hidden && !viewingUser && (
                    <QuickStartBar
                        steps={quickSteps}
                        onReplayTour={openTour}
                        onHide={() => updateGuide({ hidden: true })}
                    />
                )}

                {/* 操作面板 */}
                <div className="px-3 pb-3 sm:px-6 sm:pb-6 pt-2 sm:pt-4 border-b-2 border-[var(--ink)] flex flex-col lg:flex-row gap-4 sm:gap-6 items-stretch" style={{ background: 'var(--paper-2)' }}>
                    <InputPanel
                        rawInput={rawInput}
                        setRawInput={setRawInput}
                        numberCount={numberCount}
                        setNumberCount={setNumberCount}
                        onGenerateStudents={handleGenerateStudents}
                        onGenerateNumbers={handleGenerateNumbers}
                        targetClassName={isRealClass && hasManyClasses && !viewingUser ? currentClassName : ''}
                        onClearInput={() => setRawInput('')}
                        onImportFile={openImportWith}
                        parsedNames={parsedNames}
                        duplicateCount={duplicateFlags.filter(Boolean).length}
                        isGenerating={isGenerating}
                    />

                    <GeneratePanel
                        students={displayStudents}
                        selectedIds={visibleSelectedIds}
                        isGenerating={isGenerating}
                        extraSettings={extraSettings}
                        onChangeSettings={changeWritingPrefs}
                        resetLabel={!currentClassId && hasManyClasses ? '刪除全部' : '刪除全班'}
                        onGenerateSelected={viewingUser ? () => { } : () => requestBatchGenerate(true)}
                        onGenerateAll={viewingUser ? () => { } : () => requestBatchGenerate(false)}
                        onDownload={handleDownload}
                        onDeleteSelected={viewingUser ? deleteViewingSelected : handleDeleteSelected}
                        onResetList={viewingUser ? () => { } : handleResetList}
                        isViewingMode={!!viewingUser}
                    />
                </div>

                {/* 表格區 */}
                <div className="flex-1 p-3 sm:p-6">

                    {/* 正在查看其他用戶學生的提示條 */}
                    {viewingUser && (
                        <div
                            className="mb-4 p-3 sm:p-4 b-ink r-card sh-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                            style={{ background: 'var(--sky-soft)' }}
                            role="status"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                {viewingUser.photoURL ? (
                                    <img
                                        src={viewingUser.photoURL}
                                        alt=""
                                        className="w-10 h-10 rounded-full border-2 border-[var(--ink)] shrink-0"
                                    />
                                ) : (
                                    <div
                                        className="w-10 h-10 rounded-full border-2 border-[var(--ink)] flex items-center justify-center text-ui-md font-black shrink-0"
                                        style={{ background: 'var(--honey)' }}
                                    >
                                        {(viewingUser.displayName || '?').charAt(0).toUpperCase()}
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <p className="font-bold text-ui-base sm:text-ui-md truncate text-[var(--ink)]">
                                        ✏️ 管理員模式：正在編輯 {viewingUser.displayName} 的學生資料
                                    </p>
                                    <p className="text-ui-xs text-[var(--ink-soft)] truncate font-mono">
                                        {viewingUser.email}
                                        {viewingUser.customSchoolName && ` · ${viewingUser.customSchoolName}`}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={handleBackToMyStudents}
                                style={{ background: 'var(--sky)' }}
                                className="b-ink sh-btn r-btn px-3.5 h-9 inline-flex items-center gap-1.5 text-ui-sm font-bold btn-press shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                            >
                                ← 返回我的學生
                            </button>
                        </div>
                    )}

                    {/* 搜尋與篩選列 */}
                    {!viewingUser && (
                        <SearchBar
                            ref={searchBarRef}
                            searchQuery={searchQuery}
                            setSearchQuery={setSearchQuery}
                            filters={searchFilters}
                            setFilters={setSearchFilters}
                            totalCount={displayStudents.length}
                            filteredCount={filteredStudents.length}
                        />
                    )}

                    {/* 風格設定顯示條 */}
                    <StyleBar
                        globalStyles={globalStyles}
                        onOpenStyleModal={() => setIsStyleModalOpen(true)}
                        isGenerating={isGenerating}
                    />

                    {/* 還有學生沒分班 */}
                    {isRealClass && !viewingUser && classStudents.length > 0 && unassignedStudents.length > 0 && (
                        <div className="mb-3 b-ink r-btn px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2" style={{ background: 'var(--lav-soft)' }}>
                            <span className="text-ui-md font-bold">還有 {unassignedStudents.length} 位學生沒分班</span>
                            <Btn size="sm" onClick={() => selectClass(UNASSIGNED)}>看這些學生</Btn>
                        </div>
                    )}

                    {/* 學生表格/卡片 */}
                    <div data-guide="student-list">
                    <StudentTable
                        students={filteredStudents}
                        selectedIds={visibleSelectedIds}
                        hiddenSelectedCount={checkedIds.size - visibleSelectedIds.size}
                        isFiltering={isFiltering}
                        onClearFilters={clearFilters}
                        isLoadFailed={isLoadFailed && !viewingUser}
                        emptyClass={currentClassId && !viewingUser && students.length > 0 ? {
                            id: currentClassId,
                            name: currentClassName,
                            unassignedCount: unassignedStudents.length,
                            onFill: () => handleMoveToClass(unassignedStudents.map(s => s.id), { id: currentClassId, name: currentClassName }),
                            onPick: () => selectClass(UNASSIGNED),
                            onShowAll: () => selectClass(null),
                        } : null}
                        focusedStudentId={viewingUser ? viewingFocusedStudentId : focusedStudentId}
                        isGenerating={isGenerating}
                        isGeneratingSingle={isGeneratingSingle}
                        onToggleSelection={viewingUser ? toggleViewingSelection : toggleSelection}
                        onToggleAllSelection={viewingUser ? toggleViewingAllSelection : toggleAllSelection}
                        onFocusStudent={viewingUser ? setViewingFocusedStudentId : setFocusedStudentId}
                        onOpenSidebar={openSidebarFor}
                        onRemoveTag={viewingUser ? removeViewingTag : removeTag}
                        onUpdateStudent={viewingUser ? updateViewingStudent : updateStudent}
                        onDeleteStudent={requestDeleteStudent}
                        onGenerateSingle={viewingUser ? handleViewingSingleGenerate : handleSingleGenerate}
                        onSaveTemplate={viewingUser ? () => { } : handleSaveTemplate}
                        onOpenHistory={viewingUser ? () => { } : (student) => {
                            setHistoryStudent(student);
                            setIsHistoryModalOpen(true);
                        }}
                        readOnly={false}
                        searchQuery={searchQuery}
                        onAdjustComment={viewingUser ? () => { } : handleAdjustComment}
                        adjustingStudentId={adjustingStudentId}
                    />
                    </div>
                </div>

                {/* 成語庫側邊欄 */}
                <IdiomSidebar
                    isOpen={isSidebarOpen}
                    onClose={() => toggleSidebar(false)}
                    targets={idiomTargets}
                    onRemoveTag={viewingUser ? removeViewingTag : removeTag}
                    expandedCategories={expandedCategories}
                    onToggleCategory={toggleCategory}
                    onIdiomClick={handleIdiomClick}
                    userId={currentUser?.uid}
                />
            </div>

            {/* 勾選後的動作列：捲到哪裡都按得到 */}
            {!viewingUser && !isGenerating && visibleSelected.length > 0 && (
                <SelectionBar
                    count={visibleSelected.length}
                    onGenerate={() => requestBatchGenerate(true)}
                    onMove={hasManyClasses ? () => setIsMoveClassOpen(true) : null}
                    onDelete={handleDeleteSelected}
                    onClear={clearSelection}
                />
            )}

            {/* 頁尾 */}
            <Footer />

            {/* 行動裝置底部 Tab Bar（< md 才渲染） */}
            <MobileTabBar
                isSidebarOpen={isSidebarOpen}
                setIsSidebarOpen={toggleSidebar}
                onOpenTemplates={() => setIsTemplateModalOpen(true)}
                onOpenDashboard={() => setIsDashboardOpen(true)}
                onOpenUsageDashboard={() => setIsUsageDashboardOpen(true)}
                onOpenSemesterReport={() => { setIsSemesterReportOpen(true); markExported(); }}
                onOpenClasses={() => setIsClassModalOpen(true)}
                onOpenImportExport={() => setIsImportExportOpen(true)}
                onOpenPrint={() => { setIsPrintModalOpen(true); markExported(); }}
                onOpenSettings={() => setIsApiKeyModalOpen(true)}
                onOpenAdmin={() => setIsAdminPanelOpen(true)}
                isAdmin={isAdmin}
                hasApiKey={apiKeyConfigured}
                templateCount={templateCount}
                pendingCount={pendingCount}
            />

            {/* 教學導覽 */}
            {isTourOpen && (
                <GuidedTour
                    steps={buildTourSteps({ hasApiKey: apiKeyConfigured })}
                    onFinish={finishTour}
                    onSkip={closeTour}
                    finishLabel={apiKeyConfigured ? '開始使用' : '去設定金鑰'}
                />
            )}

            {/* PWA 安裝提示 */}
            <InstallPrompt />
        </div>
    );
};

export default App;
