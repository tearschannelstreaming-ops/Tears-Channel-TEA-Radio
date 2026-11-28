import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  FileJson,
  FileText,
  Users,
  ShieldCheck,
  Copy,
  Check,
  Clock,
  AlertTriangle,
  Share2,
} from 'lucide-react';
import {
  BroadcastDay,
  DAYS,
  WeeklyScheduleMap,
  formatTotalRuntime,
} from './PlaylistScheduler';
import {
  ScheduleExportOptions,
  buildDefaultRoomCode,
  buildGroupWatchJoinUrl,
  buildTearSafeSocialPostText,
  buildVerificationFingerprint,
  downloadScheduleJson,
  downloadSchedulePdf,
  evaluateDayScheduleForExport,
  loadPersistedWeeklySchedule,
} from '../utils/scheduleExporter';

interface ScheduleExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDay?: BroadcastDay;
  weeklyScheduleOverride?: WeeklyScheduleMap;
  onNotify: (msg: string) => void;
}

export const ScheduleExportModal: React.FC<ScheduleExportModalProps> = ({
  isOpen,
  onClose,
  initialDay,
  weeklyScheduleOverride,
  onNotify,
}) => {
  const todayDay: BroadcastDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';
  const [selectedDay, setSelectedDay] = useState<BroadcastDay>(initialDay || todayDay);
  const [includeTearSafeGroupWatch, setIncludeTearSafeGroupWatch] = useState(true);
  const [clearedOnlyExport, setClearedOnlyExport] = useState(true);
  const [groupWatchRoomCode, setGroupWatchRoomCode] = useState(() =>
    buildDefaultRoomCode(initialDay || todayDay)
  );
  const [groupWatchTitle, setGroupWatchTitle] = useState(
    `T.E.A.R.S. Channel ${initialDay || todayDay} Group Watch Party`
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [copiedSocial, setCopiedSocial] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialDay) {
      setSelectedDay(initialDay);
      setGroupWatchRoomCode(buildDefaultRoomCode(initialDay));
      setGroupWatchTitle(`T.E.A.R.S. Channel ${initialDay} Group Watch Party`);
    }
  }, [isOpen, initialDay]);

  const scheduleSource = useMemo(() => {
    if (weeklyScheduleOverride) return weeklyScheduleOverride;
    return loadPersistedWeeklySchedule();
  }, [weeklyScheduleOverride, isOpen]);

  const dayObj = scheduleSource?.[selectedDay] || { status: 'SCHEDULED', slots: {} };

  const exportOptions: ScheduleExportOptions = useMemo(
    () => ({
      day: selectedDay,
      status: dayObj.status || 'SCHEDULED',
      slots: dayObj.slots || {},
      includeTearSafeGroupWatch,
      groupWatchRoomCode,
      groupWatchTitle,
      clearedOnlyExport,
    }),
    [
      selectedDay,
      dayObj,
      includeTearSafeGroupWatch,
      groupWatchRoomCode,
      groupWatchTitle,
      clearedOnlyExport,
    ]
  );

  const summary = useMemo(() => evaluateDayScheduleForExport(exportOptions), [exportOptions]);
  const verificationId = useMemo(
    () => buildVerificationFingerprint(selectedDay, dayObj.slots || {}, new Date().toISOString()),
    [selectedDay, dayObj]
  );
  const joinUrl = useMemo(
    () => buildGroupWatchJoinUrl(selectedDay, groupWatchRoomCode),
    [selectedDay, groupWatchRoomCode]
  );

  useEffect(() => {
    if (!isOpen || !includeTearSafeGroupWatch) return;
    let active = true;
    QRCode.toDataURL(joinUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#0a1222', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrPreviewUrl(url);
      })
      .catch(() => {
        if (active) setQrPreviewUrl(null);
      });
    return () => {
      active = false;
    };
  }, [isOpen, includeTearSafeGroupWatch, joinUrl]);

  if (!isOpen) return null;

  const handleDayChange = (day: BroadcastDay) => {
    setSelectedDay(day);
    setGroupWatchRoomCode(buildDefaultRoomCode(day));
    setGroupWatchTitle(`T.E.A.R.S. Channel ${day} Group Watch Party`);
  };

  const handleExportJson = () => {
    const result = downloadScheduleJson(exportOptions);
    onNotify(
      `Exported ${selectedDay} 24-hour schedule JSON (${result.filename}) · Verification ID ${result.verificationId}.`
    );
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const result = await downloadSchedulePdf(exportOptions);
      onNotify(
        `Exported ${selectedDay} 24-hour schedule PDF (${result.filename}) with broadcast verification${
          includeTearSafeGroupWatch ? ' & TEARSAFE Group-Watch QR' : ''
        }.`
      );
    } catch {
      onNotify('Could not generate the PDF file. Try exporting as JSON instead.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCopyTearSafePost = () => {
    const text = buildTearSafeSocialPostText(exportOptions);
    navigator.clipboard?.writeText(text);
    setCopiedSocial(true);
    setTimeout(() => setCopiedSocial(false), 2200);
    onNotify(`Copied ${selectedDay} TEARSAFE Social Group-Watch lineup & room link to clipboard.`);
  };

  const hasConflicts =
    summary.conflicts.conflictHours.length > 0 || summary.conflicts.exceeds24hTotal;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-[#0a1222] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[11px] font-mono text-amber-400">
              Broadcast Verification · TEARSAFE Social Group Watch
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Export 24-Hour Playlist Schedule (JSON / PDF)
            </h3>
            <p className="text-xs text-slate-400">
              Download verified broadcast records for compliance &amp; external playout, or share a synced
              watch-party schedule with S.T.E.A.R.Safe social media group viewers.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* 1. Broadcast Day Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Select Broadcast Day</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                Verification ID: <strong className="text-amber-300">{verificationId}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
              {DAYS.map((day) => {
                const filled = Object.values(scheduleSource?.[day]?.slots || {}).filter(
                  (arr) => arr.length > 0
                ).length;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleDayChange(day)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      selectedDay === day
                        ? 'bg-[#1b5fa8] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <span>{day.slice(0, 3)}</span>
                    <span className="font-mono tabular-nums text-[10px] opacity-80">{filled}/24</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Live Broadcast Record Verification Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">24h Coverage</div>
              <div className="text-sm font-mono font-bold tabular-nums text-white">
                {summary.filledHours}/24 hrs
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {formatTotalRuntime(summary.totalSeconds)}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Programs &amp; Ads</div>
              <div className="text-sm font-mono font-bold tabular-nums text-white">
                {summary.entries.length} Shows
              </div>
              <div className="text-[11px] font-mono tabular-nums text-amber-300">
                {summary.totalAdBreaks} S.T.E.A.R.Safe Ads
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Compliance Avg</div>
              <div
                className={`text-sm font-mono font-bold tabular-nums ${
                  summary.avgComplianceScore >= 90
                    ? 'text-emerald-400'
                    : summary.avgComplianceScore >= 70
                    ? 'text-amber-300'
                    : 'text-red-400'
                }`}
              >
                {summary.avgComplianceScore}/100
              </div>
              <div className="text-[11px] text-slate-400">
                {summary.clearedCount} cleared · {summary.warningCount + summary.criticalCount} flagged
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Cycle Status</div>
              <div
                className={`text-xs font-semibold flex items-center gap-1 pt-0.5 ${
                  hasConflicts ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {hasConflicts ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.conflicts.conflictHours.length} Slot Conflict(s)</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Valid 24h Cycle</span>
                  </>
                )}
              </div>
              <div className="text-[11px] text-slate-400 truncate">Status: {dayObj.status}</div>
            </div>
          </div>

          {/* 3. Export Content Options */}
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearedOnlyExport}
                  onChange={(e) => setClearedOnlyExport(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-400 focus:ring-emerald-400"
                />
                <span>Rights-Cleared Broadcast Items Only (Exclude Public YouTube Embeds)</span>
              </label>
            </div>

            <div className="pt-3 border-t border-slate-800/80 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeTearSafeGroupWatch}
                  onChange={(e) => setIncludeTearSafeGroupWatch(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-cyan-400 focus:ring-cyan-400"
                />
                <Users className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Include S.T.E.A.R.Safe Social Group-Watch Party Guide &amp; QR Code</span>
              </label>

              {includeTearSafeGroupWatch && (
                <div className="flex flex-col sm:flex-row gap-3.5 pt-1">
                  <div className="flex-1 space-y-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-400">Group Watch Party Title</span>
                      <input
                        type="text"
                        value={groupWatchTitle}
                        onChange={(e) => setGroupWatchTitle(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-400"
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-400">TEARSAFE Room Code</span>
                        <input
                          type="text"
                          value={groupWatchRoomCode}
                          onChange={(e) => setGroupWatchRoomCode(e.target.value.toUpperCase())}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-400"
                        />
                      </label>

                      <div className="space-y-1">
                        <span className="text-[11px] text-slate-400 block">Social Watch-Party Post</span>
                        <button
                          type="button"
                          onClick={handleCopyTearSafePost}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-cyan-500/40 text-xs font-medium text-cyan-300 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          {copiedSocial ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-300">Copied Lineup Post</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5" />
                              <span>Copy Group-Watch Post</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono truncate">
                      <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{joinUrl}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(joinUrl);
                          onNotify('Copied TEARSAFE Group-Watch sync URL.');
                        }}
                        title="Copy watch party URL"
                        className="text-slate-400 hover:text-white shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {qrPreviewUrl && (
                    <div className="shrink-0 flex flex-col items-center justify-center p-2.5 rounded-lg bg-white text-slate-950 self-start">
                      <img
                        src={qrPreviewUrl}
                        alt="TEARSAFE Group Watch QR Code"
                        className="w-24 h-24 block"
                      />
                      <span className="text-[9px] font-mono font-bold tracking-tight mt-1">
                        SCAN · GROUP WATCH
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {!scheduleSource && (
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Open the Playlist Scheduler once to initialize your saved 24-hour cycle, or export the current
                blank verification sheet now.
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-slate-800 bg-[#0a1222] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] text-slate-400">
            Includes full 24h ET timetable, compliance scores &amp; verification ID.
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileJson className="w-4 h-4 text-cyan-400" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              <span>{isExportingPdf ? 'Building PDF...' : 'Export PDF Verification'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
