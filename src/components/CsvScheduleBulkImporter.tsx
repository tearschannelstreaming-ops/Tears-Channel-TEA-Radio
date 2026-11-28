import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Clock,
  Wrench,
  CalendarClock,
  Trash2,
  Search,
  Sparkles,
  FileText,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import {
  BroadcastDay,
  DAYS,
  HOURS,
  DAY_CYCLE_SECONDS,
  PLAYLIST_SCHEDULER_STORAGE_KEY,
  ScheduledSlotItem,
  WeeklyScheduleMap,
  DayConflictAnalysis,
  analyzeDayScheduleConflicts,
  formatHourLabel,
  formatHourShort,
  formatTotalRuntime,
} from './PlaylistScheduler';
import { SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';
import { parseCsvText } from '../utils/csvVideoCatalog';
import { ChannelId } from '../types';

interface CsvScheduleBulkImporterProps {
  onImportToLibrary: (assets: StudioMediaAsset[]) => void;
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

type ImportMode = 'merge' | 'replace';
type RowFilter = 'all' | 'issues' | 'ready';

interface StagedCsvRow {
  rowId: string;
  rowNumber: number;
  selected: boolean;
  title: string;
  day: BroadcastDay;
  hour: number;
  duration: string;
  durationSeconds: number;
  category: StudioMediaAsset['category'];
  rightsStatus: ScheduledSlotItem['rightsStatus'];
  sourceUrl: string;
  includeStearSafeAdBreak: boolean;
  blockingErrors: string[];
  warnings: string[];
}

const CATEGORIES: StudioMediaAsset['category'][] = [
  'Entertainment',
  'Real Estate',
  'Radio & Music',
  'Commercial',
  'Safety Dispatch',
];

const BLOCKED_URL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /tvstartup\.(com|net|io)|tvstartupengine\.com|dynalinks\.app/i, reason: 'Cancelled TVStartup CDN link blocked' },
  { pattern: /jmp2\.uk|dulo\.cx|mediatailor\..*rakutentv/i, reason: 'Scraped third-party FAST proxy / piracy domain blocked' },
  { pattern: /^https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\//i, reason: 'Unlicensed raw-IP IPTV stream blocked' },
  {
    pattern: /(comedy_central|disney_junior|babyshark|starzcinema|espn|hbo|lifetime_movie|pluto\.tv)/i,
    reason: 'Unlicensed commercial cable / studio network feed blocked',
  },
];

const SAMPLE_BROADCAST_CSV = [
  'title,day,hour,duration,category,rights_status,stream_url,ad_break',
  '"Detroit Morning Market & Commercial Land Briefing (Jeanell Land)",Saturday,07:00,00:48:00,Real Estate,original,https://tearschannel.online/streams/morning-market.m3u8,true',
  '"His Girl Friday (1940) — Classic Public Domain Feature",Saturday,09:00,01:31:55,Entertainment,public-domain,https://archive.org/download/his_girl_friday/his_girl_friday_512kb.mp4,true',
  '"S.T.E.A.R.Safe Highway Sensor Alert & Fleet Dispatch Demo",Saturday,10:00,00:35:00,Safety Dispatch,original,https://stearsafe.com/media/safety-dispatch.mp4,true',
  '"Woodward Corridor Commercial Development Site Walk",Saturday,11:00,00:42:00,Real Estate,original,https://tearschannel.online/streams/woodward-walk.m3u8,true',
  '"T.E.A.R.adio Midday Detroit Soul & Independent Artist Hour",Saturday,13:00,00:55:00,Radio & Music,licensed,https://tearschannel.online/streams/detroit-soul-midday.m3u8,true',
  '"Metro Detroit Small Business 60s Prime Commercial Spot",Saturday,15:00,00:01:00,Commercial,original,https://tearschannel.online/ads/detroit-spotlight-60.mp4,false',
  '"Prelinger Detroit Industrial Heritage Archive (1956)",Saturday,16:00,00:44:00,Entertainment,public-domain,https://archive.org/download/detroit_heritage/detroit_1956.mp4,true',
  '"Evening Real Estate Investor Roundtable w/ All Your Needs Reality",Saturday,18:00,00:52:00,Real Estate,original,https://tearschannel.online/streams/investor-roundtable.m3u8,true',
  '"Night of the Living Dead (1968) — Restored Public Domain Cinema",Saturday,23:00,01:35:00,Entertainment,public-domain,https://archive.org/download/night_of_the_living_dead/night_of_the_living_dead_512kb.mp4,true',
].join('\n');

const TEMPLATE_CSV = [
  'title,day,hour,duration,category,rights_status,stream_url,ad_break',
  '"T.E.A.R.S. Morning Detroit Real Estate Walkthrough",Monday,08:00,00:45:00,Real Estate,original,https://tearschannel.online/streams/morning-walkthrough.m3u8,true',
  '"Classic Public Domain Feature — Charade (1963)",Monday,10:00,01:53:00,Entertainment,public-domain,https://archive.org/download/charade_1963/charade_512kb.mp4,true',
  '"T.E.A.R.adio Independent Detroit Soul Showcase",Monday,12:00,00:55:00,Radio & Music,licensed,https://tearschannel.online/streams/soul-showcase.m3u8,true',
  '"S.T.E.A.R.Safe Technologies Commercial Break (30s)",Monday,13:00,00:00:30,Commercial,original,https://stearsafe.com/ads/spot-30.mp4,false',
  '"Highway Driver Safety & Emergency Dispatch Special",Monday,15:00,00:38:00,Safety Dispatch,original,https://tearschannel.online/streams/safety-special.mp4,true',
].join('\n');

function createEmptyWeeklySchedule(): WeeklyScheduleMap {
  const weekly = {} as WeeklyScheduleMap;
  for (const day of DAYS) {
    weekly[day] = { status: 'DRAFT', slots: {} };
  }
  return weekly;
}

function loadCurrentWeeklySchedule(): WeeklyScheduleMap {
  try {
    const raw = localStorage.getItem(PLAYLIST_SCHEDULER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WeeklyScheduleMap;
      if (parsed && parsed.Monday && parsed.Saturday) {
        return parsed;
      }
    }
  } catch {
    // ignore storage read errors
  }
  return createEmptyWeeklySchedule();
}

function parseFlexibleDay(raw: string, fallback: BroadcastDay): BroadcastDay {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return fallback;
  const match = DAYS.find(
    (d) => d.toLowerCase() === normalized || d.slice(0, 3).toLowerCase() === normalized.slice(0, 3)
  );
  return match || fallback;
}

function parseFlexibleHour(raw: string): { hour: number | null; error?: string } {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return { hour: null };

  // Integer 0..23
  if (/^\d{1,2}$/.test(cleaned)) {
    const num = Number(cleaned);
    if (num >= 0 && num <= 23) return { hour: num };
    return { hour: null, error: `Hour "${raw}" must be between 0 and 23` };
  }

  // 12-hour format: e.g. "2:00 PM", "12am", "8:30 AM"
  const ampmMatch = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const meridiem = ampmMatch[3];
    if (h < 1 || h > 12) return { hour: null, error: `Invalid 12h clock time "${raw}"` };
    if (meridiem === 'am') h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
    return { hour: h };
  }

  // 24-hour format: e.g. "08:00", "14:30", "23:00:00"
  const h24Match = cleaned.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24Match) {
    const h = Number(h24Match[1]);
    const m = Number(h24Match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { hour: h };
    return { hour: null, error: `Invalid 24h clock time "${raw}"` };
  }

  return { hour: null, error: `Unrecognized start hour "${raw}"` };
}

