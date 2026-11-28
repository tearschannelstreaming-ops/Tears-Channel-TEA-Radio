import React, { useState } from 'react';
import {
  History,
  Save,
  RotateCcw,
  Trash2,
  Edit3,
  Check,
  X,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  BroadcastDay,
  DAYS,
  HOURS,
  WeeklyScheduleMap,
  analyzeDayScheduleConflicts,
  formatTotalRuntime,
} from './PlaylistScheduler';

export interface PlaylistScheduleSnapshot {
  id: string;
  name: string;
  note?: string;
  trigger: 'manual' | 'auto-backup';
  sourceDay: BroadcastDay;
  createdAtIso: string;
  createdAtLabel: string;
  schedule: WeeklyScheduleMap;
}

export const VERSION_HISTORY_STORAGE_KEY = 'tears_playlist_version_history_v1';

export function cloneWeeklySchedule(schedule: WeeklyScheduleMap): WeeklyScheduleMap {
  return JSON.parse(JSON.stringify(schedule)) as WeeklyScheduleMap;
}

export function summarizeWeeklySchedule(schedule: WeeklyScheduleMap, day: BroadcastDay) {
  let totalProgramsWeek = 0;
  let totalConflictSlotsWeek = 0;
  let conflictDaysCount = 0;

  for (const d of DAYS) {
    const slots = schedule[d]?.slots || {};
    for (const hr of HOURS) {
      totalProgramsWeek += (slots[hr] || []).length;
    }
    const analysis = analyzeDayScheduleConflicts(slots);
    if (analysis.conflictHours.length > 0 || analysis.exceeds24hTotal) {
      conflictDaysCount++;
      totalConflictSlotsWeek += analysis.conflictHours.length;
    }
  }

  const daySlots = schedule[day]?.slots || {};
  const dayAnalysis = analyzeDayScheduleConflicts(daySlots);
  const dayPrograms = Object.values(daySlots).reduce((acc, arr) => acc + arr.length, 0);

  return {
    totalProgramsWeek,
    totalConflictSlotsWeek,
    conflictDaysCount,
    dayPrograms,
    dayRuntimeSeconds: dayAnalysis.totalSeconds,
    dayHasConflict: dayAnalysis.conflictHours.length > 0 || dayAnalysis.exceeds24hTotal,
  };
}

export function createSnapshotRecord(
  schedule: WeeklyScheduleMap,
  name: string,
  sourceDay: BroadcastDay,
  trigger: 'manual' | 'auto-backup',
  note?: string
): PlaylistScheduleSnapshot {
  const now = new Date();
  return {
    id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `${sourceDay} Lineup Snapshot`,
    note: note?.trim() || undefined,
    trigger,
    sourceDay,
    createdAtIso: now.toISOString(),
    createdAtLabel: now.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    schedule: cloneWeeklySchedule(schedule),
  };
}

interface PlaylistVersionHistorySidebarProps {
  versions: PlaylistScheduleSnapshot[];
  currentSchedule: WeeklyScheduleMap;
  selectedDay: BroadcastDay;
  activeVersionId: string | null;
  onSaveVersion: (name: string, note?: string) => void;
  onRestoreVersion: (snapshot: PlaylistScheduleSnapshot, scope: 'week' | 'day') => void;
  onRenameVersion: (id: string, nextName: string) => void;
  onDeleteVersion: (id: string) => void;
  onClose: () => void;
}

