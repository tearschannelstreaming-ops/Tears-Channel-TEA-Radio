import React, { useMemo, useState } from 'react';
import {
  Wand2,
  X,
  ShieldCheck,
  Clock,
  Tag,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Layers,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import { ChannelId } from '../types';
import {
  BroadcastDay,
  DAYS,
  DAY_CYCLE_SECONDS,
  HOURS,
  ScheduledSlotItem,
  WeeklyScheduleMap,
  formatHourShort,
  formatTotalRuntime,
} from './PlaylistScheduler';

export interface ScoredLibraryEntry {
  asset: StudioMediaAsset;
  rights: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
  durationSeconds: number;
  complianceScore: number;
  riskLevel: 'critical' | 'warning' | 'cleared';
}

export type SmartFillChannelTarget = 'auto-daypart' | ChannelId;
export type SmartFillGapMode = 'empty-hours' | 'empty-and-partial';
export type SmartFillScope = 'day' | 'week';

export interface SmartFillPlacement {
  hour: number;
  item: ScheduledSlotItem;
  matchReason: string;
  complianceScore: number;
  isPartialGapFill: boolean;
}

export interface SmartFillDayPlan {
  placements: SmartFillPlacement[];
  nextSlots: Record<number, ScheduledSlotItem[]>;
  filledEmptyHours: number;
  filledPartialHours: number;
  addedSeconds: number;
  projectedFilledHours: number;
  remainingEmptyHours: number;
}

const ALL_CATEGORIES: StudioMediaAsset['category'][] = [
  'Entertainment',
  'Real Estate',
  'Radio & Music',
  'Safety Dispatch',
  'Commercial',
];

const CHANNEL_TARGET_OPTIONS: Array<{
  id: SmartFillChannelTarget;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'auto-daypart',
    label: 'All Channels (Auto Daypart)',
    shortDesc: 'Matches categories by time of day',
  },
  {
    id: 'tears-prime',
    label: 'T.E.A.R.S. Prime',
    shortDesc: 'Entertainment & Originals',
  },
  {
    id: 'real-estate-tv',
    label: 'Real Estate TV',
    shortDesc: 'Brokerage & MLS Showcases',
  },
  {
    id: 'tear-radio',
    label: 'T.E.A.R.adio',
    shortDesc: 'Soul, Music & Drive-Time',
  },
  {
    id: 'business-spotlight',
    label: 'Business Spotlight',
    shortDesc: 'Commercials & Local Enterprise',
  },
];

const CHANNEL_PREFERRED_CATEGORIES: Record<ChannelId, StudioMediaAsset['category'][]> = {
  'tears-prime': ['Entertainment', 'Safety Dispatch'],
  'real-estate-tv': ['Real Estate', 'Commercial'],
  'tear-radio': ['Radio & Music', 'Entertainment'],
  'business-spotlight': ['Commercial', 'Real Estate', 'Safety Dispatch'],
};

function getDaypartProfile(hour: number): {
  label: string;
  preferredCategories: StudioMediaAsset['category'][];
  preferredChannels: ChannelId[];
} {
  if (hour >= 0 && hour < 6) {
    return {
      label: 'Overnight Classic Loop',
      preferredCategories: ['Entertainment', 'Radio & Music'],
      preferredChannels: ['tears-prime', 'tear-radio'],
    };
  }
  if (hour >= 6 && hour < 10) {
    return {
      label: 'Morning Commute',
      preferredCategories: ['Safety Dispatch', 'Radio & Music', 'Real Estate'],
      preferredChannels: ['tear-radio', 'tears-prime', 'real-estate-tv'],
    };
  }
  if (hour >= 10 && hour < 16) {
    return {
      label: 'Midday Realty & Business',
      preferredCategories: ['Real Estate', 'Commercial', 'Safety Dispatch'],
      preferredChannels: ['real-estate-tv', 'business-spotlight'],
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      label: 'Afternoon Drive-Time',
      preferredCategories: ['Radio & Music', 'Entertainment', 'Real Estate'],
      preferredChannels: ['tear-radio', 'tears-prime'],
    };
  }
  return {
    label: 'Prime Time Block',
    preferredCategories: ['Entertainment', 'Real Estate', 'Safety Dispatch'],
    preferredChannels: ['tears-prime', 'real-estate-tv'],
  };
}