function parseFlexibleDuration(raw: string): { seconds: number; formatted: string; error?: string } {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return { seconds: 0, formatted: '00:00', error: 'Missing duration (expected HH:MM:SS, MM:SS, or minutes)' };
  }

  // Colon format HH:MM:SS or MM:SS
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => Number(p));
    if (parts.some((n) => Number.isNaN(n) || n < 0)) {
      return { seconds: 0, formatted: raw, error: `Invalid duration "${raw}"` };
    }
    let total = 0;
    if (parts.length === 3) total = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) total = parts[0] * 60 + parts[1];
    else return { seconds: 0, formatted: raw, error: `Invalid duration "${raw}"` };

    if (total <= 0) return { seconds: 0, formatted: raw, error: 'Duration must be greater than 0 seconds' };
    if (total > DAY_CYCLE_SECONDS) {
      return { seconds: total, formatted: raw, error: 'Single video exceeds 24-hour cycle (86,400s)' };
    }
    return { seconds: total, formatted: formatDurationClock(total) };
  }

  // Numeric minutes e.g. "45", "45m", "45 min"
  const minMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*(m|min|mins|minutes)?$/);
  if (minMatch) {
    const total = Math.round(Number(minMatch[1]) * 60);
    if (total <= 0) return { seconds: 0, formatted: raw, error: 'Duration must be greater than 0' };
    if (total > DAY_CYCLE_SECONDS) {
      return { seconds: total, formatted: formatDurationClock(total), error: 'Single video exceeds 24-hour cycle' };
    }
    return { seconds: total, formatted: formatDurationClock(total) };
  }

  // Seconds e.g. "30s"
  const secMatch = cleaned.match(/^(\d+)\s*(s|sec|secs|seconds)$/);
  if (secMatch) {
    const total = Number(secMatch[1]);
    if (total <= 0) return { seconds: 0, formatted: raw, error: 'Duration must be greater than 0' };
    return { seconds: total, formatted: formatDurationClock(total) };
  }

  return { seconds: 0, formatted: raw, error: `Invalid duration format "${raw}"` };
}

function formatDurationClock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeCategory(raw: string): StudioMediaAsset['category'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('real estate') || lower.includes('land') || lower.includes('mls') || lower.includes('property')) {
    return 'Real Estate';
  }
  if (lower.includes('radio') || lower.includes('music') || lower.includes('soul') || lower.includes('audio')) {
    return 'Radio & Music';
  }
  if (lower.includes('commercial') || lower.includes('ad') || lower.includes('sponsor') || lower.includes('spot')) {
    return 'Commercial';
  }
  if (lower.includes('safety') || lower.includes('dispatch') || lower.includes('stearsafe') || lower.includes('alert')) {
    return 'Safety Dispatch';
  }
  return 'Entertainment';
}

function normalizeRights(raw: string, url: string): ScheduledSlotItem['rightsStatus'] {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('public domain') || lower.includes('public-domain') || lower.includes('cc-by') || lower.includes('archive')) {
    return 'public-domain';
  }
  if (lower.includes('license') || lower.includes('cleared') || lower.includes('release')) {
    return 'licensed';
  }
  if (lower.includes('youtube') || lower.includes('yt')) {
    return 'public-youtube';
  }
  if (lower.includes('original') || lower.includes('tears') || lower.includes('owned')) {
    return 'original';
  }
  if (/youtube\.com|youtu\.be/i.test(url)) return 'public-youtube';
  if (/archive\.org/i.test(url)) return 'public-domain';
  return 'original';
}

function validateStreamUrl(url: string): { blockingError?: string; warning?: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { warning: 'No stream URL attached (scheduled as metadata slot)' };
  }
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    return { blockingError: 'Stream URL must start with https:// or http://' };
  }
  for (const rule of BLOCKED_URL_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      return { blockingError: rule.reason };
    }
  }
  if (trimmed.startsWith('http://')) {
    return { warning: 'Non-HTTPS URL (upgrade to https:// for Roku/Apple TV playout)' };
  }
  return {};
}

function parseBooleanFlag(raw: string, defaultValue: boolean): boolean {
  const lower = raw.trim().toLowerCase();
  if (!lower) return defaultValue;
  if (['true', 'yes', '1', 'y', 'on'].includes(lower)) return true;
  if (['false', 'no', '0', 'n', 'off'].includes(lower)) return false;
  return defaultValue;
}

function mapCategoryToChannelId(category: StudioMediaAsset['category']): ChannelId {
  switch (category) {
    case 'Real Estate':
      return 'real-estate-tv';
    case 'Radio & Music':
      return 'tear-radio';
    case 'Commercial':
      return 'business-spotlight';
    default:
      return 'tears-prime';
  }
}

