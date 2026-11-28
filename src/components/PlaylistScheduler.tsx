import React, { useState, useEffect, useMemo } from 'react';
import {
  GripVertical,
  Search,
  Trash2,
  Plus,
  Download,
  Copy,
  Clock,
  Wand2,
  Megaphone,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Globe,
  RotateCcw,
  Radio,
  Play,
  Wrench,
  BarChart3,
  Upload,
  History,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import { M3u8PreviewPlayer } from './M3u8PreviewPlayer';
import { PlaylistEngagementCharts, SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';
import {
  PlaylistVersionHistorySidebar,
  PlaylistScheduleSnapshot,
  VERSION_HISTORY_STORAGE_KEY,
  cloneWeeklySchedule,
  createSnapshotRecord,
  summarizeWeeklySchedule,
} from './PlaylistVersionHistorySidebar';
import {
  PlaylistSmartFillPanel,
  SmartFillDayPlan,
} from './PlaylistSmartFillPanel';
import { ScheduleExportModal } from './ScheduleExportModal';
import {
  ComplianceRule,
  BUILTIN_COMPLIANCE_RULES,
  COMPLIANCE_RULES_UPDATED_EVENT,
  loadCustomComplianceRules,
  evaluateAssetCompliance,
} from '../utils/complianceEvaluator';
import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from '../utils/brandMedia';

export type BroadcastDay =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type DayPlaylistStatus = 'NOW PLAYING' | 'SCHEDULED' | 'DRAFT';

export interface ScheduledSlotItem {
  instanceId: string;
  assetId: string;
  title: string;
  duration: string;
  durationSeconds: number;
  category: StudioMediaAsset['category'];
  rightsStatus: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
  sourceUrl?: string;
  includeStearSafeAdBreak: boolean;
}

export interface DayBroadcastSchedule {
  status: DayPlaylistStatus;
  slots: Record<number, ScheduledSlotItem[]>; // hour 0..23
}

export type WeeklyScheduleMap = Record<BroadcastDay, DayBroadcastSchedule>;

export const DAYS: BroadcastDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const HOURS = Array.from({ length: 24 }, (_, i) => i);
export const DAY_CYCLE_SECONDS = 24 * 3600;
export const PLAYLIST_SCHEDULER_STORAGE_KEY = 'tears_24h_playlist_scheduler_v1';
const STORAGE_KEY = PLAYLIST_SCHEDULER_STORAGE_KEY;

export interface SlotConflictInfo {
  hour: number;
  durationSeconds: number;
  spillsInto: Array<{ targetHour: number; overlapSeconds: number }>;
  overlappedBy: Array<{ sourceHour: number; overlapSeconds: number }>;
  midnightOverflowSeconds: number;
  exceeds24hCumulative: boolean;
  hasConflict: boolean;
  reasons: string[];
}

export interface DayConflictAnalysis {
  totalSeconds: number;
  exceeds24hTotal: boolean;
  cycleOverflowSeconds: number;
  conflictHours: number[];
  overlapSlotCount: number;
  overflowSlotCount: number;
  perHour: Record<number, SlotConflictInfo>;
}

export function analyzeDayScheduleConflicts(
  slots: Record<number, ScheduledSlotItem[]>
): DayConflictAnalysis {
  const perHour: Record<number, SlotConflictInfo> = {};
  let totalSeconds = 0;

  for (const hr of HOURS) {
    const items = slots[hr] || [];
    const durationSeconds = items.reduce(
      (acc, item) => acc + item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0),
      0
    );
    totalSeconds += durationSeconds;
    const midnightOverflowSeconds =
      items.length > 0 && hr * 3600 + durationSeconds > DAY_CYCLE_SECONDS
        ? hr * 3600 + durationSeconds - DAY_CYCLE_SECONDS
        : 0;

    perHour[hr] = {
      hour: hr,
      durationSeconds,
      spillsInto: [],
      overlappedBy: [],
      midnightOverflowSeconds,
      exceeds24hCumulative: false,
      hasConflict: false,
      reasons: [],
    };
  }

  // Flag slots that push cumulative daily runtime past the 24-hour cycle
  const exceeds24hTotal = totalSeconds > DAY_CYCLE_SECONDS;
  if (exceeds24hTotal) {
    let cumulative = 0;
    for (const hr of HOURS) {
      const info = perHour[hr];
      if (info.durationSeconds === 0) continue;
      cumulative += info.durationSeconds;
      if (cumulative > DAY_CYCLE_SECONDS) {
        info.exceeds24hCumulative = true;
      }
    }
  }

  // Detect overlaps between scheduled hourly blocks
  for (const hr of HOURS) {
    const info = perHour[hr];
    if (info.durationSeconds === 0) continue;
    const blockEndSec = hr * 3600 + info.durationSeconds;

    for (let otherHr = hr + 1; otherHr < 24; otherHr++) {
      if (perHour[otherHr].durationSeconds === 0) continue;
      const otherStartSec = otherHr * 3600;
      if (blockEndSec > otherStartSec) {
        const overlapSeconds = blockEndSec - otherStartSec;
        info.spillsInto.push({ targetHour: otherHr, overlapSeconds });
        perHour[otherHr].overlappedBy.push({ sourceHour: hr, overlapSeconds });
      }
    }
  }

  const conflictHours: number[] = [];
  let overlapSlotCount = 0;
  let overflowSlotCount = 0;

  for (const hr of HOURS) {
    const info = perHour[hr];
    const reasons: string[] = [];

    if (info.spillsInto.length > 0) {
      const first = info.spillsInto[0];
      const mins = Math.max(1, Math.round(first.overlapSeconds / 60));
      reasons.push(
        `Overlaps ${formatHourLabel(first.targetHour)} block by ${mins}m${
          info.spillsInto.length > 1 ? ` (+${info.spillsInto.length - 1} more)` : ''
        }`
      );
    }

    if (info.overlappedBy.length > 0) {
      const first = info.overlappedBy[0];
      const mins = Math.max(1, Math.round(first.overlapSeconds / 60));
      reasons.push(`Overlapped by ${formatHourLabel(first.sourceHour)} block (${mins}m collision)`);
    }

    if (info.midnightOverflowSeconds > 0) {
      const mins = Math.max(1, Math.round(info.midnightOverflowSeconds / 60));
      reasons.push(`Exceeds 24-hour cycle boundary by ${mins}m past 12:00 AM`);
    }

    if (info.exceeds24hCumulative) {
      const excess = formatTotalRuntime(totalSeconds - DAY_CYCLE_SECONDS);
      reasons.push(`Total scheduled duration exceeds 24h cycle by +${excess}`);
    }

    info.reasons = reasons;
    info.hasConflict = reasons.length > 0;

    if (info.hasConflict) conflictHours.push(hr);
    if (info.spillsInto.length > 0 || info.overlappedBy.length > 0) overlapSlotCount++;
    if (info.midnightOverflowSeconds > 0 || info.exceeds24hCumulative) overflowSlotCount++;
  }

  return {
    totalSeconds,
    exceeds24hTotal,
    cycleOverflowSeconds: Math.max(0, totalSeconds - DAY_CYCLE_SECONDS),
    conflictHours,
    overlapSlotCount,
    overflowSlotCount,
    perHour,
  };
}

const BUILTIN_AD_SPOTS: StudioMediaAsset[] = [
  {
    id: 'ad-spot-stearsafe-30',
    title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty (stearsafe.com)',
    source: 'Direct Upload',
    sourceUrl: STEARSAFE_AD_VIDEO_URL,
    category: 'Commercial',
    channelId: 'business-spotlight',
    duration: '01:47',
    resolution: '1080p HD',
    fileSize: 'MP4 Master',
    uploadDate: '2026-11-27',
    views: 0,
    status: 'Published',
    rightsStatus: 'original',
    licenseLabel: 'S.T.E.A.R.Safe Official Ad',
  },
  {
    id: 'ad-spot-station-id-15',
    title: 'T.E.A.R.S. Channel Official Startup Splash & Station ID (tearschannel.online)',
    source: 'Direct Upload',
    sourceUrl: TEARS_SPLASH_VIDEO_URL,
    category: 'Commercial',
    channelId: 'tears-prime',
    duration: '00:10',
    resolution: '1080p HD',
    fileSize: 'MP4 Master',
    uploadDate: '2026-11-27',
    views: 0,
    status: 'Published',
    rightsStatus: 'original',
    licenseLabel: 'T.E.A.R.S. Channel Splash',
  },
  {
    id: 'ad-spot-reality-60',
    title: 'All Your Needs Reality LLC — Broker Jeanell Land Spotlight (60s)',
    source: 'Direct Upload',
    sourceUrl: 'https://mls-client.com/AC8E6C053',
    category: 'Commercial',
    channelId: 'real-estate-tv',
    duration: '01:00',
    resolution: '4K UHD',
    fileSize: '88 MB',
    uploadDate: '2026-11-27',
    views: 0,
    status: 'Published',
    rightsStatus: 'original',
    licenseLabel: 'T.E.A.R.S. Original Ad',
  },
];

export function parseDurationSeconds(duration: string): number {
  const parts = (duration || '').trim().split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 1800;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 1800;
}

export function formatHourLabel(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${String(h12).padStart(2, '0')}:00 ${suffix}`;
}

export function formatHourShort(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'P' : 'A';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12}${suffix}`;
}

export function formatTotalRuntime(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

function formatOffsetTime(hour: number, offsetSeconds: number): string {
  const totalSec = (hour * 3600 + offsetSeconds) % 86400;
  const h24 = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function inferRightsStatus(asset: StudioMediaAsset): ScheduledSlotItem['rightsStatus'] {
  if (asset.rightsStatus) return asset.rightsStatus;
  if (asset.source === 'Internet Archive (Public Domain)') return 'public-domain';
  if (asset.source === 'YouTube Ingest' && !asset.title.toLowerCase().includes('jeanell') && !asset.title.toLowerCase().includes('t.e.a.r.s.')) {
    return 'public-youtube';
  }
  return 'original';
}

function createEmptyDay(status: DayPlaylistStatus = 'DRAFT'): DayBroadcastSchedule {
  return { status, slots: {} };
}

function buildStarterWeeklySchedule(library: StudioMediaAsset[]): WeeklyScheduleMap {
  const safeOriginals = library.filter((a) => inferRightsStatus(a) !== 'public-youtube');
  const pool = safeOriginals.length > 0 ? safeOriginals : library;

  const pick = (idx: number): ScheduledSlotItem | null => {
    if (pool.length === 0) return null;
    const asset = pool[idx % pool.length];
    return {
      instanceId: `init-${idx}-${asset.id}`,
      assetId: asset.id,
      title: asset.title,
      duration: asset.duration,
      durationSeconds: parseDurationSeconds(asset.duration),
      category: asset.category,
      rightsStatus: inferRightsStatus(asset),
      sourceUrl: asset.sourceUrl,
      includeStearSafeAdBreak: idx % 2 === 0,
    };
  };

  const todayName = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';
  const starterSlots: Record<number, ScheduledSlotItem[]> = {};
  const seededHours = [6, 8, 10, 12, 14, 17, 19, 21];
  seededHours.forEach((hr, i) => {
    const item = pick(i);
    if (item) starterSlots[hr] = [item];
  });

  const weekly = {} as WeeklyScheduleMap;
  for (const day of DAYS) {
    weekly[day] =
      day === todayName
        ? { status: 'NOW PLAYING', slots: starterSlots }
        : createEmptyDay(day === 'Sunday' ? 'SCHEDULED' : 'DRAFT');
  }
  return weekly;
}

interface PlaylistSchedulerProps {
  mediaList: StudioMediaAsset[];
  onOpenPublicDomainImporter: () => void;
  onOpenExternalFeedIngest?: () => void;
  onOpenBulkCsvImport?: () => void;
  onNotify: (msg: string) => void;
}

interface DragPayload {
  kind: 'library' | 'slot-item';
  assetId?: string;
  fromHour?: number;
  instanceId?: string;
}

export const PlaylistScheduler: React.FC<PlaylistSchedulerProps> = ({
  mediaList,
  onOpenPublicDomainImporter,
  onOpenExternalFeedIngest,
  onOpenBulkCsvImport,
  onNotify,
}) => {
  const todayDay: BroadcastDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';
  const currentClockHour = new Date().getHours();

  const [selectedDay, setSelectedDay] = useState<BroadcastDay>(todayDay);
  const [selectedHour, setSelectedHour] = useState<number>(currentClockHour);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'original' | 'm3u8' | 'public-domain' | 'commercial'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | StudioMediaAsset['category']>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | 'fits-slot' | 'short' | 'medium' | 'hour' | 'long'>('all');
  const [complianceFilter, setComplianceFilter] = useState<'all' | 'cleared' | 'score-70-plus' | 'needs-review' | 'flagged'>('all');
  const [librarySort, setLibrarySort] = useState<'compliance-desc' | 'duration-asc' | 'duration-desc' | 'title-asc'>('compliance-desc');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(true);
  const [customComplianceRules, setCustomComplianceRules] = useState<ComplianceRule[]>(() => loadCustomComplianceRules());
  const [dragOverHour, setDragOverHour] = useState<number | null>(null);
  const [draggingLabel, setDraggingLabel] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<StudioMediaAsset | null>(null);
  const [showSmartFillPanel, setShowSmartFillPanel] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showEngagementPanel, setShowEngagementPanel] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(true);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);

  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WeeklyScheduleMap;
        if (parsed && parsed.Monday && parsed.Saturday) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return buildStarterWeeklySchedule(mediaList);
  });

  const [versions, setVersions] = useState<PlaylistScheduleSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(VERSION_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PlaylistScheduleSnapshot[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    const initialSchedule = (() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as WeeklyScheduleMap;
          if (parsed && parsed.Monday && parsed.Saturday) return parsed;
        }
      } catch {
        // ignore
      }
      return buildStarterWeeklySchedule(mediaList);
    })();
    return [
      createSnapshotRecord(
        initialSchedule,
        'Initial Broadcast Baseline',
        todayDay,
        'manual',
        'Automatic starting checkpoint for safe rollback'
      ),
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(weeklySchedule));
      window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT));
    } catch {
      // ignore quota issues
    }
  }, [weeklySchedule]);

  useEffect(() => {
    try {
      localStorage.setItem(VERSION_HISTORY_STORAGE_KEY, JSON.stringify(versions));
    } catch {
      // ignore quota issues
    }
  }, [versions]);

  const latestSafeVersion = useMemo(() => {
    return (
      versions.find(
        (snap) => summarizeWeeklySchedule(snap.schedule, selectedDay).conflictDaysCount === 0
      ) || null
    );
  }, [versions, selectedDay]);

  const captureAutoBackup = (label: string, note?: string) => {
    const snap = createSnapshotRecord(weeklySchedule, label, selectedDay, 'auto-backup', note);
    setVersions((prev) => [snap, ...prev].slice(0, 25));
  };

  const handleSaveManualVersion = (name: string, note?: string) => {
    const snap = createSnapshotRecord(weeklySchedule, name, selectedDay, 'manual', note);
    setVersions((prev) => [snap, ...prev].slice(0, 25));
    setActiveVersionId(snap.id);
    onNotify(`Saved playlist version "${snap.name}".`);
  };

  const handleRestoreVersion = (snapshot: PlaylistScheduleSnapshot, scope: 'week' | 'day') => {
    captureAutoBackup(
      `Pre-Rollback Backup (${selectedDay.slice(0, 3)})`,
      `Auto-saved before restoring "${snapshot.name}"`
    );

    if (scope === 'week') {
      setWeeklySchedule(cloneWeeklySchedule(snapshot.schedule));
      setActiveVersionId(snapshot.id);
      onNotify(`Rolled back entire 7-day broadcast lineup to "${snapshot.name}".`);
    } else {
      const restoredDay = snapshot.schedule[selectedDay]
        ? JSON.parse(JSON.stringify(snapshot.schedule[selectedDay]))
        : createEmptyDay();
      setWeeklySchedule((prev) => ({
        ...prev,
        [selectedDay]: restoredDay,
      }));
      setActiveVersionId(snapshot.id);
      onNotify(`Rolled back ${selectedDay}'s 24-hour schedule to "${snapshot.name}".`);
    }
  };

  const handleRenameVersion = (id: string, nextName: string) => {
    setVersions((prev) => prev.map((v) => (v.id === id ? { ...v, name: nextName } : v)));
    onNotify(`Renamed version to "${nextName}".`);
  };

  const handleDeleteVersion = (id: string) => {
    setVersions((prev) => prev.filter((v) => v.id !== id));
    if (activeVersionId === id) setActiveVersionId(null);
    onNotify('Deleted saved playlist version from history.');
  };

  useEffect(() => {
    const syncRules = () => {
      setCustomComplianceRules(loadCustomComplianceRules());
    };
    window.addEventListener(COMPLIANCE_RULES_UPDATED_EVENT, syncRules);
    window.addEventListener('storage', syncRules);
    return () => {
      window.removeEventListener(COMPLIANCE_RULES_UPDATED_EVENT, syncRules);
      window.removeEventListener('storage', syncRules);
    };
  }, []);

  const allComplianceRules = useMemo(
    () => [...customComplianceRules, ...BUILTIN_COMPLIANCE_RULES],
    [customComplianceRules]
  );

  const activeDaySchedule = weeklySchedule[selectedDay] || createEmptyDay();

  // Compute conflict & 24-hour overflow analysis across all 7 days
  const weeklyConflictCounts = useMemo(() => {
    const counts = {} as Record<BroadcastDay, number>;
    for (const day of DAYS) {
      const analysis = analyzeDayScheduleConflicts(weeklySchedule[day]?.slots || {});
      counts[day] = analysis.conflictHours.length + (analysis.exceeds24hTotal && analysis.conflictHours.length === 0 ? 1 : 0);
    }
    return counts;
  }, [weeklySchedule]);

  const conflictAnalysis = useMemo(
    () => analyzeDayScheduleConflicts(activeDaySchedule.slots),
    [activeDaySchedule]
  );

  const selectedHourUsedSeconds = conflictAnalysis.perHour[selectedHour]?.durationSeconds || 0;
  const selectedHourRemainingSeconds = Math.max(0, 3600 - selectedHourUsedSeconds);
  const selectedHourRemainingMinutes = Math.floor(selectedHourRemainingSeconds / 60);

  const combinedLibrary = useMemo(() => {
    const ids = new Set(mediaList.map((m) => m.id));
    const extras = BUILTIN_AD_SPOTS.filter((ad) => !ids.has(ad.id));
    return [...mediaList, ...extras];
  }, [mediaList]);

  const scoredLibrary = useMemo(() => {
    return combinedLibrary.map((asset) => {
      const rights = inferRightsStatus(asset);
      const durationSeconds = parseDurationSeconds(asset.duration);
      const compliance = evaluateAssetCompliance(
        {
          title: asset.title,
          url: asset.sourceUrl || '',
          rightsStatus: rights,
          licenseLabel: asset.licenseLabel,
          isScheduledLive: false,
        },
        allComplianceRules
      );
      return {
        asset,
        rights,
        durationSeconds,
        complianceScore: compliance.itemScore,
        riskLevel: compliance.riskLevel,
        hits: compliance.hits,
      };
    });
  }, [combinedLibrary, allComplianceRules]);

  const activeAdvancedFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (durationFilter !== 'all' ? 1 : 0) +
    (complianceFilter !== 'all' ? 1 : 0);

  const hasAnyLibraryFilter =
    Boolean(libraryQuery.trim()) ||
    libraryFilter !== 'all' ||
    activeAdvancedFilterCount > 0;

  const resetAllLibraryFilters = () => {
    setLibraryQuery('');
    setLibraryFilter('all');
    setCategoryFilter('all');
    setDurationFilter('all');
    setComplianceFilter('all');
  };

  const filteredLibrary = useMemo(() => {
    const matches = scoredLibrary.filter(({ asset, rights, durationSeconds, complianceScore }) => {
      if (libraryFilter === 'original' && (rights !== 'original' || asset.category === 'Commercial')) return false;
      if (libraryFilter === 'm3u8' && asset.source !== 'External M3U8 Feed') return false;
      if (libraryFilter === 'public-domain' && rights !== 'public-domain') return false;
      if (libraryFilter === 'commercial' && asset.category !== 'Commercial') return false;

      if (categoryFilter !== 'all' && asset.category !== categoryFilter) return false;

      if (durationFilter === 'fits-slot' && durationSeconds > selectedHourRemainingSeconds) return false;
      if (durationFilter === 'short' && durationSeconds > 15 * 60) return false;
      if (durationFilter === 'medium' && (durationSeconds <= 15 * 60 || durationSeconds > 35 * 60)) return false;
      if (durationFilter === 'hour' && (durationSeconds <= 35 * 60 || durationSeconds > 60 * 60)) return false;
      if (durationFilter === 'long' && durationSeconds <= 60 * 60) return false;

      if (complianceFilter === 'cleared' && complianceScore < 90) return false;
      if (complianceFilter === 'score-70-plus' && complianceScore < 70) return false;
      if (complianceFilter === 'needs-review' && complianceScore >= 90) return false;
      if (complianceFilter === 'flagged' && complianceScore >= 70) return false;

      if (libraryQuery.trim()) {
        const q = libraryQuery.toLowerCase();
        return (
          asset.title.toLowerCase().includes(q) ||
          asset.category.toLowerCase().includes(q) ||
          asset.source.toLowerCase().includes(q) ||
          (asset.licenseLabel || '').toLowerCase().includes(q) ||
          (asset.sourceUrl || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...matches].sort((a, b) => {
      if (librarySort === 'compliance-desc') {
        if (b.complianceScore !== a.complianceScore) return b.complianceScore - a.complianceScore;
        return a.asset.title.localeCompare(b.asset.title);
      }
      if (librarySort === 'duration-asc') return a.durationSeconds - b.durationSeconds;
      if (librarySort === 'duration-desc') return b.durationSeconds - a.durationSeconds;
      return a.asset.title.localeCompare(b.asset.title);
    });
  }, [
    scoredLibrary,
    libraryFilter,
    categoryFilter,
    durationFilter,
    complianceFilter,
    libraryQuery,
    librarySort,
    selectedHourRemainingSeconds,
  ]);

  const clearedLibraryCount = useMemo(
    () => scoredLibrary.filter((item) => item.complianceScore >= 90).length,
    [scoredLibrary]
  );

  // Compute 24-hour cycle analytics
  const cycleStats = useMemo(() => {
    let filledHours = 0;
    let totalSeconds = 0;
    let totalItems = 0;
    let totalAdBreaks = 0;
    let nonClearedCount = 0;

    for (const hr of HOURS) {
      const items = activeDaySchedule.slots[hr] || [];
      if (items.length > 0) filledHours++;
      for (const item of items) {
        totalItems++;
        totalSeconds += item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0);
        if (item.includeStearSafeAdBreak || item.category === 'Commercial') totalAdBreaks++;
        if (item.rightsStatus === 'public-youtube') nonClearedCount++;
      }
    }

    return {
      filledHours,
      openHours: 24 - filledHours,
      totalSeconds,
      totalItems,
      totalAdBreaks,
      nonClearedCount,
      fillPercent: Math.round((filledHours / 24) * 100),
      exceeds24h: conflictAnalysis.exceeds24hTotal || conflictAnalysis.overflowSlotCount > 0,
      conflictCount: conflictAnalysis.conflictHours.length,
    };
  }, [activeDaySchedule, conflictAnalysis]);

  const updateDaySlots = (updater: (slots: Record<number, ScheduledSlotItem[]>) => Record<number, ScheduledSlotItem[]>) => {
    setActiveVersionId(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [selectedDay]: {
        ...prev[selectedDay],
        slots: updater({ ...prev[selectedDay].slots }),
      },
    }));
  };

  const addAssetToHour = (asset: StudioMediaAsset, hour: number) => {
    const rights = inferRightsStatus(asset);
    const newItem: ScheduledSlotItem = {
      instanceId: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      assetId: asset.id,
      title: asset.title,
      duration: asset.duration,
      durationSeconds: parseDurationSeconds(asset.duration),
      category: asset.category,
      rightsStatus: rights,
      sourceUrl: asset.sourceUrl,
      includeStearSafeAdBreak: asset.category !== 'Commercial',
    };

    updateDaySlots((slots) => ({
      ...slots,
      [hour]: [...(slots[hour] || []), newItem],
    }));

    setSelectedHour(hour);
    if (rights === 'public-youtube') {
      onNotify(
        `Added "${asset.title}" to ${formatHourLabel(hour)} (Note: Public YouTube item — excluded from direct Roku/OTT export).`
      );
    } else {
      onNotify(`Scheduled "${asset.title}" in ${selectedDay} · ${formatHourLabel(hour)}.`);
    }
  };

  const moveSlotItemToHour = (fromHour: number, instanceId: string, toHour: number) => {
    if (fromHour === toHour) return;
    updateDaySlots((slots) => {
      const sourceList = [...(slots[fromHour] || [])];
      const itemIndex = sourceList.findIndex((i) => i.instanceId === instanceId);
      if (itemIndex === -1) return slots;
      const [moved] = sourceList.splice(itemIndex, 1);

      const nextSlots = { ...slots };
      if (sourceList.length === 0) delete nextSlots[fromHour];
      else nextSlots[fromHour] = sourceList;

      nextSlots[toHour] = [...(nextSlots[toHour] || []), moved];
      return nextSlots;
    });
    setSelectedHour(toHour);
    onNotify(`Moved broadcast item from ${formatHourLabel(fromHour)} to ${formatHourLabel(toHour)}.`);
  };

  const removeSlotItem = (hour: number, instanceId: string) => {
    updateDaySlots((slots) => {
      const filtered = (slots[hour] || []).filter((i) => i.instanceId !== instanceId);
      const next = { ...slots };
      if (filtered.length === 0) delete next[hour];
      else next[hour] = filtered;
      return next;
    });
  };

  const reorderWithinHour = (hour: number, index: number, direction: -1 | 1) => {
    updateDaySlots((slots) => {
      const list = [...(slots[hour] || [])];
      const target = index + direction;
      if (target < 0 || target >= list.length) return slots;
      const [moved] = list.splice(index, 1);
      list.splice(target, 0, moved);
      return { ...slots, [hour]: list };
    });
  };

  const toggleAdBreak = (hour: number, instanceId: string) => {
    updateDaySlots((slots) => ({
      ...slots,
      [hour]: (slots[hour] || []).map((item) =>
        item.instanceId === instanceId
          ? { ...item, includeStearSafeAdBreak: !item.includeStearSafeAdBreak }
          : item
      ),
    }));
  };

  const handleSetDayStatus = (status: DayPlaylistStatus) => {
    setWeeklySchedule((prev) => ({
      ...prev,
      [selectedDay]: {
        ...prev[selectedDay],
        status,
      },
    }));
    onNotify(`${selectedDay} playlist status updated to ${status}.`);
  };

  const handleApplySmartFillDay = (plan: SmartFillDayPlan, summaryLabel: string) => {
    if (plan.placements.length === 0) {
      onNotify(`No open gaps were filled on ${selectedDay} with the current category tags.`);
      return;
    }

    captureAutoBackup(
      `Before Smart Fill (${selectedDay.slice(0, 3)})`,
      `Auto-saved prior to Smart Fill: ${summaryLabel}`
    );

    setActiveVersionId(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [selectedDay]: {
        ...prev[selectedDay],
        slots: plan.nextSlots,
      },
    }));

    setShowSmartFillPanel(false);
    onNotify(
      `Smart Fill added ${plan.placements.length} VOD item${plan.placements.length === 1 ? '' : 's'} into ${
        plan.filledEmptyHours
      } empty hour${plan.filledEmptyHours === 1 ? '' : 's'}${
        plan.filledPartialHours > 0 ? ` and ${plan.filledPartialHours} partial gap(s)` : ''
      } on ${selectedDay} (${summaryLabel}).`
    );
  };

  const handleApplySmartFillWeek = (
    plansByDay: Record<BroadcastDay, SmartFillDayPlan>,
    summaryLabel: string
  ) => {
    let totalAdded = 0;
    let daysAffected = 0;

    for (const day of DAYS) {
      const count = plansByDay[day]?.placements.length || 0;
      if (count > 0) {
        totalAdded += count;
        daysAffected++;
      }
    }

    if (totalAdded === 0) {
      onNotify('No open gaps were found across the 7-day lineup for the selected category tags.');
      return;
    }

    captureAutoBackup('Before 7-Day Smart Fill', `Auto-saved prior to Smart Fill: ${summaryLabel}`);

    setActiveVersionId(null);
    setWeeklySchedule((prev) => {
      const next = { ...prev };
      for (const day of DAYS) {
        if (plansByDay[day] && plansByDay[day].placements.length > 0) {
          next[day] = {
            ...prev[day],
            slots: plansByDay[day].nextSlots,
          };
        }
      }
      return next;
    });

    setShowSmartFillPanel(false);
    onNotify(
      `Smart Fill scheduled ${totalAdded} category-matched VOD item${totalAdded === 1 ? '' : 's'} across ${daysAffected} broadcast day${daysAffected === 1 ? '' : 's'} (${summaryLabel}).`
    );
  };

  const handleAutoResolveConflicts = () => {
    captureAutoBackup(`Before Auto-Resolve (${selectedDay.slice(0, 3)})`, 'Automatic safety checkpoint');
    let shiftedCount = 0;
    let trimmedCount = 0;

    updateDaySlots((slots) => {
      const resolved: Record<number, ScheduledSlotItem[]> = {};
      let nextFreeHour = 0;
      let cumulativeSec = 0;

      for (const hr of HOURS) {
        const items = slots[hr] || [];
        if (items.length === 0) continue;

        let targetHour = Math.max(hr, nextFreeHour);
        const keptForSlot: ScheduledSlotItem[] = [];
        let slotDuration = 0;

        for (const item of items) {
          const itemDur = item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0);
          if (
            targetHour < 24 &&
            targetHour * 3600 + slotDuration + itemDur <= DAY_CYCLE_SECONDS &&
            cumulativeSec + itemDur <= DAY_CYCLE_SECONDS
          ) {
            keptForSlot.push(item);
            slotDuration += itemDur;
            cumulativeSec += itemDur;
          } else {
            trimmedCount++;
          }
        }

        if (keptForSlot.length > 0) {
          if (targetHour !== hr) shiftedCount++;
          resolved[targetHour] = keptForSlot;
          nextFreeHour = targetHour + Math.max(1, Math.ceil(slotDuration / 3600));
        }
      }

      return resolved;
    });

    onNotify(
      `Resolved ${selectedDay} conflicts: shifted ${shiftedCount} overlapping block(s)${
        trimmedCount > 0 ? ` and trimmed ${trimmedCount} item(s) exceeding 24 hours` : ''
      }.`
    );
  };

  const handleDuplicateDayToWeek = () => {
    captureAutoBackup('Before Copy to All 7 Days', `Template from ${selectedDay}`);
    setActiveVersionId(null);
    const template = activeDaySchedule.slots;
    setWeeklySchedule((prev) => {
      const next = { ...prev };
      for (const day of DAYS) {
        if (day === selectedDay) continue;
        const clonedSlots: Record<number, ScheduledSlotItem[]> = {};
        for (const [hrKey, items] of Object.entries(template)) {
          clonedSlots[Number(hrKey)] = items.map((item, idx) => ({
            ...item,
            instanceId: `dup-${day}-${hrKey}-${idx}-${Date.now()}`,
          }));
        }
        next[day] = {
          status: prev[day].status === 'NOW PLAYING' ? 'NOW PLAYING' : 'SCHEDULED',
          slots: clonedSlots,
        };
      }
      return next;
    });
    onNotify(`Copied ${selectedDay}'s 24-hour broadcast grid across all 7 days.`);
  };

  const handleClearDay = () => {
    captureAutoBackup(`Before Clear ${selectedDay}`, 'Automatic safety checkpoint');
    setActiveVersionId(null);
    setWeeklySchedule((prev) => ({
      ...prev,
      [selectedDay]: {
        ...prev[selectedDay],
        slots: {},
      },
    }));
    onNotify(`Cleared all hourly slots for ${selectedDay} (backup saved in Version History).`);
  };

  // Drag handlers
  const handleLibraryDragStart = (e: React.DragEvent, asset: StudioMediaAsset) => {
    const payload: DragPayload = { kind: 'library', assetId: asset.id };
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
    setDraggingLabel(asset.title);
  };

  const handleSlotItemDragStart = (e: React.DragEvent, fromHour: number, item: ScheduledSlotItem) => {
    const payload: DragPayload = {
      kind: 'slot-item',
      fromHour,
      instanceId: item.instanceId,
    };
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'move';
    setDraggingLabel(item.title);
  };

  const handleHourDragOver = (e: React.DragEvent, hour: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (dragOverHour !== hour) setDragOverHour(hour);
  };

  const handleHourDrop = (e: React.DragEvent, targetHour: number) => {
    e.preventDefault();
    setDragOverHour(null);
    setDraggingLabel(null);

    try {
      const raw = e.dataTransfer.getData('application/json');
      if (!raw) return;
      const payload = JSON.parse(raw) as DragPayload;

      if (payload.kind === 'library' && payload.assetId) {
        const asset = combinedLibrary.find((a) => a.id === payload.assetId);
        if (asset) addAssetToHour(asset, targetHour);
      } else if (
        payload.kind === 'slot-item' &&
        typeof payload.fromHour === 'number' &&
        payload.instanceId
      ) {
        moveSlotItemToHour(payload.fromHour, payload.instanceId, targetHour);
      }
    } catch {
      // ignore malformed drop payload
    }
  };

  const scrollToHourSlot = (hour: number) => {
    setSelectedHour(hour);
    const el = document.getElementById(`tears-hour-slot-${hour}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Actions */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-amber-400">
            Linear Playout Automation · 24-Hour Broadcast Cycle
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            24-Hour Broadcast Playlist Scheduler
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Drag videos from your Studio Library into any hourly slot from 12:00 AM to 11:00 PM, move shows between
            hours, and toggle S.T.E.A.R.Safe commercial breaks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenBulkCsvImport && (
            <button
              type="button"
              onClick={onOpenBulkCsvImport}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-emerald-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bulk Import CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowVersionHistory((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showVersionHistory
                ? 'bg-[#1b5fa8] border-blue-400/50 text-white'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Version History ({versions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEngagementPanel((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showEngagementPanel
                ? 'bg-[#1b5fa8] border-blue-400/50 text-white'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-300'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{showEngagementPanel ? 'Hide Peak Analytics' : 'Viewer Peaks & Engagement'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSmartFillPanel((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showSmartFillPanel
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-slate-900 hover:bg-slate-800 border-amber-500/50 text-amber-300'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>
              Smart Fill{cycleStats.openHours > 0 ? ` (${cycleStats.openHours} open)` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDuplicateDayToWeek}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5 text-cyan-400" />
            <span>Copy to All 7 Days</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON / PDF</span>
          </button>
        </div>
      </div>

      {/* Category-Aware Smart Fill Panel */}
      {showSmartFillPanel && (
        <PlaylistSmartFillPanel
          selectedDay={selectedDay}
          weeklySchedule={weeklySchedule}
          scoredLibrary={scoredLibrary}
          onApplyDayPlan={handleApplySmartFillDay}
          onApplyWeekPlan={handleApplySmartFillWeek}
          onClose={() => setShowSmartFillPanel(false)}
        />
      )}

      {/* Optional Inline Recharts Viewer Peak & Engagement Panel */}
      {showEngagementPanel && (
        <div className="p-5 rounded-xl bg-slate-900/50 border border-slate-800">
          <PlaylistEngagementCharts compact />
        </div>
      )}

      {/* 7-Day Selector & Status Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
          {DAYS.map((day) => {
            const dayObj = weeklySchedule[day];
            const filledCount = Object.values(dayObj?.slots || {}).filter((arr) => arr.length > 0).length;
            const dayConflicts = weeklyConflictCounts[day] || 0;
            const isSelected = selectedDay === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isSelected
                    ? dayConflicts > 0
                      ? 'bg-red-700 text-white shadow-xs'
                      : 'bg-[#1b5fa8] text-white shadow-xs'
                    : dayConflicts > 0
                    ? 'text-red-300 bg-red-950/40 hover:bg-red-950/70'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {dayConflicts > 0 && <AlertTriangle className="w-3 h-3 text-red-300 shrink-0" />}
                <span>{day.slice(0, 3)}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">{filledCount}/24</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-400">Day Status:</span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
            {(['NOW PLAYING', 'SCHEDULED', 'DRAFT'] as DayPlaylistStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => handleSetDayStatus(status)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeDaySchedule.status === status
                    ? status === 'NOW PLAYING'
                      ? 'bg-emerald-600 text-white'
                      : status === 'SCHEDULED'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleClearDay}
            className="px-3 py-1.5 rounded-lg border border-slate-800 hover:border-red-500/50 text-xs text-slate-400 hover:text-red-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear Day</span>
          </button>
        </div>
      </div>

      {/* Automatic Schedule Conflict & 24-Hour Overflow Warning Banner */}
      {(conflictAnalysis.conflictHours.length > 0 || conflictAnalysis.exceeds24hTotal) && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-950/40 border border-red-500/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold text-red-200">
                Broadcast Schedule Warning — {selectedDay} Lineup Requires Adjustment
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-red-300/90 font-mono tabular-nums">
                {conflictAnalysis.exceeds24hTotal && (
                  <span>
                    Total scheduled runtime ({formatTotalRuntime(conflictAnalysis.totalSeconds)}) exceeds 24h cycle by +
                    {formatTotalRuntime(conflictAnalysis.cycleOverflowSeconds)}
                  </span>
                )}
                {conflictAnalysis.exceeds24hTotal && conflictAnalysis.overlapSlotCount > 0 && (
                  <span aria-hidden="true">·</span>
                )}
                {conflictAnalysis.overlapSlotCount > 0 && (
                  <span>
                    {conflictAnalysis.overlapSlotCount} slot{conflictAnalysis.overlapSlotCount === 1 ? '' : 's'} with
                    block overlap collision
                  </span>
                )}
                {conflictAnalysis.overflowSlotCount > 0 && !conflictAnalysis.exceeds24hTotal && (
                  <>
                    {conflictAnalysis.overlapSlotCount > 0 && <span aria-hidden="true">·</span>}
                    <span>
                      {conflictAnalysis.overflowSlotCount} slot{conflictAnalysis.overflowSlotCount === 1 ? '' : 's'}{' '}
                      extending past 12:00 AM (24h boundary)
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latestSafeVersion && (
              <button
                type="button"
                onClick={() => handleRestoreVersion(latestSafeVersion, 'day')}
                className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-900 border border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rollback to Safe Version</span>
              </button>
            )}
            {conflictAnalysis.conflictHours.length > 0 && (
              <button
                type="button"
                onClick={() => scrollToHourSlot(conflictAnalysis.conflictHours[0])}
                className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 border border-red-500/50 text-xs font-medium text-red-100 transition-colors whitespace-nowrap shrink-0"
              >
                Jump to {formatHourLabel(conflictAnalysis.conflictHours[0])}
              </button>
            )}
            <button
              type="button"
              onClick={handleAutoResolveConflicts}
              className="px-3.5 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Auto-Resolve Conflicts</span>
            </button>
          </div>
        </div>
      )}

      {/* 24-Hour Broadcast Cycle Visualizer */}
      <div
        className={`p-4 sm:p-5 rounded-xl border space-y-4 transition-colors ${
          conflictAnalysis.exceeds24hTotal || conflictAnalysis.conflictHours.length > 0
            ? 'bg-red-950/15 border-red-500/50'
            : 'bg-slate-950 border-slate-800'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
            <Clock
              className={`w-4 h-4 shrink-0 ${
                conflictAnalysis.exceeds24hTotal || conflictAnalysis.conflictHours.length > 0
                  ? 'text-red-400'
                  : 'text-amber-400'
              }`}
            />
            <span>{selectedDay} 24-Hour Broadcast Cycle</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-white">{cycleStats.filledHours}/24 hours scheduled ({cycleStats.fillPercent}%)</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-400">
            <span>
              Runtime:{' '}
              <strong className={conflictAnalysis.exceeds24hTotal ? 'text-red-400' : 'text-slate-200'}>
                {formatTotalRuntime(cycleStats.totalSeconds)} / 24h 00m
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Programs: <strong className="text-slate-200">{cycleStats.totalItems}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Ad Breaks: <strong className="text-amber-300">{cycleStats.totalAdBreaks}</strong></span>
            {cycleStats.openHours > 0 && !showSmartFillPanel && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setShowSmartFillPanel(true)}
                  className="font-sans text-amber-300 hover:text-amber-200 font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Smart Fill {cycleStats.openHours} Open Gap{cycleStats.openHours === 1 ? '' : 's'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Interactive 24-Hour Bar Grid */}
        <div className="grid grid-cols-6 sm:grid-cols-12 xl:grid-cols-[repeat(24,minmax(0,1fr))] gap-1">
          {HOURS.map((hr) => {
            const items = activeDaySchedule.slots[hr] || [];
            const hasItems = items.length > 0;
            const slotConflict = conflictAnalysis.perHour[hr];
            const hasConflict = Boolean(slotConflict?.hasConflict);
            const hasRightsWarning = items.some((i) => i.rightsStatus === 'public-youtube');
            const totalMin = Math.round((slotConflict?.durationSeconds || 0) / 60);
            const isCurrentHour = selectedDay === todayDay && hr === currentClockHour;
            const isSelected = selectedHour === hr;

            return (
              <button
                key={hr}
                type="button"
                onClick={() => scrollToHourSlot(hr)}
                onDragOver={(e) => handleHourDragOver(e, hr)}
                onDragLeave={() => setDragOverHour(null)}
                onDrop={(e) => handleHourDrop(e, hr)}
                title={
                  hasConflict
                    ? `${formatHourLabel(hr)} — WARNING: ${slotConflict.reasons.join(' | ')}`
                    : `${formatHourLabel(hr)} — ${hasItems ? `${items.length} item(s), ${totalMin} min` : 'Open slot'}`
                }
                className={`group flex flex-col items-center justify-between p-1.5 rounded-md border transition-colors min-h-[54px] ${
                  dragOverHour === hr
                    ? 'border-amber-400 bg-amber-400/20'
                    : hasConflict
                    ? isSelected
                      ? 'border-red-400 bg-red-950/80 ring-1 ring-red-400'
                      : 'border-red-500/80 bg-red-950/60 hover:bg-red-950/85'
                    : isSelected
                    ? 'border-amber-400 bg-slate-900'
                    : hasRightsWarning
                    ? 'border-amber-500/40 bg-amber-950/30 hover:bg-amber-950/50'
                    : hasItems
                    ? 'border-emerald-500/40 bg-emerald-950/35 hover:bg-emerald-950/55'
                    : 'border-slate-800/90 bg-slate-900/40 hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    hasConflict
                      ? 'text-red-200 font-bold'
                      : isCurrentHour
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-400'
                  }`}
                >
                  {formatHourShort(hr)}
                </span>
                <div className="w-full h-1.5 rounded-xs bg-slate-800 overflow-hidden mt-1">
                  <div
                    className={`h-full transition-all ${
                      hasConflict
                        ? 'bg-red-500'
                        : hasRightsWarning
                        ? 'bg-amber-400'
                        : hasItems
                        ? 'bg-emerald-400'
                        : 'bg-transparent'
                    }`}
                    style={{ width: `${Math.min(100, Math.round((totalMin / 60) * 100))}%` }}
                  />
                </div>
                <span
                  className={`text-[9px] font-mono tabular-nums mt-0.5 ${
                    hasConflict ? 'text-red-300 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {hasConflict ? `${totalMin}m!` : hasItems ? `${totalMin}m` : 'Open'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Legend & Compliance Readout */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-emerald-400">Filled (Cleared)</span>
            <span className="text-red-400 font-medium">Red (Overlap / 24h Overflow)</span>
            <span className="text-slate-500">Open (Drop Video Here)</span>
            <span className="text-amber-300">Active Hour: {formatHourLabel(selectedHour)}</span>
          </div>

          {conflictAnalysis.conflictHours.length > 0 ? (
            <div className="flex items-center gap-1.5 text-red-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
              <span>
                {conflictAnalysis.conflictHours.length} time slot
                {conflictAnalysis.conflictHours.length === 1 ? '' : 's'} flagged in red
              </span>
            </div>
          ) : cycleStats.nonClearedCount > 0 ? (
            <div className="flex items-center gap-1.5 text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{cycleStats.nonClearedCount} Public YouTube item(s) excluded from direct Roku/OTT export</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Zero Overlaps · Within 24-Hour Broadcast Cycle</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Drag & Drop Workbench + Optional Version History Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Draggable Media Library */}
        <div
          className={`${
            showVersionHistory ? 'lg:col-span-4 xl:col-span-3' : 'lg:col-span-5 xl:col-span-4'
          } rounded-xl bg-slate-950 border border-slate-800 flex flex-col lg:sticky lg:top-4 max-h-[760px]`}
        >
          <div className="p-4 border-b border-slate-800 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Studio Media Library</h3>
                <p className="text-xs text-slate-400">
                  Drag onto any hour or click Add for {formatHourLabel(selectedHour)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenExternalFeedIngest && (
                  <button
                    type="button"
                    onClick={onOpenExternalFeedIngest}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-cyan-300 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>+ M3U8</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPublicDomainImporter}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Public Domain</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Search title, category, URL..."
                  className="w-full pl-8 pr-7 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
                {libraryQuery && (
                  <button
                    type="button"
                    onClick={() => setLibraryQuery('')}
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  showAdvancedFilters || activeAdvancedFilterCount > 0
                    ? 'bg-slate-900 border-amber-400/60 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'm3u8', label: 'M3U8 Feeds' },
                  { id: 'original', label: 'Originals' },
                  { id: 'public-domain', label: 'Public Domain' },
                  { id: 'commercial', label: 'Ad Spots' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    libraryFilter === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {showAdvancedFilters && (
              <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Category
                    </span>
                    <select
                      value={categoryFilter}
                      onChange={(e) =>
                        setCategoryFilter(e.target.value as 'all' | StudioMediaAsset['category'])
                      }
                      className="w-full px-2 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-100 focus:outline-none focus:border-amber-400"
                    >
                      <option value="all">All Categories</option>
                      <option value="Entertainment">Entertainment</option>
                      <option value="Real Estate">Real Estate</option>
                      <option value="Radio & Music">Radio &amp; Music</option>
                      <option value="Commercial">Commercial</option>
                      <option value="Safety Dispatch">Safety Dispatch</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Duration
                    </span>
                    <select
                      value={durationFilter}
                      onChange={(e) =>
                        setDurationFilter(
                          e.target.value as 'all' | 'fits-slot' | 'short' | 'medium' | 'hour' | 'long'
                        )
                      }
                      className="w-full px-2 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-100 focus:outline-none focus:border-amber-400"
                    >
                      <option value="all">Any Duration</option>
                      <option value="fits-slot">
                        Fits {formatHourShort(selectedHour)} (≤ {selectedHourRemainingMinutes}m)
                      </option>
                      <option value="short">Short (≤ 15m)</option>
                      <option value="medium">Mid (15m – 35m)</option>
                      <option value="hour">1-Hour (35m – 60m)</option>
                      <option value="long">Feature (&gt; 60m)</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Compliance Score
                    </span>
                    <select
                      value={complianceFilter}
                      onChange={(e) =>
                        setComplianceFilter(
                          e.target.value as 'all' | 'cleared' | 'score-70-plus' | 'needs-review' | 'flagged'
                        )
                      }
                      className="w-full px-2 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-100 focus:outline-none focus:border-amber-400"
                    >
                      <option value="all">Any Score</option>
                      <option value="cleared">Cleared Only (90–100)</option>
                      <option value="score-70-plus">Broadcast Safe (70+)</option>
                      <option value="needs-review">Needs Review (&lt; 90)</option>
                      <option value="flagged">Flagged Risk (&lt; 70)</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Sort Order
                    </span>
                    <select
                      value={librarySort}
                      onChange={(e) =>
                        setLibrarySort(
                          e.target.value as 'compliance-desc' | 'duration-asc' | 'duration-desc' | 'title-asc'
                        )
                      }
                      className="w-full px-2 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-100 focus:outline-none focus:border-amber-400"
                    >
                      <option value="compliance-desc">Compliance: High → Low</option>
                      <option value="duration-asc">Duration: Short → Long</option>
                      <option value="duration-desc">Duration: Long → Short</option>
                      <option value="title-asc">Title: A → Z</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-400 font-mono tabular-nums">
                    <span>
                      <strong className="text-slate-200">{filteredLibrary.length}</strong>/{scoredLibrary.length} shown
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400">{clearedLibraryCount} cleared</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setComplianceFilter((prev) => (prev === 'cleared' ? 'all' : 'cleared'))
                      }
                      className={`text-[11px] font-medium transition-colors whitespace-nowrap ${
                        complianceFilter === 'cleared'
                          ? 'text-emerald-300 underline underline-offset-2'
                          : 'text-slate-400 hover:text-emerald-300'
                      }`}
                    >
                      {complianceFilter === 'cleared' ? 'Cleared Filter On' : 'Cleared Only'}
                    </button>
                    {hasAnyLibraryFilter && (
                      <>
                        <span aria-hidden="true" className="text-slate-700">·</span>
                        <button
                          type="button"
                          onClick={resetAllLibraryFilters}
                          className="text-[11px] font-medium text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
                        >
                          Reset
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
            {filteredLibrary.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-xs font-medium text-slate-300">No media assets match your active filters</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {hasAnyLibraryFilter && (
                    <button
                      type="button"
                      onClick={resetAllLibraryFilters}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
                    >
                      Reset All Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenPublicDomainImporter}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    Import Public Domain Videos
                  </button>
                </div>
              </div>
            ) : (
              filteredLibrary.map(({ asset, rights, durationSeconds, complianceScore, riskLevel, hits }) => {
                const rightsText =
                  rights === 'public-domain'
                    ? 'Public Domain'
                    : rights === 'public-youtube'
                    ? 'Public YouTube'
                    : rights === 'licensed'
                    ? 'Licensed'
                    : 'T.E.A.R.S. Original';

                const primaryHit = hits[0];
                const fitsSelectedHour =
                  selectedHourUsedSeconds > 0 &&
                  selectedHourRemainingSeconds > 0 &&
                  durationSeconds <= selectedHourRemainingSeconds;

                const scoreTextClass =
                  riskLevel === 'critical'
                    ? 'text-red-400'
                    : riskLevel === 'warning'
                    ? 'text-amber-300'
                    : 'text-emerald-400';

                const statusLabel =
                  riskLevel === 'critical'
                    ? 'Flagged'
                    : riskLevel === 'warning'
                    ? 'Review'
                    : 'Cleared';

                return (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => handleLibraryDragStart(e, asset)}
                    onDragEnd={() => {
                      setDragOverHour(null);
                      setDraggingLabel(null);
                    }}
                    title={
                      primaryHit
                        ? `Compliance Score ${complianceScore}/100 — ${primaryHit.label}: ${primaryHit.detail}`
                        : `Compliance Score ${complianceScore}/100 — Cleared for 24-hour linear broadcast`
                    }
                    className="p-3.5 hover:bg-slate-900/70 transition-colors cursor-grab active:cursor-grabbing flex items-start gap-2.5 group"
                  >
                    <GripVertical className="w-4 h-4 text-slate-600 group-hover:text-amber-400 shrink-0 mt-0.5" />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-semibold text-white leading-snug line-clamp-2">
                        {asset.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                        <span className="font-mono tabular-nums text-slate-300">{asset.duration}</span>
                        <span aria-hidden="true">·</span>
                        <span>{asset.category}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            rights === 'public-youtube'
                              ? 'text-amber-400'
                              : rights === 'public-domain'
                              ? 'text-emerald-400'
                              : 'text-cyan-300'
                          }
                        >
                          {rightsText}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                        <span className={`inline-flex items-center gap-1 font-mono tabular-nums font-medium ${scoreTextClass}`}>
                          {riskLevel === 'critical' ? (
                            <ShieldAlert className="w-3 h-3 shrink-0" />
                          ) : riskLevel === 'warning' ? (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          ) : (
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                          )}
                          <span>{complianceScore}/100</span>
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className={scoreTextClass}>{statusLabel}</span>
                        {fitsSelectedHour && (
                          <>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="text-emerald-400 font-mono tabular-nums">
                              Fits {formatHourShort(selectedHour)}
                            </span>
                          </>
                        )}
                        {primaryHit && (
                          <>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="text-slate-400 truncate max-w-[160px]">
                              {primaryHit.label}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {asset.sourceUrl &&
                        (asset.source === 'External M3U8 Feed' ||
                          /\.(m3u8|mp4|webm)(\?|$|#)/i.test(asset.sourceUrl)) && (
                          <button
                            type="button"
                            onClick={() => setPreviewAsset(asset)}
                            title="Preview video before scheduling"
                            className="p-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 hover:text-white transition-colors"
                          >
                            <Play className="w-3 h-3" />
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => addAssetToHour(asset, selectedHour)}
                        title={`Assign to ${formatHourLabel(selectedHour)}`}
                        className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[11px] font-semibold text-slate-200 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{formatHourShort(selectedHour)}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {draggingLabel && (
            <div className="px-4 py-2.5 border-t border-amber-500/40 bg-amber-950/30 text-xs text-amber-200 truncate">
              Dragging: {draggingLabel} — Drop onto any hour slot
            </div>
          )}
        </div>

        {/* CENTER/RIGHT PANE: Real-Time M3U8 / MP4 Pre-Schedule Preview + 24 Hourly Drop-Zone Time Slots */}
        <div
          className={`${
            showVersionHistory ? 'lg:col-span-8 xl:col-span-6' : 'lg:col-span-7 xl:col-span-8'
          } space-y-4`}
        >
          {previewAsset?.sourceUrl &&
            (/\.(mp4|webm)(\?|$|#)/i.test(previewAsset.sourceUrl) &&
            previewAsset.source !== 'External M3U8 Feed' ? (
              <div className="rounded-xl bg-slate-950 border border-amber-500/40 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-amber-400">MP4 Pre-Schedule Preview</div>
                    <div className="text-xs font-semibold text-white truncate">{previewAsset.title}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        addAssetToHour(previewAsset, selectedHour);
                        setPreviewAsset(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Verified — Assign to {formatHourLabel(selectedHour)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(null)}
                      aria-label="Close preview"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="aspect-video w-full bg-black">
                  <video
                    src={previewAsset.sourceUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                </div>
              </div>
            ) : (
              <M3u8PreviewPlayer
                streamUrl={previewAsset.sourceUrl}
                title={previewAsset.title}
                onClose={() => setPreviewAsset(null)}
                onScheduleClick={() => {
                  addAssetToHour(previewAsset, selectedHour);
                  setPreviewAsset(null);
                }}
                scheduleButtonLabel={`Verified — Assign to ${formatHourLabel(selectedHour)}`}
              />
            ))}

          <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/60">
            <div className="text-xs font-semibold text-white">
              {selectedDay} Hourly Time Slots (12:00 AM – 11:00 PM ET)
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              Drop videos to schedule · Drag entries between hours to reschedule
            </div>
          </div>

          <div className="divide-y divide-slate-800/80 max-h-[710px] overflow-y-auto">
            {HOURS.map((hr) => {
              const items = activeDaySchedule.slots[hr] || [];
              const isDropTarget = dragOverHour === hr;
              const isSelected = selectedHour === hr;
              const isCurrentLiveHour = selectedDay === todayDay && hr === currentClockHour;
              const slotConflict = conflictAnalysis.perHour[hr];
              const hasConflict = Boolean(slotConflict?.hasConflict);
              const hourTotalSeconds = slotConflict?.durationSeconds || 0;
              const hourMinutes = Math.round(hourTotalSeconds / 60);
              const isOverOneHour = hourTotalSeconds > 3600;

              let runningOffset = 0;

              return (
                <div
                  key={hr}
                  id={`tears-hour-slot-${hr}`}
                  onClick={() => setSelectedHour(hr)}
                  onDragOver={(e) => handleHourDragOver(e, hr)}
                  onDragLeave={() => {
                    if (dragOverHour === hr) setDragOverHour(null);
                  }}
                  onDrop={(e) => handleHourDrop(e, hr)}
                  className={`p-3.5 sm:px-4 transition-colors ${
                    isDropTarget
                      ? 'bg-amber-400/15 ring-1 ring-inset ring-amber-400'
                      : hasConflict
                      ? 'bg-red-950/35 ring-1 ring-inset ring-red-500/70'
                      : isSelected
                      ? 'bg-slate-900/75'
                      : 'hover:bg-slate-900/35'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    {/* Left Hour Column */}
                    <div className="sm:w-32 shrink-0 flex sm:flex-col items-center sm:items-start justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        {hasConflict && (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        )}
                        <span
                          className={`text-xs font-mono font-semibold tabular-nums ${
                            hasConflict
                              ? 'text-red-300'
                              : isSelected || isCurrentLiveHour
                              ? 'text-amber-300'
                              : 'text-slate-200'
                          }`}
                        >
                          {formatHourLabel(hr)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                        {hasConflict ? (
                          <span className="text-red-400 font-semibold">Conflict</span>
                        ) : (
                          isCurrentLiveHour && (
                            <span className="text-emerald-400 font-semibold">On Air Hour</span>
                          )
                        )}
                        {items.length > 0 && (
                          <span
                            className={
                              hasConflict
                                ? 'text-red-300 font-semibold'
                                : isOverOneHour
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }
                          >
                            {hourMinutes}m / 60m
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right Slot Content Area */}
                    <div className="flex-1 min-w-0">
                      {items.length === 0 ? (
                        <div
                          className={`py-3 px-3.5 rounded-lg border border-dashed text-xs transition-colors flex items-center justify-between gap-2 ${
                            isDropTarget
                              ? 'border-amber-400 text-amber-200 bg-amber-400/10'
                              : 'border-slate-800 text-slate-500'
                          }`}
                        >
                          <span>
                            {isDropTarget
                              ? `Release to schedule into ${formatHourLabel(hr)}`
                              : 'Open broadcast hour — drag a video from the library here'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 shrink-0">60m free</span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {items.map((item, idx) => {
                            const startClock = formatOffsetTime(hr, runningOffset);
                            runningOffset += item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0);
                            const endClock = formatOffsetTime(hr, runningOffset);

                            return (
                              <div
                                key={item.instanceId}
                                draggable
                                onDragStart={(e) => handleSlotItemDragStart(e, hr, item)}
                                onDragEnd={() => {
                                  setDragOverHour(null);
                                  setDraggingLabel(null);
                                }}
                                className={`p-2.5 sm:px-3 rounded-lg border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing ${
                                  hasConflict
                                    ? 'bg-red-950/45 border-red-500/60 hover:border-red-400'
                                    : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                                }`}
                              >
                                <div className="flex items-start gap-2 min-w-0 flex-1">
                                  <GripVertical className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="text-xs font-semibold text-white truncate">
                                      {item.title}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                                      <span className="font-mono tabular-nums text-slate-300">
                                        {startClock} – {endClock}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">{item.duration}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{item.category}</span>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={
                                          item.rightsStatus === 'public-youtube'
                                            ? 'text-amber-400'
                                            : 'text-emerald-400'
                                        }
                                      >
                                        {item.rightsStatus === 'public-domain'
                                          ? 'Public Domain'
                                          : item.rightsStatus === 'public-youtube'
                                          ? 'Public YouTube Only'
                                          : 'Rights Cleared'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                                  {item.category !== 'Commercial' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleAdBreak(hr, item.instanceId);
                                      }}
                                      title="Toggle 30-second S.T.E.A.R.Safe commercial break after this video"
                                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                        item.includeStearSafeAdBreak
                                          ? 'bg-amber-400/15 text-amber-300 border border-amber-400/40'
                                          : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                                      }`}
                                    >
                                      <Megaphone className="w-3 h-3" />
                                      <span>{item.includeStearSafeAdBreak ? 'Ad +30s' : 'No Ad'}</span>
                                    </button>
                                  )}

                                  {items.length > 1 && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          reorderWithinHour(hr, idx, -1);
                                        }}
                                        aria-label="Move up"
                                        className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === items.length - 1}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          reorderWithinHour(hr, idx, 1);
                                        }}
                                        aria-label="Move down"
                                        className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeSlotItem(hr, item.instanceId);
                                    }}
                                    aria-label="Remove from slot"
                                    className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-950/40 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {hasConflict ? (
                            <div className="p-2.5 rounded-lg bg-red-950/70 border border-red-500/60 space-y-1">
                              {slotConflict.reasons.map((reason, rIdx) => (
                                <div
                                  key={rIdx}
                                  className="flex items-start gap-2 text-xs text-red-200 font-medium"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                                  <span>{reason}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            isOverOneHour && (
                              <div className="text-[11px] font-mono text-amber-400">
                                Runtime ({hourMinutes}m) extends into open {formatHourLabel((hr + 1) % 24)} slot — no overlap detected
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR: Playlist Version History & Rollback */}
        {showVersionHistory && (
          <div className="lg:col-span-12 xl:col-span-3">
            <PlaylistVersionHistorySidebar
              versions={versions}
              currentSchedule={weeklySchedule}
              selectedDay={selectedDay}
              activeVersionId={activeVersionId}
              onSaveVersion={handleSaveManualVersion}
              onRestoreVersion={handleRestoreVersion}
              onRenameVersion={handleRenameVersion}
              onDeleteVersion={handleDeleteVersion}
              onClose={() => setShowVersionHistory(false)}
            />
          </div>
        )}
      </div>

      <ScheduleExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        initialDay={selectedDay}
        weeklyScheduleOverride={weeklySchedule}
        onNotify={onNotify}
      />
    </div>
  );
};