function cloneDaySlots(slots: Record<number, ScheduledSlotItem[]>): Record<number, ScheduledSlotItem[]> {
  const cloned: Record<number, ScheduledSlotItem[]> = {};
  for (const [k, items] of Object.entries(slots || {})) {
    cloned[Number(k)] = items.map((item) => ({ ...item }));
  }
  return cloned;
}

export function computeSmartFillForDay(params: {
  existingSlots: Record<number, ScheduledSlotItem[]>;
  scoredLibrary: ScoredLibraryEntry[];
  channelTarget: SmartFillChannelTarget;
  selectedCategories: StudioMediaAsset['category'][];
  gapMode: SmartFillGapMode;
  clearedOnly: boolean;
  includeAdBreaks: boolean;
  allowFallbackCategory: boolean;
  daySeedOffset?: number;
}): SmartFillDayPlan {
  const {
    existingSlots,
    scoredLibrary,
    channelTarget,
    selectedCategories,
    gapMode,
    clearedOnly,
    includeAdBreaks,
    allowFallbackCategory,
    daySeedOffset = 0,
  } = params;

  const nextSlots = cloneDaySlots(existingSlots);
  const placements: SmartFillPlacement[] = [];
  let filledEmptyHours = 0;
  let filledPartialHours = 0;
  let addedSeconds = 0;

  // Build candidate pool filtered by compliance & VOD availability
  const baseEligible = scoredLibrary.filter((entry) => {
    if (clearedOnly && entry.complianceScore < 90) return false;
    if (entry.rights === 'public-youtube') return false;
    return entry.durationSeconds > 0;
  });

  const categorySet = new Set(selectedCategories);
  const taggedPool = baseEligible.filter((entry) => {
    const catMatch = categorySet.size === 0 || categorySet.has(entry.asset.category);
    if (!catMatch) return false;
    if (channelTarget === 'auto-daypart') return true;
    const preferredCats = CHANNEL_PREFERRED_CATEGORIES[channelTarget];
    return entry.asset.channelId === channelTarget || preferredCats.includes(entry.asset.category);
  });

  const activePool =
    taggedPool.length > 0
      ? taggedPool
      : allowFallbackCategory
      ? baseEligible.filter((e) => e.asset.category !== 'Commercial')
      : [];

  // Calculate existing carryover coverage & total scheduled seconds
  const blockedByCarryover = new Set<number>();
  let cumulativeSeconds = 0;

  for (const hr of HOURS) {
    const items = nextSlots[hr] || [];
    if (items.length === 0) continue;
    const dur = items.reduce(
      (acc, item) => acc + item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0),
      0
    );
    cumulativeSeconds += dur;
    const spanHours = Math.ceil(dur / 3600);
    for (let offset = 1; offset < spanHours && hr + offset < 24; offset++) {
      blockedByCarryover.add(hr + offset);
    }
  }

  // Track usage counts to rotate VOD variety cleanly across the 24h grid
  const usageCounts = new Map<string, number>();
  for (const hr of HOURS) {
    for (const item of nextSlots[hr] || []) {
      usageCounts.set(item.assetId, (usageCounts.get(item.assetId) || 0) + 1);
    }
  }

  let lastPickedAssetId: string | null = null;
  let placementSeq = 0;

  const pickBestCandidate = (
    hour: number,
    maxAllowedSeconds: number,
    isPartialFill: boolean
  ): { entry: ScoredLibraryEntry; reason: string; addAdBreak: boolean } | null => {
    if (activePool.length === 0 || maxAllowedSeconds < 15) return null;

    const daypart = getDaypartProfile(hour);
    // Neighboring hour categories for smooth contextual transitions
    const prevCat = nextSlots[hour - 1]?.[nextSlots[hour - 1].length - 1]?.category;
    const nextCat = nextSlots[hour + 1]?.[0]?.category;

    const fitting: Array<{
      entry: ScoredLibraryEntry;
      score: number;
      reason: string;
      addAdBreak: boolean;
    }> = [];

    for (let i = 0; i < activePool.length; i++) {
      const entry = activePool[i];
      // For empty primary hours, skip tiny 15s-60s commercial bumpers unless Commercial is explicitly the only category or channel is Business Spotlight
      if (
        !isPartialFill &&
        entry.asset.category === 'Commercial' &&
        channelTarget !== 'business-spotlight' &&
        !(selectedCategories.length === 1 && selectedCategories[0] === 'Commercial')
      ) {
        continue;
      }

      const addAdBreak = includeAdBreaks && entry.asset.category !== 'Commercial';
      const totalItemSec = entry.durationSeconds + (addAdBreak ? 30 : 0);

      // Must fit remaining slot window, not spill into a booked next hour, and stay within 24h cycle
      if (totalItemSec > maxAllowedSeconds) continue;
      if (hour * 3600 + totalItemSec > DAY_CYCLE_SECONDS) continue;
      if (cumulativeSeconds + totalItemSec > DAY_CYCLE_SECONDS) continue;

      let score = 0;
      const reasons: string[] = [];

      // 1. Exact channel tag match
      if (channelTarget !== 'auto-daypart') {
        if (entry.asset.channelId === channelTarget) {
          score += 55;
          reasons.push(`Channel Tag: ${channelTarget}`);
        } else if (CHANNEL_PREFERRED_CATEGORIES[channelTarget].includes(entry.asset.category)) {
          score += 30;
          reasons.push(`Category Match: ${entry.asset.category}`);
        }
      } else {
        // Daypart auto-match scoring
        const catRank = daypart.preferredCategories.indexOf(entry.asset.category);
        if (catRank === 0) {
          score += 48;
          reasons.push(`${daypart.label} · ${entry.asset.category}`);
        } else if (catRank === 1) {
          score += 34;
          reasons.push(`${daypart.label} · ${entry.asset.category}`);
        } else if (catRank >= 2) {
          score += 20;
          reasons.push(`${daypart.label}`);
        }

        if (daypart.preferredChannels.includes(entry.asset.channelId)) {
          score += 14;
        }
      }

      // 2. Category explicit selection bonus
      if (categorySet.has(entry.asset.category)) {
        score += 20;
        if (reasons.length === 0) reasons.push(`Category: ${entry.asset.category}`);
      }

      // 3. Adjacent slot flow bonus (smooth programming transition)
      if (prevCat && entry.asset.category === prevCat) score += 6;
      if (nextCat && entry.asset.category === nextCat) score += 6;

      // 4. Compliance bonus
      score += Math.round(entry.complianceScore * 0.2);

      // 5. Duration fill efficiency (prefer items that meaningfully fill the gap without overflow)
      const fillRatio = totalItemSec / Math.max(1, maxAllowedSeconds);
      if (isPartialFill) {
        score += Math.round(fillRatio * 28);
      } else {
        // Prefer 20m-58m programs for open hourly blocks over tiny 10m shorts when available
        score += Math.round(Math.min(1, totalItemSec / 3600) * 24);
      }

      // 6. Rotation fairness & anti-back-to-back repeat penalty
      const used = usageCounts.get(entry.asset.id) || 0;
      score -= used * 18;
      if (entry.asset.id === lastPickedAssetId) {
        score -= 40;
      }

      // Slight deterministic tie-breaker per day so 7-day Smart Fill varies programming naturally
      score += ((i + hour + daySeedOffset) % 5) * 0.5;

      fitting.push({
        entry,
        score,
        reason: reasons[0] || `Category: ${entry.asset.category}`,
        addAdBreak,
      });
    }

    if (fitting.length === 0) return null;
    fitting.sort((a, b) => b.score - a.score);
    const winner = fitting[0];
    return {
      entry: winner.entry,
      reason: winner.reason,
      addAdBreak: winner.addAdBreak,
    };
  };

  for (const hr of HOURS) {
    if (blockedByCarryover.has(hr)) continue;

    const currentItems = nextSlots[hr] || [];
    const currentUsedSec = currentItems.reduce(
      (acc, i) => acc + i.durationSeconds + (i.includeStearSafeAdBreak ? 30 : 0),
      0
    );

    const isEmptyHour = currentItems.length === 0;
    if (!isEmptyHour && gapMode === 'empty-hours') continue;

    // For partial gaps, only fill if at least 10 minutes remain open in the hour
    const remainingHourSec = Math.max(0, 3600 - currentUsedSec);
    if (!isEmptyHour && remainingHourSec < 600) continue;

    // Determine max contiguous budget without colliding with next occupied hour
    let maxSlotWindow = remainingHourSec;
    if (isEmptyHour) {
      // Keep Smart Fill neatly within the 60-minute hour block so it never creates overlap warnings
      maxSlotWindow = Math.min(3600, DAY_CYCLE_SECONDS - hr * 3600);
    }

    let localRemaining = maxSlotWindow;
    let addedToThisHour = 0;

    // Pack up to 2 VOD items into an open/partial hour if there's still >= 12 minutes free
    const maxItemsPerHour = gapMode === 'empty-and-partial' ? 2 : 1;

    while (addedToThisHour < maxItemsPerHour && localRemaining >= (addedToThisHour === 0 ? 60 : 720)) {
      const candidate = pickBestCandidate(hr, localRemaining, !isEmptyHour || addedToThisHour > 0);
      if (!candidate) break;

      const { entry, reason, addAdBreak } = candidate;
      const totalItemSec = entry.durationSeconds + (addAdBreak ? 30 : 0);

      placementSeq++;
      const newItem: ScheduledSlotItem = {
        instanceId: `smart-${hr}-${Date.now()}-${placementSeq}`,
        assetId: entry.asset.id,
        title: entry.asset.title,
        duration: entry.asset.duration,
        durationSeconds: entry.durationSeconds,
        category: entry.asset.category,
        rightsStatus: entry.rights,
        sourceUrl: entry.asset.sourceUrl,
        includeStearSafeAdBreak: addAdBreak,
      };

      nextSlots[hr] = [...(nextSlots[hr] || []), newItem];
      placements.push({
        hour: hr,
        item: newItem,
        matchReason: reason,
        complianceScore: entry.complianceScore,
        isPartialGapFill: !isEmptyHour || addedToThisHour > 0,
      });

      usageCounts.set(entry.asset.id, (usageCounts.get(entry.asset.id) || 0) + 1);
      lastPickedAssetId = entry.asset.id;
      cumulativeSeconds += totalItemSec;
      addedSeconds += totalItemSec;
      localRemaining -= totalItemSec;
      addedToThisHour++;
    }

    if (addedToThisHour > 0) {
      if (isEmptyHour) filledEmptyHours++;
      else filledPartialHours++;
    }
  }

  let projectedFilledHours = 0;
  let remainingEmptyHours = 0;
  for (const hr of HOURS) {
    if ((nextSlots[hr] && nextSlots[hr].length > 0) || blockedByCarryover.has(hr)) {
      projectedFilledHours++;
    } else {
      remainingEmptyHours++;
    }
  }

  return {
    placements,
    nextSlots,
    filledEmptyHours,
    filledPartialHours,
    addedSeconds,
    projectedFilledHours,
    remainingEmptyHours,
  };
}