export const CsvScheduleBulkImporter: React.FC<CsvScheduleBulkImporterProps> = ({
  onImportToLibrary,
  onOpenScheduler,
  onNotify,
}) => {
  const todayDay: BroadcastDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';

  const [currentSchedule, setCurrentSchedule] = useState<WeeklyScheduleMap>(() =>
    loadCurrentWeeklySchedule()
  );
  const [defaultTargetDay, setDefaultTargetDay] = useState<BroadcastDay>(todayDay);
  const [overrideAllDays, setOverrideAllDays] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [syncToMediaLibrary, setSyncToMediaLibrary] = useState(true);
  const [stagedRows, setStagedRows] = useState<StagedCsvRow[]>([]);
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [rawCsvInput, setRawCsvInput] = useState('');
  const [isDragActive, setIsDragActive] = useState(false);
  const [inspectDay, setInspectDay] = useState<BroadcastDay>(todayDay);
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastImportSummary, setLastImportSummary] = useState<{
    importedCount: number;
    daysAffected: BroadcastDay[];
    librarySynced: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stay synced with live 24-hour Playlist Scheduler changes
  useEffect(() => {
    const syncSchedule = () => setCurrentSchedule(loadCurrentWeeklySchedule());
    window.addEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
    window.addEventListener('storage', syncSchedule);
    return () => {
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
      window.removeEventListener('storage', syncSchedule);
    };
  }, []);

  const parseAndStageCsv = (csvText: string, label: string) => {
    const matrix = parseCsvText(csvText);
    if (matrix.length < 2) {
      onNotify('CSV must include a header row and at least one video metadata row.');
      return;
    }

    const headers = matrix[0].map((h) => h.trim().toLowerCase());
    const findCol = (keywords: string[]) =>
      headers.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

    const idx = {
      title: Math.max(0, findCol(['title', 'video_title', 'show', 'program', 'name'])),
      day: findCol(['day', 'weekday', 'broadcast_day']),
      hour: findCol(['hour', 'start_hour', 'start_time', 'slot', 'time']),
      duration: findCol(['duration', 'length', 'runtime']),
      category: findCol(['category', 'genre', 'vertical']),
      rights: findCol(['rights_status', 'rights', 'license', 'clearance']),
      url: findCol(['stream_url', 'video_url', 'm3u8', 'url', 'link', 'source']),
      adBreak: findCol(['ad_break', 'stearsafe', 'include_ad', 'ad']),
    };

    const nextHourCursorByDay: Record<string, number> = {};

    const parsedRows: StagedCsvRow[] = matrix.slice(1).map((cols, i) => {
      const title = (cols[idx.title] || '').trim();
      const rawDay = idx.day >= 0 ? cols[idx.day] || '' : '';
      const rawHour = idx.hour >= 0 ? cols[idx.hour] || '' : '';
      const rawDuration = idx.duration >= 0 ? cols[idx.duration] || '' : '';
      const rawCategory = idx.category >= 0 ? cols[idx.category] || '' : '';
      const rawRights = idx.rights >= 0 ? cols[idx.rights] || '' : '';
      const rawUrl = idx.url >= 0 ? (cols[idx.url] || '').trim() : '';
      const rawAd = idx.adBreak >= 0 ? cols[idx.adBreak] || '' : '';

      const day = overrideAllDays ? defaultTargetDay : parseFlexibleDay(rawDay, defaultTargetDay);
      const blockingErrors: string[] = [];
      const warnings: string[] = [];

      if (!title) {
        blockingErrors.push('Missing video title');
      }

      const durResult = parseFlexibleDuration(rawDuration || '00:30:00');
      if (!rawDuration.trim()) {
        warnings.push('No duration column — defaulted to 30m');
      }
      if (durResult.error) {
        blockingErrors.push(durResult.error);
      }

      const hourResult = parseFlexibleHour(rawHour);
      let assignedHour = 0;
      if (hourResult.error) {
        blockingErrors.push(hourResult.error);
      } else if (hourResult.hour !== null) {
        assignedHour = hourResult.hour;
      } else {
        const cursor = nextHourCursorByDay[day] ?? 6;
        assignedHour = Math.min(23, cursor);
        nextHourCursorByDay[day] = Math.min(23, assignedHour + Math.max(1, Math.ceil(durResult.seconds / 3600)));
        warnings.push(`No start hour provided — placed at ${formatHourLabel(assignedHour)}`);
      }

      const category = normalizeCategory(rawCategory);
      const rightsStatus = normalizeRights(rawRights, rawUrl);
      const urlCheck = validateStreamUrl(rawUrl);
      if (urlCheck.blockingError) blockingErrors.push(urlCheck.blockingError);
      if (urlCheck.warning) warnings.push(urlCheck.warning);
      if (rightsStatus === 'public-youtube') {
        warnings.push('Public YouTube rights — excluded from direct Roku/OTT export & VAST ads');
      }

      const includeStearSafeAdBreak = parseBooleanFlag(rawAd, category !== 'Commercial');

      return {
        rowId: `csv-row-${Date.now()}-${i}`,
        rowNumber: i + 2,
        selected: blockingErrors.length === 0,
        title: title || `Untitled Row ${i + 2}`,
        day,
        hour: assignedHour,
        duration: durResult.formatted,
        durationSeconds: durResult.seconds,
        category,
        rightsStatus,
        sourceUrl: rawUrl,
        includeStearSafeAdBreak,
        blockingErrors,
        warnings,
      };
    });

    setStagedRows(parsedRows);
    setSourceFileName(label);
    setLastImportSummary(null);
    if (parsedRows.length > 0) {
      setInspectDay(parsedRows[0].day);
    }
    onNotify(`Parsed ${parsedRows.length} rows from ${label} and validated against your 24-hour cycle.`);
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      onNotify('Please select a valid .csv file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      parseAndStageCsv(String(reader.result || ''), file.name);
    };
    reader.readAsText(file);
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
    const file = e.dataTransfer.files?.[0];
    handleFileChange(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tears-24h-schedule-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Downloaded T.E.A.R.S. 24-hour CSV schedule template.');
  };

  // Compute effective day per row (respecting overrideAllDays)
  const effectiveRows = useMemo(() => {
    return stagedRows.map((row) => ({
      ...row,
      day: overrideAllDays ? defaultTargetDay : row.day,
    }));
  }, [stagedRows, overrideAllDays, defaultTargetDay]);

  // Build projected 24-hour schedule per day and run exact 24-hour cycle conflict analysis
  const projection = useMemo(() => {
    const affectedDaySet = new Set<BroadcastDay>();
    effectiveRows.forEach((r) => affectedDaySet.add(r.day));
    if (affectedDaySet.size === 0) affectedDaySet.add(defaultTargetDay);
    const affectedDays = DAYS.filter((d) => affectedDaySet.has(d));

    const projectedSlotsByDay: Record<BroadcastDay, Record<number, ScheduledSlotItem[]>> = {} as Record<
      BroadcastDay,
      Record<number, ScheduledSlotItem[]>
    >;
    const existingCountByDayHour: Record<string, number> = {};
    const incomingCountByDayHour: Record<string, number> = {};
    const analysisByDay: Record<BroadcastDay, DayConflictAnalysis> = {} as Record<
      BroadcastDay,
      DayConflictAnalysis
    >;

    for (const day of affectedDays) {
      const baseSlots: Record<number, ScheduledSlotItem[]> = {};
      if (importMode === 'merge') {
        const existingDay = currentSchedule[day]?.slots || {};
        for (const hr of HOURS) {
          if (existingDay[hr] && existingDay[hr].length > 0) {
            baseSlots[hr] = [...existingDay[hr]];
            existingCountByDayHour[`${day}-${hr}`] = existingDay[hr].length;
          }
        }
      }

      for (const row of effectiveRows) {
        if (row.day !== day || !row.selected || row.blockingErrors.length > 0) continue;
        const incomingItem: ScheduledSlotItem = {
          instanceId: `staged-${row.rowId}`,
          assetId: `csv-import-${row.rowId}`,
          title: row.title,
          duration: row.duration,
          durationSeconds: row.durationSeconds,
          category: row.category,
          rightsStatus: row.rightsStatus,
          sourceUrl: row.sourceUrl || undefined,
          includeStearSafeAdBreak: row.includeStearSafeAdBreak,
        };
        baseSlots[row.hour] = [...(baseSlots[row.hour] || []), incomingItem];
        incomingCountByDayHour[`${day}-${row.hour}`] = (incomingCountByDayHour[`${day}-${row.hour}`] || 0) + 1;
      }

      projectedSlotsByDay[day] = baseSlots;
      analysisByDay[day] = analyzeDayScheduleConflicts(baseSlots);
    }

    // Annotate each row with cycle validation results against its day's projected 24-hour cycle
    const rowValidation = new Map<
      string,
      {
        cycleConflicts: string[];
        hasExistingInSlot: boolean;
        status: 'blocked' | 'conflict' | 'warning' | 'ready';
      }
    >();

    for (const row of effectiveRows) {
      const dayAnalysis = analysisByDay[row.day];
      const slotInfo = dayAnalysis?.perHour[row.hour];
      const existingInSlot = existingCountByDayHour[`${row.day}-${row.hour}`] || 0;
      const cycleConflicts: string[] = [];

      if (row.selected && row.blockingErrors.length === 0 && slotInfo) {
        if (slotInfo.hasConflict) {
          cycleConflicts.push(...slotInfo.reasons);
        }
        if (importMode === 'merge' && existingInSlot > 0 && slotInfo.durationSeconds > 3600) {
          cycleConflicts.push(
            `Combined with ${existingInSlot} existing item(s) at ${formatHourLabel(row.hour)}, slot exceeds 60m`
          );
        }
      }

      let status: 'blocked' | 'conflict' | 'warning' | 'ready' = 'ready';
      if (row.blockingErrors.length > 0) status = 'blocked';
      else if (cycleConflicts.length > 0) status = 'conflict';
      else if (row.warnings.length > 0) status = 'warning';

      rowValidation.set(row.rowId, {
        cycleConflicts,
        hasExistingInSlot: importMode === 'merge' && existingInSlot > 0,
        status,
      });
    }

    const selectedRows = effectiveRows.filter((r) => r.selected && r.blockingErrors.length === 0);
    const blockedCount = effectiveRows.filter((r) => r.blockingErrors.length > 0).length;
    const conflictRowCount = effectiveRows.filter(
      (r) => rowValidation.get(r.rowId)?.status === 'conflict'
    ).length;
    const youtubeRowCount = selectedRows.filter((r) => r.rightsStatus === 'public-youtube').length;
    const totalConflictHoursAcrossDays = affectedDays.reduce(
      (acc, d) => acc + (analysisByDay[d]?.conflictHours.length || 0),
      0
    );

    return {
      affectedDays,
      projectedSlotsByDay,
      existingCountByDayHour,
      incomingCountByDayHour,
      analysisByDay,
      rowValidation,
      selectedRows,
      blockedCount,
      conflictRowCount,
      youtubeRowCount,
      totalConflictHoursAcrossDays,
    };
  }, [effectiveRows, importMode, currentSchedule, defaultTargetDay]);

  const activeInspectDay: BroadcastDay = projection.affectedDays.includes(inspectDay)
    ? inspectDay
    : projection.affectedDays[0] || defaultTargetDay;

  const activeDayAnalysis = projection.analysisByDay[activeInspectDay];

  const updateRow = (rowId: string, updater: (row: StagedCsvRow) => StagedCsvRow) => {
    setStagedRows((prev) => prev.map((r) => (r.rowId === rowId ? updater(r) : r)));
  };

  const removeRow = (rowId: string) => {
    setStagedRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  // Auto-Fit colliding/overflowing rows into open non-overlapping 24-hour slots
  const handleAutoFitOpenSlots = () => {
    let movedCount = 0;
    let uncheckedOverflowCount = 0;

    setStagedRows((prev) => {
      // Track occupied hours per day starting from existing schedule if merging
      const occupiedHoursByDay = new Map<BroadcastDay, Set<number>>();
      const cumulativeSecByDay = new Map<BroadcastDay, number>();

      for (const day of DAYS) {
        const occupied = new Set<number>();
        let dayTotal = 0;
        if (importMode === 'merge') {
          const slots = currentSchedule[day]?.slots || {};
          for (const hr of HOURS) {
            const items = slots[hr] || [];
            if (items.length === 0) continue;
            const dur = items.reduce(
              (acc, item) => acc + item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0),
              0
            );
            dayTotal += dur;
            const span = Math.max(1, Math.ceil(dur / 3600));
            for (let k = 0; k < span && hr + k < 24; k++) occupied.add(hr + k);
          }
        }
        occupiedHoursByDay.set(day, occupied);
        cumulativeSecByDay.set(day, dayTotal);
      }

      return prev.map((row) => {
        if (!row.selected || row.blockingErrors.length > 0) return row;
        const targetDay = overrideAllDays ? defaultTargetDay : row.day;
        const occupied = occupiedHoursByDay.get(targetDay)!;
        const dayTotal = cumulativeSecByDay.get(targetDay) || 0;
        const itemDur = row.durationSeconds + (row.includeStearSafeAdBreak ? 30 : 0);
        const span = Math.max(1, Math.ceil(itemDur / 3600));

        const canPlaceAt = (startHr: number) => {
          if (startHr < 0 || startHr + span > 24) return false;
          if (startHr * 3600 + itemDur > DAY_CYCLE_SECONDS) return false;
          if (dayTotal + itemDur > DAY_CYCLE_SECONDS) return false;
          for (let k = 0; k < span; k++) {
            if (occupied.has(startHr + k)) return false;
          }
          return true;
        };

        let chosenHour: number | null = null;
        if (canPlaceAt(row.hour)) {
          chosenHour = row.hour;
        } else {
          // Search forward then wrap from 00:00
          for (let offset = 1; offset < 24; offset++) {
            const candidate = (row.hour + offset) % 24;
            if (canPlaceAt(candidate)) {
              chosenHour = candidate;
              break;
            }
          }
        }

        if (chosenHour !== null) {
          for (let k = 0; k < span; k++) occupied.add(chosenHour + k);
          cumulativeSecByDay.set(targetDay, dayTotal + itemDur);
          if (chosenHour !== row.hour) movedCount++;
          return { ...row, day: targetDay, hour: chosenHour };
        }

        uncheckedOverflowCount++;
        return { ...row, selected: false };
      });
    });

    onNotify(
      `Auto-Fit complete: reassigned ${movedCount} row(s) into open 24h slots${
        uncheckedOverflowCount > 0
          ? ` and unchecked ${uncheckedOverflowCount} row(s) that exceeded 24h capacity`
          : ''
      }.`
    );
  };

  const handleCommitImport = () => {
    const validSelected = projection.selectedRows;
    if (validSelected.length === 0) {
      onNotify('Select at least one valid CSV row to import into the 24-hour playlist schedule.');
      return;
    }

    const latestSchedule = loadCurrentWeeklySchedule();
    const updatedSchedule: WeeklyScheduleMap = { ...latestSchedule };
    const touchedDays = new Set<BroadcastDay>();

    for (const day of projection.affectedDays) {
      const rowsForDay = validSelected.filter((r) => r.day === day);
      if (rowsForDay.length === 0) continue;
      touchedDays.add(day);

      const baseSlots: Record<number, ScheduledSlotItem[]> =
        importMode === 'merge' ? { ...(latestSchedule[day]?.slots || {}) } : {};

      for (const row of rowsForDay) {
        const assetId = `csv-bulk-${Date.now()}-${row.rowNumber}-${Math.random().toString(36).slice(2, 6)}`;
        const newSlotItem: ScheduledSlotItem = {
          instanceId: `slot-${assetId}`,
          assetId,
          title: row.title,
          duration: row.duration,
          durationSeconds: row.durationSeconds,
          category: row.category,
          rightsStatus: row.rightsStatus,
          sourceUrl: row.sourceUrl || undefined,
          includeStearSafeAdBreak: row.includeStearSafeAdBreak,
        };
        baseSlots[row.hour] = [...(baseSlots[row.hour] || []), newSlotItem];
      }

      updatedSchedule[day] = {
        status:
          latestSchedule[day]?.status === 'NOW PLAYING' ? 'NOW PLAYING' : 'SCHEDULED',
        slots: baseSlots,
      };
    }

    try {
      localStorage.setItem(PLAYLIST_SCHEDULER_STORAGE_KEY, JSON.stringify(updatedSchedule));
      window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT));
      setCurrentSchedule(updatedSchedule);
    } catch {
      onNotify('Unable to save schedule to browser storage (quota exceeded).');
      return;
    }

    let librarySynced = 0;
    if (syncToMediaLibrary) {
      const todayIso = new Date().toISOString().split('T')[0];
      const newLibraryAssets: StudioMediaAsset[] = validSelected.map((row) => ({
        id: `csv-lib-${row.rowNumber}-${row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`,
        title: row.title,
        source: row.sourceUrl.toLowerCase().includes('.m3u8')
          ? 'External M3U8 Feed'
          : row.rightsStatus === 'public-domain'
          ? 'Internet Archive (Public Domain)'
          : row.rightsStatus === 'public-youtube'
          ? 'YouTube Ingest'
          : 'Direct Upload',
        sourceUrl: row.sourceUrl || undefined,
        category: row.category,
        channelId: mapCategoryToChannelId(row.category),
        duration: row.duration,
        resolution: row.sourceUrl.toLowerCase().includes('.m3u8') ? 'HLS Adaptive' : '1080p HD',
        fileSize: row.sourceUrl ? 'Cloud Stream' : 'Metadata Entry',
        uploadDate: todayIso,
        views: 0,
        status: 'Published',
        mlsTagged: row.category === 'Real Estate',
        rightsStatus: row.rightsStatus,
        licenseLabel:
          row.rightsStatus === 'original'
            ? 'T.E.A.R.S. Original'
            : row.rightsStatus === 'public-domain'
            ? 'Public Domain'
            : row.rightsStatus === 'licensed'
            ? 'Creator Licensed'
            : 'Public YouTube Only',
      }));
      onImportToLibrary(newLibraryAssets);
      librarySynced = newLibraryAssets.length;
    }

    const daysArray = DAYS.filter((d) => touchedDays.has(d));
    setLastImportSummary({
      importedCount: validSelected.length,
      daysAffected: daysArray,
      librarySynced,
    });
    onNotify(
      `Bulk-imported ${validSelected.length} video(s) into ${daysArray.join(', ')} 24-hour playlist schedule.`
    );
  };

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return effectiveRows.filter((row) => {
      const val = projection.rowValidation.get(row.rowId);
      if (rowFilter === 'issues' && val?.status === 'ready') return false;
      if (rowFilter === 'ready' && val?.status !== 'ready') return false;
      if (q) {
        return (
          row.title.toLowerCase().includes(q) ||
          row.category.toLowerCase().includes(q) ||
          row.day.toLowerCase().includes(q) ||
          row.sourceUrl.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [effectiveRows, projection.rowValidation, rowFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400">
            Bulk Metadata Ingest · Live 24-Hour Broadcast Cycle Validation
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Bulk CSV Playlist Schedule Importer
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Upload or paste a CSV spreadsheet of videos to stage multiple programs into your 24-hour lineup at once.
            Every row is validated against your existing hourly slots, midnight boundaries, and broadcast rights before
            committing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Download CSV Template</span>
          </button>

          <button
            type="button"
            onClick={() => parseAndStageCsv(SAMPLE_BROADCAST_CSV, 'sample-saturday-24h-lineup.csv')}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Load Sample 24h CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-3.5 py-2 rounded-lg bg-[#1b5fa8] hover:bg-[#2370c2] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Open 24h Scheduler</span>
          </button>
        </div>
      </div>

      {/* Post-Import Confirmation Banner */}
      {lastImportSummary && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-950/35 border border-emerald-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white">
                Imported {lastImportSummary.importedCount} videos into your 24-hour playlist schedule
              </div>
              <div className="text-xs text-emerald-200/90 font-mono tabular-nums">
                Updated: {lastImportSummary.daysAffected.join(', ')}
                {lastImportSummary.librarySynced > 0 && ` · Synced ${lastImportSummary.librarySynced} assets to Studio Library`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Inspect in Playlist Scheduler</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload Dropzone + Configuration Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: CSV File Upload / Paste Panel */}
        <div className="lg:col-span-7 p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Step 1 · Select or Paste CSV File</span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setPasteMode(false)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  !pasteMode ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setPasteMode(true)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  pasteMode ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Paste CSV Text
              </button>
            </div>
          </div>

          {!pasteMode ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragActive(true);
              }}
              onDragLeave={() => setIsDragActive(false)}
              onDrop={handleDropFile}
              onClick={() => fileInputRef.current?.click()}
              className={`flex-1 min-h-[168px] rounded-xl border-2 border-dashed transition-colors cursor-pointer p-6 flex flex-col items-center justify-center text-center gap-2 ${
                isDragActive
                  ? 'border-amber-400 bg-amber-400/10'
                  : 'border-slate-700 hover:border-emerald-400/70 bg-slate-950/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  handleFileChange(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <Upload className="w-7 h-7 text-emerald-400" />
              <div className="text-sm font-semibold text-white">
                {sourceFileName ? `Loaded: ${sourceFileName}` : 'Drop your .csv playlist file here or click to browse'}
              </div>
              <p className="text-xs text-slate-400 max-w-md">
                Columns auto-detected: <span className="font-mono text-slate-300">title, day, hour, duration, category, rights_status, stream_url, ad_break</span>
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 flex-1 flex flex-col">
              <textarea
                value={rawCsvInput}
                onChange={(e) => setRawCsvInput(e.target.value)}
                rows={6}
                placeholder={'title,day,hour,duration,category,rights_status,stream_url,ad_break\n"Detroit Real Estate Show",Saturday,08:00,00:45:00,Real Estate,original,https://tearschannel.online/show.m3u8,true'}
                className="w-full flex-1 px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Supports RFC-4180 quoted commas and HH:MM:SS or MM:SS runtimes.</span>
                <button
                  type="button"
                  onClick={() => parseAndStageCsv(rawCsvInput, 'pasted-schedule.csv')}
                  disabled={!rawCsvInput.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Parse &amp; Validate CSV
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Target Day & 24-Hour Merge Rules */}
        <div className="lg:col-span-5 p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="text-xs font-semibold text-white">
              Step 2 · 24-Hour Cycle Placement Rules
            </div>

            <div className="space-y-1.5">
              <label htmlFor="csv-target-day" className="block text-xs text-slate-400">
                Default Target Broadcast Day
              </label>
              <select
                id="csv-target-day"
                value={defaultTargetDay}
                onChange={(e) => {
                  const next = e.target.value as BroadcastDay;
                  setDefaultTargetDay(next);
                  setInspectDay(next);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {DAYS.map((day) => {
                  const existingCount = Object.values(currentSchedule[day]?.slots || {}).reduce(
                    (acc, arr) => acc + arr.length,
                    0
                  );
                  return (
                    <option key={day} value={day}>
                      {day} ({existingCount} currently scheduled)
                    </option>
                  );
                })}
              </select>
              <label className="flex items-center gap-2 pt-1 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideAllDays}
                  onChange={(e) => setOverrideAllDays(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-amber-400 focus:ring-amber-400"
                />
                <span>Assign all CSV rows to {defaultTargetDay} (ignore CSV day column)</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs text-slate-400">Conflict Check Mode</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    importMode === 'merge'
                      ? 'bg-[#1b5fa8] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Merge with Current 24h
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    importMode === 'replace'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Replace Target Day(s)
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                {importMode === 'merge'
                  ? 'Validates incoming rows alongside programs already scheduled in your live 24-hour cycle.'
                  : 'Replaces the target day(s) cleanly and validates incoming rows against an empty 24-hour cycle.'}
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={syncToMediaLibrary}
                onChange={(e) => setSyncToMediaLibrary(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-400 focus:ring-emerald-400"
              />
              <span>Also add imported video metadata to Studio Video Library</span>
            </label>
          </div>
        </div>
      </div>

      {/* Empty State vs Staged Validation Workbench */}
      {stagedRows.length === 0 ? (
        <div className="p-8 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="w-4 h-4 text-slate-400" />
              <span>No CSV rows staged yet</span>
            </div>
            <p className="text-xs text-slate-400 max-w-xl leading-relaxed">
              Upload a CSV spreadsheet or load the sample 24-hour lineup to preview live slot conflict detection,
              midnight boundary checks, and rights verification before updating your schedule.
            </p>
          </div>
          <button
            type="button"
            onClick={() => parseAndStageCsv(SAMPLE_BROADCAST_CSV, 'sample-saturday-24h-lineup.csv')}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Load Sample 24h CSV
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 4-Column KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 block">Staged Videos Selected</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {projection.selectedRows.length}
                <span className="text-sm font-normal text-slate-500"> / {effectiveRows.length}</span>
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {projection.affectedDays.join(', ')}
              </span>
            </div>

            <div
              className={`p-4 rounded-xl border ${
                activeDayAnalysis?.exceeds24hTotal
                  ? 'bg-red-950/30 border-red-500/60'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              <span className="text-xs text-slate-400 block">
                Projected Runtime ({activeInspectDay})
              </span>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  activeDayAnalysis?.exceeds24hTotal ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                {formatTotalRuntime(activeDayAnalysis?.totalSeconds || 0)}
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 mt-1 block">
                {activeDayAnalysis?.exceeds24hTotal
                  ? `Exceeds 24h cycle by +${formatTotalRuntime(activeDayAnalysis.cycleOverflowSeconds)}`
                  : `Fits within 24h 00m cycle`}
              </span>
            </div>

            <div
              className={`p-4 rounded-xl border ${
                projection.totalConflictHoursAcrossDays > 0 || projection.blockedCount > 0
                  ? 'bg-red-950/30 border-red-500/60'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              <span className="text-xs text-slate-400 block">24h Cycle Validation</span>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  projection.totalConflictHoursAcrossDays > 0 || projection.blockedCount > 0
                    ? 'text-red-400'
                    : 'text-emerald-400'
                }`}
              >
                {projection.totalConflictHoursAcrossDays === 0 && projection.blockedCount === 0
                  ? 'Clear'
                  : `${projection.conflictRowCount + projection.blockedCount} Flagged`}
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block font-mono tabular-nums">
                {projection.totalConflictHoursAcrossDays} conflict slot(s) · {projection.blockedCount} blocked
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-400 block">OTT &amp; Ad Clearance</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {projection.selectedRows.length - projection.youtubeRowCount}
                <span className="text-sm font-normal text-slate-500"> cleared</span>
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block font-mono tabular-nums">
                {projection.youtubeRowCount > 0
                  ? `${projection.youtubeRowCount} YouTube-only excluded from OTT`
                  : '100% Roku / VAST ad eligible'}
              </span>
            </div>
          </div>

          {/* Live 24-Hour Projection Bar for Selected Day */}
          <div
            className={`p-4 sm:p-5 rounded-xl border space-y-3 ${
              activeDayAnalysis && (activeDayAnalysis.conflictHours.length > 0 || activeDayAnalysis.exceeds24hTotal)
                ? 'bg-red-950/15 border-red-500/50'
                : 'bg-slate-950 border-slate-800'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Clock
                  className={`w-4 h-4 shrink-0 ${
                    activeDayAnalysis?.conflictHours.length ? 'text-red-400' : 'text-emerald-400'
                  }`}
                />
                <span className="font-semibold text-white">
                  Projected 24-Hour Cycle Preview ({importMode === 'merge' ? 'Existing + CSV' : 'CSV Replace'})
                </span>
                {projection.affectedDays.length > 1 && (
                  <div className="flex items-center gap-1 ml-2">
                    {projection.affectedDays.map((d) => {
                      const dConflicts = projection.analysisByDay[d]?.conflictHours.length || 0;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setInspectDay(d)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                            activeInspectDay === d
                              ? dConflicts > 0
                                ? 'bg-red-600 text-white'
                                : 'bg-[#1b5fa8] text-white'
                              : dConflicts > 0
                              ? 'bg-red-950/60 text-red-300'
                              : 'bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          {d.slice(0, 3)}
                          {dConflicts > 0 ? `!` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {projection.totalConflictHoursAcrossDays > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoFitOpenSlots}
                    className="px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Auto-Fit to Open 24h Slots</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStagedRows([]);
                    setSourceFileName(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Staging</span>
                </button>
              </div>
            </div>

            {/* 24-Hour Visual Grid */}
            <div className="grid grid-cols-6 sm:grid-cols-12 xl:grid-cols-[repeat(24,minmax(0,1fr))] gap-1">
              {HOURS.map((hr) => {
                const slotInfo = activeDayAnalysis?.perHour[hr];
                const existingCnt = projection.existingCountByDayHour[`${activeInspectDay}-${hr}`] || 0;
                const incomingCnt = projection.incomingCountByDayHour[`${activeInspectDay}-${hr}`] || 0;
                const totalMin = Math.round((slotInfo?.durationSeconds || 0) / 60);
                const hasConflict = Boolean(slotInfo?.hasConflict);

                return (
                  <div
                    key={hr}
                    title={
                      hasConflict
                        ? `${formatHourLabel(hr)} — CONFLICT: ${slotInfo?.reasons.join(' | ')}`
                        : `${formatHourLabel(hr)} — Existing: ${existingCnt}, CSV: ${incomingCnt}, Total: ${totalMin}m`
                    }
                    className={`flex flex-col items-center justify-between p-1.5 rounded-md border min-h-[50px] ${
                      hasConflict
                        ? 'border-red-500/80 bg-red-950/65'
                        : incomingCnt > 0
                        ? 'border-cyan-500/60 bg-cyan-950/35'
                        : existingCnt > 0
                        ? 'border-emerald-500/35 bg-emerald-950/25'
                        : 'border-slate-800/80 bg-slate-900/40'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        hasConflict
                          ? 'text-red-200 font-bold'
                          : incomingCnt > 0
                          ? 'text-cyan-200 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      {formatHourShort(hr)}
                    </span>
                    <div className="w-full h-1.5 rounded-xs bg-slate-800 overflow-hidden mt-1">
                      <div
                        className={`h-full ${
                          hasConflict
                            ? 'bg-red-500'
                            : incomingCnt > 0
                            ? 'bg-cyan-400'
                            : existingCnt > 0
                            ? 'bg-emerald-500/80'
                            : 'bg-transparent'
                        }`}
                        style={{ width: `${Math.min(100, Math.round((totalMin / 60) * 100))}%` }}
                      />
                    </div>
                    <span
                      className={`text-[9px] font-mono tabular-nums mt-0.5 ${
                        hasConflict
                          ? 'text-red-300 font-semibold'
                          : incomingCnt > 0
                          ? 'text-cyan-300'
                          : 'text-slate-500'
                      }`}
                    >
                      {hasConflict ? `${totalMin}m!` : totalMin > 0 ? `${totalMin}m` : 'Open'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-cyan-300">Incoming CSV Slot</span>
                <span className="text-emerald-400">Existing Schedule Slot</span>
                <span className="text-red-400 font-medium">Red: Overlap / Exceeds 24h Cycle</span>
                <span className="text-slate-500">Open Hour</span>
              </div>

              {activeDayAnalysis && activeDayAnalysis.conflictHours.length > 0 && (
                <div className="flex items-center gap-1.5 text-red-300 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {activeDayAnalysis.conflictHours.length} conflicting slot(s) on {activeInspectDay} — adjust hours
                    below or click Auto-Fit
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Staging Table Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter staged CSV rows..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
                {(
                  [
                    { id: 'all', label: `All (${effectiveRows.length})` },
                    {
                      id: 'issues',
                      label: `Conflicts & Warnings (${
                        effectiveRows.filter((r) => projection.rowValidation.get(r.rowId)?.status !== 'ready').length
                      })`,
                    },
                    {
                      id: 'ready',
                      label: `Clean Ready (${
                        effectiveRows.filter((r) => projection.rowValidation.get(r.rowId)?.status === 'ready').length
                      })`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRowFilter(tab.id)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      rowFilter === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={projection.selectedRows.length === 0}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  Import {projection.selectedRows.length} Video{projection.selectedRows.length === 1 ? '' : 's'} into
                  Schedule
                </span>
              </button>
            </div>
          </div>

          {/* Interactive Staged Rows Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-mono text-slate-400">
                    <th className="py-2.5 px-3 w-10">Inc.</th>
                    <th className="py-2.5 px-3">Row · Video Metadata &amp; Validation</th>
                    <th className="py-2.5 px-3 w-32">Day</th>
                    <th className="py-2.5 px-3 w-32">Hour Slot</th>
                    <th className="py-2.5 px-3 w-24 text-right">Runtime</th>
                    <th className="py-2.5 px-3 w-36">Category</th>
                    <th className="py-2.5 px-3 w-24 text-center">30s Ad</th>
                    <th className="py-2.5 px-3 w-36">24h Status</th>
                    <th className="py-2.5 px-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {visibleRows.map((row) => {
                    const validation = projection.rowValidation.get(row.rowId);
                    const isBlocked = row.blockingErrors.length > 0;
                    const isConflict = validation?.status === 'conflict';
                    const isWarning = validation?.status === 'warning';

                    return (
                      <tr
                        key={row.rowId}
                        className={`transition-colors ${
                          isBlocked
                            ? 'bg-red-950/35'
                            : isConflict
                            ? 'bg-red-950/20 hover:bg-red-950/30'
                            : !row.selected
                            ? 'opacity-55 bg-slate-950'
                            : 'hover:bg-slate-900/60'
                        }`}
                      >
                        <td className="py-3 px-3 align-top">
                          <input
                            type="checkbox"
                            checked={row.selected && !isBlocked}
                            disabled={isBlocked}
                            onChange={(e) =>
                              updateRow(row.rowId, (r) => ({ ...r, selected: e.target.checked }))
                            }
                            aria-label={`Include row ${row.rowNumber}`}
                            className="mt-1 rounded border-slate-700 bg-slate-900 text-amber-400 focus:ring-amber-400 disabled:opacity-40"
                          />
                        </td>

                        <td className="py-3 px-3 align-top min-w-[260px]">
                          <div className="font-semibold text-white leading-snug">{row.title}</div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono mt-0.5">
                            <span>Row {row.rowNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                row.rightsStatus === 'public-youtube' ? 'text-amber-300' : 'text-emerald-400'
                              }
                            >
                              {row.rightsStatus}
                            </span>
                            {row.sourceUrl && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-500 truncate max-w-[240px]" title={row.sourceUrl}>
                                  {row.sourceUrl}
                                </span>
                              </>
                            )}
                          </div>

                          {/* Explicit Error / Conflict / Warning Reasons */}
                          {row.blockingErrors.length > 0 && (
                            <div className="mt-1.5 space-y-0.5 text-[11px] text-red-300">
                              {row.blockingErrors.map((err, i) => (
                                <div key={i} className="flex items-start gap-1.5">
                                  <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                                  <span>Blocked: {err}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          {validation && validation.cycleConflicts.length > 0 && (
                            <div className="mt-1.5 space-y-0.5 text-[11px] text-red-300">
                              {validation.cycleConflicts.map((msg, i) => (
                                <div key={i} className="flex items-start gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                                  <span>{msg}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          {row.warnings.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-[11px] text-amber-300/90">
                              {row.warnings.map((w, i) => (
                                <div key={i}>Note: {w}</div>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <select
                            value={row.day}
                            disabled={overrideAllDays}
                            onChange={(e) => {
                              const nextDay = e.target.value as BroadcastDay;
                              updateRow(row.rowId, (r) => ({ ...r, day: nextDay }));
                              setInspectDay(nextDay);
                            }}
                            aria-label={`Day for row ${row.rowNumber}`}
                            className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200 disabled:opacity-50 focus:outline-none focus:border-amber-400"
                          >
                            {DAYS.map((d) => (
                              <option key={d} value={d}>
                                {d.slice(0, 3)}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <select
                            value={row.hour}
                            onChange={(e) =>
                              updateRow(row.rowId, (r) => ({ ...r, hour: Number(e.target.value) }))
                            }
                            aria-label={`Hour slot for row ${row.rowNumber}`}
                            className={`w-full px-2 py-1.5 rounded border text-xs font-mono tabular-nums focus:outline-none focus:border-amber-400 ${
                              isConflict
                                ? 'bg-red-950/60 border-red-500/70 text-red-100'
                                : 'bg-slate-900 border-slate-800 text-slate-200'
                            }`}
                          >
                            {HOURS.map((hr) => (
                              <option key={hr} value={hr}>
                                {formatHourLabel(hr)}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {row.duration}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <select
                            value={row.category}
                            onChange={(e) =>
                              updateRow(row.rowId, (r) => ({
                                ...r,
                                category: e.target.value as StudioMediaAsset['category'],
                              }))
                            }
                            aria-label={`Category for row ${row.rowNumber}`}
                            className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                          >
                            {CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-3 align-top text-center">
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(row.rowId, (r) => ({
                                ...r,
                                includeStearSafeAdBreak: !r.includeStearSafeAdBreak,
                              }))
                            }
                            className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                              row.includeStearSafeAdBreak
                                ? 'bg-amber-400/15 text-amber-300 border border-amber-400/40'
                                : 'bg-slate-900 text-slate-500 border border-slate-800'
                            }`}
                          >
                            {row.includeStearSafeAdBreak ? '+30s On' : 'Off'}
                          </button>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          {isBlocked ? (
                            <span className="inline-flex items-center gap-1.5 text-red-400 font-semibold">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              <span>Blocked</span>
                            </span>
                          ) : isConflict ? (
                            <span className="inline-flex items-center gap-1.5 text-red-300 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>24h Conflict</span>
                            </span>
                          ) : !row.selected ? (
                            <span className="text-slate-500">Skipped</span>
                          ) : isWarning ? (
                            <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>Ready (Note)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Valid 24h Slot</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() => removeRow(row.rowId)}
                            className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-slate-900 transition-colors"
                            title="Remove staged row"
                            aria-label={`Remove row ${row.rowNumber}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
