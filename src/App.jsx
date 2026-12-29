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
import { useStudents } from './hooks/useStudents';
import { useTheme } from './hooks/useTheme';
import { useGuide } from './hooks/useGuide';
import { guideTo, guideToSoon } from './utils/guide';
import { withSeatNumbers } from './utils/studentData';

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
import QuickStartBar from './components/guide/QuickStartBar';
import GuidedTour from './components/guide/GuidedTour';
import { buildTourSteps } from './components/guide/tourSteps';

// Lazy Components (Modal 元件 - 動態載入)
const StyleModal = lazy(() => import('./components/StyleModal'));
const ApiKeyModal = lazy(() => import('./components/ApiKeyModal'));
const TemplateModal = lazy(() => import('./components/TemplateModal'));
const ClassModal = lazy(() => import('./components/ClassModal'));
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
        generateStudents,
        importStudents,
        updateStudent,
        deleteStudent,
        deleteSelected,
        resetStudents,
        toggleSelection,
        toggleAllSelection,
        addTagToStudents,
        removeTag,
        syncComment
    } = useStudents(currentUser?.uid);

    // --- 引導教學（要放在 useStudents 後面，settings 需要先有使用者 ID） ---
    const { state: guide, isReady: isGuideReady, update: updateGuide } = useGuide(currentUser?.uid);
    const [isTourOpen, setIsTourOpen] = useState(false);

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
    const [globalStyles, setGlobalStyles] = useState(['qualitative']);
    const [isStyleModalOpen, setIsStyleModalOpen] = useState(false);

    // API Key 設定
    const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
    const [apiKeyConfigured, setApiKeyConfigured] = useState(hasApiKey());

    // 額外條件設定
    const [extraSettings, setExtraSettings] = useState({
        tone: 'normal',
        wordCount: 80
    });

    // 單一學生生成狀態
    const [isGeneratingSingle, setIsGeneratingSingle] = useState(null);

    // 評語調整狀態
    const [adjustingStudentId, setAdjustingStudentId] = useState(null);

    // 範本庫
    const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
    const [templateCount, setTemplateCount] = useState(0);

    // 班級管理
    const [isClassModalOpen, setIsClassModalOpen] = useState(false);
    const [currentClassId, setCurrentClassId] = useState(null);
    const [currentClassName, setCurrentClassName] = useState('全部學生');
    const [classes, setClasses] = useState([]);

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

    // 顯示用名單（帶座號）：畫面、匯出、列印、報告都用這份
    const displayStudents = useMemo(
        () => withSeatNumbers(viewingUser ? viewingStudents : students),
        [students, viewingStudents, viewingUser]
    );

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
            // 更新當前班級名稱
            if (currentClassId) {
                const cls = data.find(c => c.id === currentClassId);
                setCurrentClassName(cls ? cls.name : '全部學生');
            }
        });
        return () => unsubscribe();
    }, [currentClassId]);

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
    const toggleViewingAllSelection = () => {
        if (viewingSelectedIds.size === viewingStudents.length && viewingStudents.length > 0) {
            setViewingSelectedIds(new Set());
        } else {
            setViewingSelectedIds(new Set(viewingStudents.map(s => s.id)));
        }
    };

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

    // 產生學生名單
    const handleGenerateStudents = () => {
        if (!rawInput.trim()) return;
        generateStudents(rawInput);
        setRawInput("");
        guideToSoon('student-list');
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

    // 刪除全班
    const handleResetList = () => {
        const written = students.filter(hasRealComment).length;
        const detail = written > 0 ? `名單、標籤和 ${written} 則寫好的評語` : '名單和標籤';
        showConfirm("刪除全班資料", `會刪除全部 ${students.length} 位學生的${detail}，刪除後無法復原，需要留底請先下載。`, () => {
            resetStudents();
            closeDialog();
        });
    };

    // 刪除已選
    const handleDeleteSelected = () => {
        if (selectedIds.size === 0) return;
        showConfirm("刪除確認", `確定要刪除選取的 ${selectedIds.size} 位學生資料嗎？`, () => {
            deleteSelected();
            closeDialog();
        });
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
            remove(studentId);
            return;
        }
        showConfirm('刪除學生', `會刪除「${student.name}」和已經寫好的${parts.join('、')}，刪除後無法復原。`, () => {
            remove(studentId);
            closeDialog();
        });
    };

    // 成語會加給誰：從卡片打開的那一位 → 已勾選的學生 → 剛點過的那一位
    const idiomTargets = (() => {
        const checked = viewingUser ? viewingSelectedIds : selectedIds;
        const focused = viewingUser ? viewingFocusedStudentId : focusedStudentId;
        if (sidebarStudentId) return displayStudents.filter(s => s.id === sidebarStudentId);
        if (checked.size > 0) return displayStudents.filter(s => checked.has(s.id));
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
        setGlobalStyles(prevStyles => {
            const isSelected = prevStyles.includes(styleId);
            if (isSelected) {
                return prevStyles.filter(id => id !== styleId);
            } else {
                if (prevStyles.length >= 2) return prevStyles;
                return [...prevStyles, styleId];
            }
        });
    };

    /**
     * 按下「全部生成」「生成已選」或快捷鍵：已經有寫好的評語就先問，不直接蓋掉
     */
    const requestBatchGenerate = (onlySelected = false) => {
        if (isGenerating || viewingUser) return;
        const targets = students.filter(s => onlySelected ? selectedIds.has(s.id) : true);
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

        const scope = onlySelected ? '選取的' : '全班';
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
        // 使用 filteredStudents 以支援管理員查看其他用戶學生時的匯出
        downloadComments(filteredStudents, format);
        markExported();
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

        // 先儲存舊評語到歷史（如果有的話）
        if (student.comment && !student.comment.includes("❌")) {
            try {
                await historyService.add(studentId, student.comment, globalStyles);
            } catch (e) {
                console.error('儲存歷史失敗:', e);
            }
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

    // 套用範本到當前聚焦的學生
    const handleApplyTemplate = (content) => {
        if (focusedStudentId) {
            updateStudent(focusedStudentId, 'comment', content);
            syncComment(focusedStudentId, content);
        }
    };

    // 調整評語（縮短/擴展/換說法）
    const handleAdjustComment = async (studentId, adjustType, tone) => {
        const student = students.find(s => s.id === studentId);
        if (!student || !student.comment) return;

        setAdjustingStudentId(studentId);

        // 先儲存舊評語到歷史
        if (!student.comment.includes("❌")) {
            try {
                await historyService.add(studentId, student.comment, globalStyles);
            } catch (e) {
                console.error('儲存歷史失敗:', e);
            }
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
        await importStudents(newStudents, mode);
        guideToSoon('student-list');
    };

    // 全域搜尋 ref（給 ⌘K 用）
    const searchBarRef = React.useRef(null);

    // 鍵盤快捷鍵 (移至此處以確保依賴函數已定義)
    useEffect(() => {
        const handleKeyDown = (e) => {
            // Ctrl+S: 儲存 (顯示提示，因為是自動儲存)
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                e.preventDefault();
                toast.success("💾 系統已自動儲存您的變更");
            }

            // Ctrl+G: 生成評語
            if ((e.ctrlKey || e.metaKey) && e.key === 'g') {
                e.preventDefault();
                if (isGenerating || dialog.isOpen) return;

                if (focusedStudentId) {
                    handleSingleGenerate(focusedStudentId);
                } else {
                    const hasSelection = selectedIds.size > 0;
                    requestBatchGenerate(hasSelection);
                }
            }

            // Ctrl+K / Cmd+K: 聚焦搜尋框
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                searchBarRef.current?.focus();
                searchBarRef.current?.select();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isGenerating, focusedStudentId, selectedIds, dialog.isOpen, handleSingleGenerate, requestBatchGenerate]);

    return (
        <div className="min-h-screen max-w-full overflow-x-hidden text-[var(--ink)] font-sans flex flex-col relative pb-20 md:pb-0">{/* pb-20 給 < md 的 MobileTabBar 留空間 */}

            {/* 資料載入中 */}
            {isLoading && <DataLoading />}

            {/* 對話框 */}
            <Dialog dialog={dialog} closeDialog={closeDialog} />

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
                />

                {/* 班級管理 Modal */}
                <ClassModal
                    isOpen={isClassModalOpen}
                    onClose={() => setIsClassModalOpen(false)}
                    currentClassId={currentClassId}
                    onSelectClass={(classId) => {
                        setCurrentClassId(classId);
                        if (!classId) {
                            setCurrentClassName('全部學生');
                        }
                        // 切換班級時清除正在查看的用戶
                        setViewingUser(null);
                    }}
                    currentUser={currentUser}
                    onViewUserStudents={handleViewUserStudents}
                />

                {/* 歷史記錄 Modal */}
                <HistoryModal
                    isOpen={isHistoryModalOpen}
                    onClose={() => {
                        setIsHistoryModalOpen(false);
                        setHistoryStudent(null);
                    }}
                    student={historyStudent}
                    onRestore={(comment) => {
                        if (historyStudent) {
                            updateStudent(historyStudent.id, 'comment', comment);
                            syncComment(historyStudent.id, comment);
                        }
                    }}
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
                    onClose={() => setIsImportExportOpen(false)}
                    students={displayStudents}
                    onImport={viewingUser ? null : handleImportStudents}
                    currentClassName={viewingUser ? `${viewingUser.displayName} 的學生` : currentClassName}
                />

                {/* 列印與 PDF 匯出 */}
                <PrintModal
                    isOpen={isPrintModalOpen}
                    onClose={() => setIsPrintModalOpen(false)}
                    students={displayStudents}
                    currentClassName={viewingUser ? `${viewingUser.displayName} 的學生` : currentClassName}
                />

                {/* 班級統計儀表板 */}
                <DashboardModal
                    isOpen={isDashboardOpen}
                    onClose={() => setIsDashboardOpen(false)}
                    students={displayStudents}
                    currentClassName={viewingUser ? `${viewingUser.displayName} 的學生` : currentClassName}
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
                    currentClassName={viewingUser ? `${viewingUser.displayName} 的學生` : currentClassName}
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
                onLogout={onLogout}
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
                        onClearInput={() => setRawInput('')}
                        isGenerating={isGenerating}
                    />

                    <GeneratePanel
                        students={filteredStudents}
                        selectedIds={viewingUser ? viewingSelectedIds : selectedIds}
                        isGenerating={isGenerating}
                        extraSettings={extraSettings}
                        setExtraSettings={setExtraSettings}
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
                            totalCount={students.length}
                            filteredCount={filteredStudents.length}
                        />
                    )}

                    {/* 風格設定顯示條 */}
                    <StyleBar
                        globalStyles={globalStyles}
                        onOpenStyleModal={() => setIsStyleModalOpen(true)}
                        isGenerating={isGenerating}
                    />

                    {/* 學生表格/卡片 */}
                    <div data-guide="student-list">
                    <StudentTable
                        students={filteredStudents}
                        selectedIds={viewingUser ? viewingSelectedIds : selectedIds}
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