interface PlaylistSmartFillPanelProps {
  selectedDay: BroadcastDay;
  weeklySchedule: WeeklyScheduleMap;
  scoredLibrary: ScoredLibraryEntry[];
  onApplyDayPlan: (plan: SmartFillDayPlan, summaryLabel: string) => void;
  onApplyWeekPlan: (
    plansByDay: Record<BroadcastDay, SmartFillDayPlan>,
    summaryLabel: string
  ) => void;
  onClose: () => void;
}

export const PlaylistSmartFillPanel: React.FC<PlaylistSmartFillPanelProps> = ({
  selectedDay,
  weeklySchedule,
  scoredLibrary,
  onApplyDayPlan,
  onApplyWeekPlan,
  onClose,
}) => {
  const [channelTarget, setChannelTarget] = useState<SmartFillChannelTarget>('auto-daypart');
  const [selectedCategories, setSelectedCategories] = useState<StudioMediaAsset['category'][]>([
    'Entertainment',
    'Real Estate',
    'Radio & Music',
    'Safety Dispatch',
  ]);
  const [gapMode, setGapMode] = useState<SmartFillGapMode>('empty-hours');
  const [scope, setScope] = useState<SmartFillScope>('day');
  const [clearedOnly, setClearedOnly] = useState(true);
  const [includeAdBreaks, setIncludeAdBreaks] = useState(true);

  // Category counts from live library
  const categoryCounts = useMemo(() => {
    const counts = {} as Record<StudioMediaAsset['category'], number>;
    for (const cat of ALL_CATEGORIES) counts[cat] = 0;
    for (const entry of scoredLibrary) {
      if (clearedOnly && entry.complianceScore < 90) continue;
      if (entry.rights === 'public-youtube') continue;
      counts[entry.asset.category] = (counts[entry.asset.category] || 0) + 1;
    }
    return counts;
  }, [scoredLibrary, clearedOnly]);

  const toggleCategory = (cat: StudioMediaAsset['category']) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSelectChannelPreset = (target: SmartFillChannelTarget) => {
    setChannelTarget(target);
    if (target === 'auto-daypart') {
      setSelectedCategories(['Entertainment', 'Real Estate', 'Radio & Music', 'Safety Dispatch']);
    } else {
      setSelectedCategories(CHANNEL_PREFERRED_CATEGORIES[target]);
    }
  };

  // Live preview plan for the selected day
  const currentDayPlan = useMemo(() => {
    return computeSmartFillForDay({
      existingSlots: weeklySchedule[selectedDay]?.slots || {},
      scoredLibrary,
      channelTarget,
      selectedCategories,
      gapMode,
      clearedOnly,
      includeAdBreaks,
      allowFallbackCategory: false,
      daySeedOffset: DAYS.indexOf(selectedDay),
    });
  }, [
    weeklySchedule,
    selectedDay,
    scoredLibrary,
    channelTarget,
    selectedCategories,
    gapMode,
    clearedOnly,
    includeAdBreaks,
  ]);

  // If week scope is selected, also compute full-week totals
  const weekPlans = useMemo(() => {
    if (scope !== 'week') return null;
    const map = {} as Record<BroadcastDay, SmartFillDayPlan>;
    let totalPlacements = 0;
    let totalEmptyFilled = 0;
    let totalPartialFilled = 0;
    for (let i = 0; i < DAYS.length; i++) {
      const day = DAYS[i];
      const plan = computeSmartFillForDay({
        existingSlots: weeklySchedule[day]?.slots || {},
        scoredLibrary,
        channelTarget,
        selectedCategories,
        gapMode,
        clearedOnly,
        includeAdBreaks,
        allowFallbackCategory: false,
        daySeedOffset: i * 2,
      });
      map[day] = plan;
      totalPlacements += plan.placements.length;
      totalEmptyFilled += plan.filledEmptyHours;
      totalPartialFilled += plan.filledPartialHours;
    }
    return { map, totalPlacements, totalEmptyFilled, totalPartialFilled };
  }, [
    scope,
    weeklySchedule,
    scoredLibrary,
    channelTarget,
    selectedCategories,
    gapMode,
    clearedOnly,
    includeAdBreaks,
  ]);

  const activeChannelMeta =
    CHANNEL_TARGET_OPTIONS.find((c) => c.id === channelTarget) || CHANNEL_TARGET_OPTIONS[0];

  const totalActionPlacements =
    scope === 'week' ? weekPlans?.totalPlacements || 0 : currentDayPlan.placements.length;

  const handleApply = () => {
    const label = `${activeChannelMeta.label} (${selectedCategories.join(', ') || 'All'})`;
    if (scope === 'week' && weekPlans) {
      onApplyWeekPlan(weekPlans.map, label);
    } else {
      onApplyDayPlan(currentDayPlan, label);
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-4">
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-semibold text-white">
              Smart Fill — Category-Aware 24-Hour Gap Filler
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Automatically pulls rights-cleared VOD content from your Studio Library into open slots based on channel
            category tags and daypart pacing without causing overlaps.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close Smart Fill panel"
          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors self-end sm:self-start shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Controls (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* 1. Channel Tag Target */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Channel Tagging Profile
              </span>
              <span className="text-[11px] text-slate-500">{activeChannelMeta.shortDesc}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5">
              {CHANNEL_TARGET_OPTIONS.map((opt) => {
                const isActive = channelTarget === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectChannelPreset(opt.id)}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                      isActive
                        ? 'bg-[#1b5fa8]/25 border-blue-400/70 text-white'
                        : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{opt.shortDesc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Category Tags */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Tag className="w-3 h-3 text-amber-400" />
                <span>Allowed VOD Category Tags</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedCategories(
                    selectedCategories.length === ALL_CATEGORIES.length ? ['Entertainment'] : [...ALL_CATEGORIES]
                  )
                }
                className="text-[11px] text-amber-300 hover:text-amber-200 font-medium"
              >
                {selectedCategories.length === ALL_CATEGORIES.length ? 'Reset to Entertainment' : 'Select All'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_CATEGORIES.map((cat) => {
                const checked = selectedCategories.includes(cat);
                const count = categoryCounts[cat] || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      checked
                        ? 'bg-amber-400/15 border-amber-400/70 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <span>{cat}</span>
                    <span className="font-mono tabular-nums text-[10px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Gap Mode, Scope & Guardrails */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Gap Detection Mode
              </span>
              <select
                value={gapMode}
                onChange={(e) => setGapMode(e.target.value as SmartFillGapMode)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="empty-hours">Empty Hours Only (Leave booked hours intact)</option>
                <option value="empty-and-partial">Empty Hours + Partial Time Gaps (Pack open minutes)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Apply Scope
              </span>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as SmartFillScope)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="day">{selectedDay} Only (Current 24h Cycle)</option>
                <option value="week">All 7 Days (Entire Weekly Grid)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={clearedOnly}
                onChange={(e) => setClearedOnly(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-emerald-400 focus:ring-emerald-400"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Compliance Cleared Only (Score ≥ 90)</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAdBreaks}
                onChange={(e) => setIncludeAdBreaks(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-amber-400 focus:ring-amber-400"
              />
              <span>Auto-Attach 30s S.T.E.A.R.Safe Ad Breaks</span>
            </label>
          </div>
        </div>

        {/* Right Live Dry-Run Preview (5 cols) */}
        <div className="lg:col-span-5 rounded-lg bg-slate-900/70 border border-slate-800 flex flex-col max-h-[300px]">
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>
                Preview ({scope === 'week' ? `${selectedDay} sample · 7d total` : selectedDay})
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-emerald-400">
              {currentDayPlan.projectedFilledHours}/24h coverage · 0 overlaps
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
            {currentDayPlan.placements.length === 0 ? (
              <div className="p-4 text-center space-y-1.5">
                {selectedCategories.length === 0 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 mx-auto" />
                    <p className="text-xs text-slate-300 font-medium">Select at least one category tag</p>
                    <p className="text-[11px] text-slate-500">
                      Choose one or more VOD categories on the left to match open slots.
                    </p>
                  </>
                ) : currentDayPlan.remainingEmptyHours === 0 && gapMode === 'empty-hours' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 mx-auto" />
                    <p className="text-xs text-emerald-300 font-medium">
                      {selectedDay} already has 24/24 hours filled
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Switch to &ldquo;Empty Hours + Partial Time Gaps&rdquo; to pack remaining minutes, or select All 7
                      Days.
                    </p>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 mx-auto" />
                    <p className="text-xs text-slate-300 font-medium">
                      No fitting VOD assets found for the selected category tags
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Add more category tags or ensure shorter (&le; 59m) rights-cleared videos exist in your library.
                    </p>
                  </>
                )}
              </div>
            ) : (
              currentDayPlan.placements.map((p, idx) => (
                <div key={`${p.hour}-${p.item.assetId}-${idx}`} className="px-3.5 py-2 flex items-start gap-2.5">
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-300 shrink-0 w-10 pt-0.5">
                    {formatHourShort(p.hour)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-100 font-medium truncate">{p.item.title}</div>
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-400">
                      <span className="font-mono tabular-nums text-slate-300">{p.item.duration}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-cyan-300">{p.item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{p.matchReason}</span>
                      {p.isPartialGapFill && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400">Gap Pack</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-emerald-400 shrink-0 pt-0.5">
                    {p.complianceScore}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="px-3.5 py-2.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              {scope === 'week' && weekPlans ? (
                <span>
                  +{weekPlans.totalPlacements} VOD items across 7 days ({weekPlans.totalEmptyFilled} empty ·{' '}
                  {weekPlans.totalPartialFilled} partial)
                </span>
              ) : (
                <span>
                  +{currentDayPlan.placements.length} VOD · +{formatTotalRuntime(currentDayPlan.addedSeconds)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleApply}
              disabled={totalActionPlacements === 0}
              className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {scope === 'week'
                  ? `Smart Fill 7 Days (+${totalActionPlacements})`
                  : `Apply to ${selectedDay} (+${totalActionPlacements})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
