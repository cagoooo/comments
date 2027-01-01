/**
 * 分班用的純函式（不碰 Firebase，可直接用 node 測）
 *
 * 學生的班級存在 student.classId。以前加入的學生沒有這個欄位，不自動改寫，
 * 先算在「還沒分班」，由老師決定要放哪一班。
 */

/** 目前看的是「還沒分班」的學生 */
export const UNASSIGNED = 'unassigned';

/** 老師自己填的學校沒有編號，用「縣市_校名」辨認 */
export const schoolIdOf = (user) =>
    (user?.customSchoolName ? `${user.customSchoolCity || ''}_${user.customSchoolName}`.trim() : null);

/** 這位老師可以用的班級：管理員看全部，其他人只看被指派、而且是同一所學校的 */
export const classesFor = (user, classes, isAdmin) => {
    if (isAdmin) return classes;
    const assigned = user?.assignedClasses || [];
    const mySchool = schoolIdOf(user);
    return classes.filter((cls) => assigned.includes(cls.id)
        && !(cls.schoolId && mySchool && cls.schoolId !== mySchool));
};

/**
 * 學生在哪一班，沒分班回傳 null（班級被刪掉、或老師已經不帶那一班也算沒分班）
 * 只有一個班的話，全部學生就是那一班，不用另外分
 */
export const classIdOf = (student, classes) => {
    if (classes.length === 1) return classes[0].id;
    return classes.some((cls) => cls.id === student.classId) ? student.classId : null;
};

/** 上次選的班級可能已經不在了，找不到就回到「全部學生」 */
export const resolveClassView = (savedId, classes) => {
    const cls = classes.find((c) => c.id === savedId);
    if (cls) return { id: cls.id, name: cls.name };
    if (savedId === UNASSIGNED && classes.length > 1) return { id: UNASSIGNED, name: '還沒分班' };
    return { id: null, name: '全部學生' };
};

/** 某個班級（或「還沒分班」）的學生；viewId 是 null 就是全部 */
export const studentsInClass = (students, viewId, classes) => {
    if (!viewId) return students;
    const wanted = viewId === UNASSIGNED ? null : viewId;
    return students.filter((student) => classIdOf(student, classes) === wanted);
};

/** 每一班有幾位：{ [classId]: 人數, unassigned: 人數 } */
export const countByClass = (students, classes) => {
    const counts = { [UNASSIGNED]: 0 };
    classes.forEach((cls) => { counts[cls.id] = 0; });
    students.forEach((student) => { counts[classIdOf(student, classes) ?? UNASSIGNED] += 1; });
    return counts;
};