export const PlaylistVersionHistorySidebar: React.FC<PlaylistVersionHistorySidebarProps> = ({
  versions,
  currentSchedule,
  selectedDay,
  activeVersionId,
  onSaveVersion,
  onRestoreVersion,
  onRenameVersion,
  onDeleteVersion,
  onClose,
}) => {
  const [draftName, setDraftName] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'manual' | 'safe'>('all');

  const currentSummary = summarizeWeeklySchedule(currentSchedule, selectedDay);

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = draftName.trim() || `${selectedDay} Schedule v${versions.length + 1}`;
    onSaveVersion(label, draftNote.trim() || undefined);
    setDraftName('');
    setDraftNote('');
  };

  const startRename = (snap: PlaylistScheduleSnapshot) => {
    setEditingId(snap.id);
    setEditNameValue(snap.name);
  };

  const commitRename = (id: string) => {
    if (editNameValue.trim()) {
      onRenameVersion(id, editNameValue.trim());
    }
    setEditingId(null);
    setEditNameValue('');
  };

  const filteredVersions = versions.filter((snap) => {
    if (filterType === 'manual') return snap.trigger === 'manual';
    if (filterType === 'safe') {
      const s = summarizeWeeklySchedule(snap.schedule, selectedDay);
      return s.conflictDaysCount === 0;
    }
    return true;
  });

  return (
    <aside
      aria-label="Playlist Version History"
      className="rounded-xl bg-slate-950 border border-slate-800 flex flex-col xl:sticky xl:top-4 max-h-[760px] overflow-hidden"
    >
      {/* Sidebar Header */}
      <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/60 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
            <History className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">Version History</span>
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
            {versions.length} saved · Instant rollback
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Collapse Version History sidebar"
          aria-label="Close Version History"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Save Current Configuration Form */}
      <form
        onSubmit={handleSaveSubmit}
        className="p-3.5 border-b border-slate-800 space-y-2.5 bg-slate-900/30 shrink-0"
      >
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-medium text-slate-300">Save Current Schedule</span>
          <span className="font-mono tabular-nums">
            {currentSummary.dayPrograms} on {selectedDay.slice(0, 3)}
          </span>
        </div>

        <input
          type="text"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          placeholder={`e.g. ${selectedDay} Prime Clean v${versions.length + 1}`}
          aria-label="Version name"
          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
        />

        <input
          type="text"
          value={draftNote}
          onChange={(e) => setDraftNote(e.target.value)}
          placeholder="Optional note (e.g. Before weekend ad changes)"
          aria-label="Version note"
          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400"
        />

        <button
          type="submit"
          className="w-full px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Snapshot</span>
        </button>
      </form>

      {/* Filter Segmented Bar */}
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center gap-1 bg-slate-950 shrink-0">
        {(
          [
            { id: 'all', label: `All (${versions.length})` },
            { id: 'safe', label: 'Conflict-Free' },
            { id: 'manual', label: 'Named' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`flex-1 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
              filterType === tab.id
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Saved Versions Timeline List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
        {filteredVersions.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <Clock className="w-6 h-6 text-slate-600 mx-auto" />
            <div className="text-xs font-semibold text-slate-300">No snapshots match this filter</div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Save a named checkpoint above before making major edits, or automatic backups will appear before bulk
              operations.
            </p>
          </div>
        ) : (
          filteredVersions.map((snap) => {
            const summary = summarizeWeeklySchedule(snap.schedule, selectedDay);
            const isEditing = editingId === snap.id;
            const isActiveRestored = activeVersionId === snap.id;
            const programDelta = summary.dayPrograms - currentSummary.dayPrograms;

            return (
              <div
                key={snap.id}
                className={`p-3.5 space-y-2.5 transition-colors ${
                  isActiveRestored ? 'bg-[#1b5fa8]/15' : 'hover:bg-slate-900/50'
                }`}
              >
                {/* Title & Inline Rename */}
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editNameValue}
                      onChange={(e) => setEditNameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(snap.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-amber-400 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(snap.id)}
                      aria-label="Save name"
                      className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white leading-snug break-words">
                        {snap.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                        <span>{snap.createdAtLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            snap.trigger === 'auto-backup' ? 'text-cyan-300' : 'text-amber-300'
                          }
                        >
                          {snap.trigger === 'auto-backup' ? 'Auto Backup' : 'Named Save'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startRename(snap)}
                        title="Rename snapshot"
                        aria-label={`Rename ${snap.name}`}
                        className="p-1 rounded text-slate-500 hover:text-white hover:bg-slate-800 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVersion(snap.id)}
                        title="Delete snapshot"
                        aria-label={`Delete ${snap.name}`}
                        className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {snap.note && (
                  <p className="text-[11px] text-slate-400 leading-snug">{snap.note}</p>
                )}

                {/* Health & Diff Readout */}
                <div className="space-y-1 text-[11px] font-mono tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    {summary.conflictDaysCount === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Conflict-Free</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{summary.totalConflictSlotsWeek} conflict(s)</span>
                      </span>
                    )}

                    {isActiveRestored && (
                      <span className="inline-flex items-center gap-1 text-cyan-300">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Active</span>
                      </span>
                    )}
                  </div>

                  <div className="text-slate-400">
                    {selectedDay.slice(0, 3)}: {summary.dayPrograms} shows ({formatTotalRuntime(summary.dayRuntimeSeconds)})
                    {programDelta !== 0 && (
                      <span className="text-slate-500">
                        {' '}
                        · {programDelta > 0 ? `+${programDelta}` : programDelta} vs live
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500">
                    Week total: {summary.totalProgramsWeek} scheduled program(s)
                  </div>
                </div>

                {/* Rollback Action Buttons */}
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onRestoreVersion(snap, 'day')}
                    className="px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 text-cyan-400 shrink-0" />
                    <span>Restore {selectedDay.slice(0, 3)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRestoreVersion(snap, 'week')}
                    className="px-2 py-1.5 rounded-md bg-[#1b5fa8] hover:bg-[#2370c2] text-white text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span>Restore Week</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
