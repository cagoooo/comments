import React from 'react';
import { ArrowRight, School } from 'lucide-react';
import ModalShell from './ui/ModalShell';
import { Btn } from './atoms';
import { UNASSIGNED } from '../utils/classes';

/** 選要把勾選的學生移到哪一班 */
const MoveClassModal = ({ isOpen, onClose, students, classes, counts, onMove }) => {
    const names = students.slice(0, 5).map(s => s.name).join('、');

    return (
        <ModalShell
            open={isOpen}
            onClose={onClose}
            width={480}
            tapeColor="lav"
            icon={<School size={18} strokeWidth={1.8} />}
            title={`${students.length} 位要放到哪一班？`}
            subtitle={students.length > 5 ? `${names} 等 ${students.length} 位` : names}
            footer={
                <div className="flex justify-end">
                    <Btn variant="outline" onClick={onClose}>取消</Btn>
                </div>
            }
        >
            <div className="px-5 sm:px-7 py-4 space-y-2.5">
                {[...classes, { id: UNASSIGNED, name: '先不分班' }].map(cls => (
                    <button
                        key={cls.id}
                        type="button"
                        onClick={() => onMove(cls)}
                        className="w-full min-h-[3.25rem] px-4 py-2 b-ink sh-sm r-btn bg-white flex items-center gap-3 text-left btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-honey-soft"
                    >
                        <span className="font-black text-ui-lg text-[var(--ink)] min-w-0 leading-tight [overflow-wrap:anywhere]">{cls.name}</span>
                        <span className="ml-auto shrink-0 text-ui-base font-bold text-[var(--ink-soft)]">目前 {counts[cls.id] ?? 0} 位</span>
                        <ArrowRight size={18} strokeWidth={2} className="shrink-0 text-[var(--ink-soft)]" aria-hidden="true" />
                    </button>
                ))}
            </div>
        </ModalShell>
    );
};

export default MoveClassModal;
