import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  MousePointerClick,
  Eye,
  TrendingUp,
  Link2,
  Plus,
  Download,
  RotateCcw,
  Trash2,
  CalendarClock,
  CheckCircle2,
  Copy,
  Search,
  Activity,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import {
  DAYS,
  HOURS,
  PLAYLIST_SCHEDULER_STORAGE_KEY,
  WeeklyScheduleMap,
  formatHourLabel,
  formatHourShort,
} from './PlaylistScheduler';
import { SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';
import {
  AD_TRACKER_UPDATED_EVENT,
  AdPerformanceStore,
  TrackedAdMetrics,
  loadAdPerformanceState,
  recordAdClick,
  recordAdImpression,
  removeCustomTrackedAd,
  resetAdTelemetryLogs,
  upsertCustomTrackedAd,
} from '../utils/adPerformanceTracker';

interface AdPerformanceTrackerProps {
  mediaList: StudioMediaAsset[];
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

interface MergedAdRow {
  adId: string;
  title: string;
  sponsor: string;
  targetUrl: string;
  category: string;
  impressions: number;
  clicks: number;
  ctr: number;
  scheduledSlotsWeek: number;
  scheduledSlotsToday: number;
  scheduledHoursToday: number[];
  lastEventAt?: string;
  isCustom?: boolean;
  inCycle: boolean;
}

function loadWeeklySchedule(): WeeklyScheduleMap | null {
  try {
    const raw = localStorage.getItem(PLAYLIST_SCHEDULER_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as WeeklyScheduleMap;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function resolveDisplayTargetUrl(rawUrl?: string, title?: string, category?: string): string {
  const trimmed = (rawUrl || '').trim();
  const titleLower = (title || '').toLowerCase();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (titleLower.includes('stearsafe') || titleLower.includes('s.t.e.a.r.safe')) {
    return 'https://stearsafe.com';
  }
  if (titleLower.includes('reality') || titleLower.includes('mls') || category === 'Real Estate') {
    return 'https://mls-client.com/AC8E6C053';
  }
  return 'https://tearschannel.online';
}

export const AdPerformanceTracker: React.FC<AdPerformanceTrackerProps> = ({
  mediaList,
  onOpenScheduler,
  onNotify,
}) => {
  const todayDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';

  const [store, setStore] = useState<AdPerformanceStore>(() => loadAdPerformanceState());
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap | null>(() =>
    loadWeeklySchedule()
  );
  const [chartView, setChartView] = useState<'campaigns' | 'hourly'>('campaigns');
  const [tableFilter, setTableFilter] = useState<'all' | 'in-cycle' | 'custom'>('all');
  const [eventFilter, setEventFilter] = useState<'all' | 'impression' | 'click'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // New tracked ad link form state
  const [newTitle, setNewTitle] = useState('');
  const [newSponsor, setNewSponsor] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newCategory, setNewCategory] = useState('Commercial');

  useEffect(() => {
    const syncTracker = () => setStore(loadAdPerformanceState());
    const syncSchedule = () => setWeeklySchedule(loadWeeklySchedule());

    window.addEventListener(AD_TRACKER_UPDATED_EVENT, syncTracker);
    window.addEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
    window.addEventListener('storage', () => {
      syncTracker();
      syncSchedule();
    });

    return () => {
      window.removeEventListener(AD_TRACKER_UPDATED_EVENT, syncTracker);
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
    };
  }, []);

  // Discover all ad links across: (1) 24-hour Playlist Schedule, (2) Studio Media Library, (3) Tracked Store
  const mergedRows = useMemo<MergedAdRow[]>(() => {
    const rowMap = new Map<
      string,
      {
        adId: string;
        title: string;
        sponsor: string;
        targetUrl: string;
        category: string;
        scheduledSlotsWeek: number;
        scheduledSlotsToday: number;
        scheduledHoursToday: Set<number>;
        isCustom?: boolean;
      }
    >();

    // 1. Seed from existing telemetry store
    for (const metric of Object.values(store.metricsById) as TrackedAdMetrics[]) {
      rowMap.set(metric.adId, {
        adId: metric.adId,
        title: metric.title,
        sponsor: metric.sponsor,
        targetUrl: metric.targetUrl,
        category: metric.category,
        scheduledSlotsWeek: 0,
        scheduledSlotsToday: 0,
        scheduledHoursToday: new Set<number>(),
        isCustom: metric.isCustom,
      });
    }

    // 2. Merge Commercial / ad-link items from Studio Media Library
    for (const asset of mediaList) {
      const isAdAsset =
        asset.category === 'Commercial' ||
        asset.channelId === 'business-spotlight' ||
        /commercial|spotlight|ad spot|stearsafe|station id/i.test(asset.title);
      if (!isAdAsset) continue;

      if (!rowMap.has(asset.id)) {
        rowMap.set(asset.id, {
          adId: asset.id,
          title: asset.title,
          sponsor: asset.licenseLabel || 'T.E.A.R.S. Sponsor',
          targetUrl: resolveDisplayTargetUrl(asset.sourceUrl, asset.title, asset.category),
          category: asset.category,
          scheduledSlotsWeek: 0,
          scheduledSlotsToday: 0,
          scheduledHoursToday: new Set<number>(),
        });
      }
    }

    // 3. Scan 7-day 24-hour Playlist Schedule for ingested Commercial spots AND attached S.T.E.A.R.Safe 30s ad breaks
    if (weeklySchedule) {
      for (const day of DAYS) {
        const daySlots = weeklySchedule[day]?.slots || {};
        for (const hr of HOURS) {
          const items = daySlots[hr] || [];
          for (const item of items) {
            if (item.category === 'Commercial') {
              const existing = rowMap.get(item.assetId) || {
                adId: item.assetId,
                title: item.title,
                sponsor: 'Scheduled Commercial',
                targetUrl: resolveDisplayTargetUrl(item.sourceUrl, item.title, item.category),
                category: item.category,
                scheduledSlotsWeek: 0,
                scheduledSlotsToday: 0,
                scheduledHoursToday: new Set<number>(),
              };
              existing.scheduledSlotsWeek++;
              if (day === todayDay) {
                existing.scheduledSlotsToday++;
                existing.scheduledHoursToday.add(hr);
              }
              rowMap.set(item.assetId, existing);
            }

            if (item.includeStearSafeAdBreak) {
              const stear = rowMap.get('ad-spot-stearsafe-30') || {
                adId: 'ad-spot-stearsafe-30',
                title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
                sponsor: 'S.T.E.A.R.Safe Technologies Inc.',
                targetUrl: 'https://stearsafe.com',
                category: 'Commercial',
                scheduledSlotsWeek: 0,
                scheduledSlotsToday: 0,
                scheduledHoursToday: new Set<number>(),
              };
              stear.scheduledSlotsWeek++;
              if (day === todayDay) {
                stear.scheduledSlotsToday++;
                stear.scheduledHoursToday.add(hr);
              }
              rowMap.set('ad-spot-stearsafe-30', stear);
            }
          }
        }
      }
    }

    return Array.from(rowMap.values())
      .map((row) => {
        const metrics = store.metricsById[row.adId];
        const impressions = metrics?.impressions || 0;
        const clicks = metrics?.clicks || 0;
        const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
        return {
          adId: row.adId,
          title: row.title,
          sponsor: row.sponsor,
          targetUrl: row.targetUrl,
          category: row.category,
          impressions,
          clicks,
          ctr,
          scheduledSlotsWeek: row.scheduledSlotsWeek,
          scheduledSlotsToday: row.scheduledSlotsToday,
          scheduledHoursToday: Array.from(row.scheduledHoursToday).sort((a, b) => a - b),
          lastEventAt: metrics?.lastEventAt,
          isCustom: row.isCustom,
          inCycle: row.scheduledSlotsWeek > 0,
        };
      })
      .sort((a, b) => b.impressions - a.impressions || b.scheduledSlotsWeek - a.scheduledSlotsWeek);
  }, [store, mediaList, weeklySchedule, todayDay]);

  const filteredRows = useMemo(() => {
    return mergedRows.filter((row) => {
      if (tableFilter === 'in-cycle' && !row.inCycle) return false;
      if (tableFilter === 'custom' && !row.isCustom) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.title.toLowerCase().includes(q) ||
          row.sponsor.toLowerCase().includes(q) ||
          row.targetUrl.toLowerCase().includes(q) ||
          row.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [mergedRows, tableFilter, searchQuery]);

  // Aggregate KPI totals
  const totals = useMemo(() => {
    let impressions = 0;
    let clicks = 0;
    let activeInCycle = 0;
    let totalSlotsToday = 0;

    for (const row of mergedRows) {
      impressions += row.impressions;
      clicks += row.clicks;
      if (row.inCycle) activeInCycle++;
      totalSlotsToday += row.scheduledSlotsToday;
    }

    const blendedCtr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
    return { impressions, clicks, blendedCtr, activeInCycle, totalSlotsToday };
  }, [mergedRows]);

  // Recharts dataset 1: Campaign Impressions vs CTR %
  const campaignChartData = useMemo(() => {
    return mergedRows.slice(0, 8).map((row) => ({
      name: row.title.length > 22 ? `${row.title.slice(0, 20)}…` : row.title,
      fullTitle: row.title,
      impressions: row.impressions,
      clicks: row.clicks,
      ctr: row.ctr,
    }));
  }, [mergedRows]);

  // Recharts dataset 2: 24-Hour Broadcast Cycle Delivery (12 AM – 11 PM)
  const hourlyChartData = useMemo(() => {
    return HOURS.map((hr) => {
      let impressions = 0;
      let clicks = 0;
      for (const m of Object.values(store.metricsById) as TrackedAdMetrics[]) {
        impressions += m.hourlyImpressions?.[hr] || 0;
        clicks += m.hourlyClicks?.[hr] || 0;
      }
      const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
      return {
        hour: formatHourShort(hr),
        fullHour: formatHourLabel(hr),
        impressions,
        clicks,
        ctr,
      };
    });
  }, [store]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return store.events;
    return store.events.filter((e) => e.eventType === eventFilter);
  }, [store.events, eventFilter]);

  const handleLogImpression = (row: MergedAdRow) => {
    const nextStore = recordAdImpression({
      adId: row.adId,
      title: row.title,
      sponsor: row.sponsor,
      targetUrl: row.targetUrl,
      category: row.category,
      source: '24h Broadcast Cycle',
      channel: '24h Broadcast Playout',
    });
    setStore(nextStore);
    onNotify(`Logged verified impression for "${row.title}".`);
  };

  const handleLogClick = (row: MergedAdRow, copyLink = false) => {
    const nextStore = recordAdClick({
      adId: row.adId,
      title: row.title,
      sponsor: row.sponsor,
      targetUrl: row.targetUrl,
      category: row.category,
      source: copyLink ? 'CMS Test' : '24h Broadcast Cycle',
      channel: 'Tracked Ad Link',
    });
    setStore(nextStore);
    if (copyLink) {
      navigator.clipboard?.writeText(row.targetUrl);
      onNotify(`Logged click-through & copied tracked ad link (${row.targetUrl}).`);
    } else {
      onNotify(`Logged verified click-through for "${row.title}".`);
    }
  };

  const handleAddCustomAd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) return;
    const formattedUrl = /^https?:\/\//i.test(newUrl.trim())
      ? newUrl.trim()
      : `https://${newUrl.trim()}`;
    const { store: nextStore } = upsertCustomTrackedAd({
      title: newTitle,
      sponsor: newSponsor || 'Sovereign Advertiser',
      targetUrl: formattedUrl,
      category: newCategory,
    });
    setStore(nextStore);
    setNewTitle('');
    setNewSponsor('');
    setNewUrl('');
    setShowAddForm(false);
    onNotify(`Added "${newTitle.trim()}" to the Ad Performance Tracker.`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Ad ID',
      'Campaign Title',
      'Sponsor',
      'Target Ad Link',
      'Category',
      'Scheduled Slots (7d)',
      `Scheduled Slots (${todayDay})`,
      'Impressions',
      'Clicks',
      'CTR (%)',
      'Last Event',
    ];
    const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...mergedRows.map((r) =>
        [
          r.adId,
          r.title,
          r.sponsor,
          r.targetUrl,
          r.category,
          r.scheduledSlotsWeek,
          r.scheduledSlotsToday,
          r.impressions,
          r.clicks,
          `${r.ctr}%`,
          r.lastEventAt || '',
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-channel-ad-performance-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported Ad Proof-of-Performance CSV report (impressions & CTR).');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-amber-400">
            Broadcast Monetization Telemetry · 24-Hour Ad Link Attribution
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Ad Performance Tracker (Impressions &amp; CTR)
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Logs real-time impressions and click-through rates for every commercial spot and sponsor URL ingested
            into your 24-hour broadcast cycle and Live TV player.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showAddForm
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-slate-900 hover:bg-slate-800 border-amber-500/50 text-amber-300'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Track New Ad Link</span>
          </button>

          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
            <span>Open 24h Scheduler</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Proof-of-Play CSV</span>
          </button>
        </div>
      </div>

      {/* Inline Add Tracked Ad Link Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCustomAd}
          className="p-4 sm:p-5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-white">Ingest Tracked Sponsor Ad Link</div>
            <span className="text-xs text-slate-400">Logs impressions &amp; CTR immediately</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Ad Campaign Title *</span>
              <input
                required
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Detroit Auto Group 30s Spot"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Sponsor / Advertiser</span>
              <input
                type="text"
                value={newSponsor}
                onChange={(e) => setNewSponsor(e.target.value)}
                placeholder="e.g. S.T.E.A.R.Safe Technologies"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Destination Ad URL *</span>
              <input
                required
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://stearsafe.com/promo"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-cyan-300 focus:outline-none focus:border-amber-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] text-slate-400">Category</span>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="Commercial">Commercial</option>
                <option value="Real Estate">Real Estate</option>
                <option value="Safety Dispatch">Safety Dispatch</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Radio & Music">Radio &amp; Music</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold"
            >
              Start Tracking Ad Link
            </button>
          </div>
        </form>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Ad Impressions</span>
            <Eye className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {totals.impressions.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            Live Player · Startup Splash · 24h Cycle
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Verified Ad Clicks</span>
            <MousePointerClick className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {totals.clicks.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            Direct companion &amp; CTA link attribution
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Blended CTR</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
            {totals.blendedCtr.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            CTV + Web companion benchmark: 1.8% – 4.5%
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tracked Ad Links</span>
            <Link2 className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {mergedRows.length}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            {totals.activeInCycle} active in 24h · {totals.totalSlotsToday} slots {todayDay.slice(0, 3)}
          </div>
        </div>
      </div>

      {/* Recharts Performance Visualization */}
      <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {chartView === 'campaigns'
                ? 'Impressions & Click-Through Rate (CTR %) by Ad Link'
                : '24-Hour Broadcast Cycle Ad Delivery (12 AM – 11 PM ET)'}
            </h3>
            <p className="text-xs text-slate-400">
              {chartView === 'campaigns'
                ? 'Compare impression volume against CTR efficiency across ingested sponsor campaigns.'
                : 'Track which hours of the 24-hour loop generate peak ad impressions and companion clicks.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 shrink-0 self-start">
            <button
              type="button"
              onClick={() => setChartView('campaigns')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartView === 'campaigns'
                  ? 'bg-[#1b5fa8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              By Ad Link
            </button>
            <button
              type="button"
              onClick={() => setChartView('hourly')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartView === 'hourly'
                  ? 'bg-[#1b5fa8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              24-Hour Delivery
            </button>
          </div>
        </div>

        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartView === 'campaigns' ? (
              <ComposedChart data={campaignChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#34d399"
                  tick={{ fontSize: 11 }}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  yAxisId="left"
                  dataKey="impressions"
                  name="Impressions"
                  fill="#38bdf8"
                  radius={[4, 4, 0, 0]}
                  barSize={32}
                />
                <Bar
                  yAxisId="left"
                  dataKey="clicks"
                  name="Clicks"
                  fill="#fbbf24"
                  radius={[4, 4, 0, 0]}
                  barSize={18}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="ctr"
                  name="CTR (%)"
                  stroke="#34d399"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#34d399' }}
                />
              </ComposedChart>
            ) : (
              <BarChart data={hourlyChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="hour" stroke="#94a3b8" tick={{ fontSize: 10 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullHour || ''}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="impressions"
                  name="Hourly Impressions"
                  fill="#38bdf8"
                  radius={[3, 3, 0, 0]}
                />
                <Bar dataKey="clicks" name="Hourly Clicks" fill="#fbbf24" radius={[3, 3, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Main Split: Ingested Ad Links Table (8 cols) + Live Event Log (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Tracked Ad Links Table */}
        <div className="xl:col-span-8 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Ingested 24-Hour Ad Links</h3>
              <p className="text-xs text-slate-400">
                Log test impressions/clicks or copy verified sponsor tracking links.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter ads or URL..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 w-44"
                />
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'in-cycle', label: 'In 24h Cycle' },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTableFilter(tab.id)}
                    className={`px-2 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      tableFilter === tab.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 px-4 font-semibold">Ad Campaign &amp; Tracked Link</th>
                  <th className="py-2.5 px-3 font-semibold text-right">24h Slots</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Impressions</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Clicks</th>
                  <th className="py-2.5 px-3 font-semibold text-right">CTR</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Log / Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No matching tracked ad links found.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr key={row.adId} className="hover:bg-slate-900/50 transition-colors">
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-white leading-snug">{row.title}</div>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-400 mt-0.5">
                          <span className="font-mono text-cyan-300 truncate max-w-[200px]">
                            {row.targetUrl}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{row.sponsor}</span>
                          {row.inCycle && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-400 inline-flex items-center gap-0.5">
                                <CheckCircle2 className="w-3 h-3" />
                                Active in 24h
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        <div>{row.scheduledSlotsToday} today</div>
                        <div className="text-[10px] text-slate-500">{row.scheduledSlotsWeek}/wk</div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                        {row.impressions.toLocaleString()}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                        {row.clicks.toLocaleString()}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        <span
                          className={
                            row.ctr >= 4
                              ? 'text-emerald-400'
                              : row.ctr >= 2
                              ? 'text-cyan-300'
                              : 'text-slate-300'
                          }
                        >
                          {row.ctr.toFixed(2)}%
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleLogImpression(row)}
                            title="Log verified impression"
                            className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-cyan-300 transition-colors"
                          >
                            +Imp
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLogClick(row, false)}
                            title="Log verified click-through"
                            className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-amber-300 transition-colors"
                          >
                            +Clk
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLogClick(row, true)}
                            title={`Copy ad link & log click (${row.targetUrl})`}
                            className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {row.isCustom && (
                            <button
                              type="button"
                              onClick={() => {
                                setStore(removeCustomTrackedAd(row.adId));
                                onNotify(`Removed custom tracked ad "${row.title}".`);
                              }}
                              title="Remove custom ad link"
                              className="p-1 rounded bg-slate-900 hover:bg-red-950/60 border border-slate-700 text-slate-400 hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Telemetry Event Feed */}
        <div className="xl:col-span-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col max-h-[460px]">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
              <h3 className="text-sm font-semibold text-white">Live Ad Event Log</h3>
            </div>

            <div className="flex items-center gap-1 text-[11px]">
              {(['all', 'impression', 'click'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setEventFilter(t)}
                  className={`px-2 py-1 rounded font-medium capitalize transition-colors ${
                    eventFilter === t
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
            {filteredEvents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No ad impression or click events logged yet. Play the S.T.E.A.R.Safe commercial in Live TV or use
                +Imp / +Clk to record telemetry.
              </div>
            ) : (
              filteredEvents.slice(0, 40).map((evt) => (
                <div key={evt.id} className="px-4 py-2.5 space-y-0.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold uppercase text-[10px] tracking-wider ${
                        evt.eventType === 'click' ? 'text-amber-300' : 'text-cyan-300'
                      }`}
                    >
                      {evt.eventType === 'click' ? 'Click-Through' : 'Impression'}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-slate-500">
                      {new Date(evt.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-slate-200 font-medium truncate">{evt.title}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-400 font-mono">
                    <span>{formatHourShort(evt.hour)} slot</span>
                    <span aria-hidden="true">·</span>
                    <span>{evt.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[140px] text-slate-500">{evt.targetUrl}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-900/50 flex items-center justify-between text-[11px] shrink-0">
            <span className="text-slate-400 font-mono tabular-nums">
              {store.events.length} logged event{store.events.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => {
                setStore(resetAdTelemetryLogs());
                onNotify('Reset Ad Performance Tracker counters and event logs to zero.');
              }}
              className="text-slate-400 hover:text-red-400 inline-flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Logs</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
