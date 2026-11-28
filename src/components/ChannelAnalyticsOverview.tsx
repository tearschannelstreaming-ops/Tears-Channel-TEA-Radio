import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Eye,
  Clock,
  Users,
  DollarSign,
  Sun,
  Moon,
  Tv,
  Globe,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  CalendarClock,
  SlidersHorizontal,
  Download,
  Heart,
  Star,
  ListVideo,
  Film,
} from 'lucide-react';

interface ChannelAnalyticsOverviewProps {
  onOpenAuditor: () => void;
  onOpenRevenueCalculator: () => void;
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

interface TopPlaylistRow {
  title: string;
  views: number;
}

interface TopVodRow {
  title: string;
  views: number;
  rightsFlag: 'critical-copyright' | 'public-youtube' | 'cleared';
  rightsReason: string;
}

interface LocationRow {
  country: string;
  views: number;
}

interface DeviceRow {
  platform: string;
  percent: number;
}

const SNAPSHOT_TOTAL_VIEWS = 1468;
const SNAPSHOT_WATCH_HOURS = 56.77;
const SNAPSHOT_ACTIVE_USERS = 112;
const SNAPSHOT_SUBSCRIBERS = 0;
const SNAPSHOT_SUB_EARNINGS = 0;
const SNAPSHOT_PPV_PURCHASES = 0;
const SNAPSHOT_PPV_EARNINGS = 0;

const WATCH_TIME_SPLIT = [
  { name: 'Daytime', value: 38.44, color: '#fbbf24' },
  { name: 'Nighttime / Primetime', value: 61.56, color: '#38bdf8' },
];

const DELIVERY_SPLIT = [
  { name: 'On Demand (VOD)', value: 83.46, color: '#34d399' },
  { name: 'Livestream', value: 16.54, color: '#a78bfa' },
];

const TOP_PLAYLISTS: TopPlaylistRow[] = [
  { title: 'Sunday', views: 82 },
  { title: 'Saturday', views: 12 },
  { title: 'Sunday (1)', views: 4 },
];

const TOP_VOD_VIDEOS: TopVodRow[] = [
  {
    title: 'salt_2_denzel_washington_angelina_jolie_hollywood_best_action_movies_2025_movies_english.mp4',
    views: 67,
    rightsFlag: 'critical-copyright',
    rightsReason: 'High-risk commercial studio film title — remove from Roku VOD to prevent DMCA / developer ban.',
  },
  {
    title: 'The NBA Playoffs Has A Detroit Pistons Problem...',
    views: 48,
    rightsFlag: 'public-youtube',
    rightsReason: 'Third-party YouTube sports commentary — keep as official YouTube embed only (no direct Roku/VAST).',
  },
  {
    title: 'She Lost Everything. Then Built a $50M Brand. Stormi Steele | Unlocked with Michelle Delamor',
    views: 41,
    rightsFlag: 'public-youtube',
    rightsReason: 'Third-party podcast episode — obtain written creator release before OTT/Roku monetization.',
  },
];

const TOP_LOCATIONS: LocationRow[] = [
  { country: 'United Kingdom', views: 757 },
  { country: 'United States', views: 572 },
  { country: 'Mexico', views: 50 },
  { country: 'Canada', views: 32 },
  { country: 'Costa Rica', views: 15 },
  { country: 'Brazil', views: 14 },
  { country: 'Venezuela', views: 9 },
  { country: 'Chile', views: 8 },
  { country: 'Argentina', views: 4 },
  { country: 'India', views: 3 },
];

const DEVICE_PLATFORMS: DeviceRow[] = [
  { platform: 'Roku', percent: 99.25 },
  { platform: 'Fire TV', percent: 0.27 },
  { platform: 'Android', percent: 0.27 },
  { platform: 'CMS', percent: 0.2 },
  { platform: 'Apple TV', percent: 0 },
  { platform: 'Android TV', percent: 0 },
  { platform: 'Web', percent: 0 },
  { platform: 'iOS', percent: 0 },
];

export const ChannelAnalyticsOverview: React.FC<ChannelAnalyticsOverviewProps> = ({
  onOpenAuditor,
  onOpenRevenueCalculator,
  onOpenScheduler,
  onNotify,
}) => {
  const [monetizationTab, setMonetizationTab] = useState<'revenue' | 'purchases' | 'renewals' | 'engagement'>(
    'revenue'
  );

  const avgMinsPerUser = useMemo(
    () => ((SNAPSHOT_WATCH_HOURS * 60) / SNAPSHOT_ACTIVE_USERS).toFixed(1),
    []
  );

  const avgMinsPerView = useMemo(
    () => ((SNAPSHOT_WATCH_HOURS * 60) / SNAPSHOT_TOTAL_VIEWS).toFixed(2),
    []
  );

  const totalGeoViews = useMemo(
    () => TOP_LOCATIONS.reduce((acc, row) => acc + row.views, 0),
    []
  );

  const flaggedVodCount = useMemo(
    () => TOP_VOD_VIDEOS.filter((v) => v.rightsFlag !== 'cleared').length,
    []
  );

  const handleExportSnapshotJson = () => {
    const payload = {
      network: 'T.E.A.R.S. Channel (Sovereign Independent Analytics)',
      domain: 'https://tearschannel.online',
      exportedAt: new Date().toISOString(),
      traffic: {
        totalViews: SNAPSHOT_TOTAL_VIEWS,
        watchTimeHours: SNAPSHOT_WATCH_HOURS,
        totalActiveUsers: SNAPSHOT_ACTIVE_USERS,
        avgMinutesPerActiveUser: Number(avgMinsPerUser),
        avgMinutesPerView: Number(avgMinsPerView),
      },
      whenViewersWatch: {
        daytimePct: 38.44,
        nighttimePct: 61.56,
      },
      deliverySplit: {
        livestreamPct: 16.54,
        onDemandPct: 83.46,
      },
      devices: DEVICE_PLATFORMS,
      topLocations: TOP_LOCATIONS,
      topPlaylists: TOP_PLAYLISTS,
      topVodVideos: TOP_VOD_VIDEOS,
      directMonetization: {
        subscriptions: { totalSubscribers: SNAPSHOT_SUBSCRIBERS, totalEarningsUsd: SNAPSHOT_SUB_EARNINGS },
        payPerView: { totalPurchases: SNAPSHOT_PPV_PURCHASES, totalEarningsUsd: SNAPSHOT_PPV_EARNINGS },
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-channel-analytics-overview-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Exported T.E.A.R.S. Channel Analytics Overview snapshot (JSON).');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-amber-400">
            Sovereign Channel Telemetry · Verified T.E.A.R.S. Channel Audience Baseline
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Analytics Overview — Monitor Traffic on Your TV Channel
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Real audience telemetry across Roku, Fire TV, Android, and Web — paired with automated pre-broadcast rights
            flags on your top-viewed VOD videos and sovereign AVOD monetization actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAuditor}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-red-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
            <span>Audit Top VOD Rights ({flaggedVodCount})</span>
          </button>

          <button
            type="button"
            onClick={handleExportSnapshotJson}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Analytics JSON</span>
          </button>
        </div>
      </div>

      {/* 4-Column Primary Traffic & Earnings KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Total Views</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5">
            {SNAPSHOT_TOTAL_VIEWS.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            83.46% VOD · 16.54% Live
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Watch Time (Hours)</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1.5">
            {SNAPSHOT_WATCH_HOURS.toFixed(2)}h
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {avgMinsPerUser}m / active user · {avgMinsPerView}m / view
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Total Active Users</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1.5">
            {SNAPSHOT_ACTIVE_USERS.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            99.25% watching on Roku TV
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>Subscriptions &amp; PPV</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5">
            $0.00
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            0 Subs · 0 PPV · Activate AVOD Ads
          </div>
        </div>
      </div>

      {/* Strategic Compliance & Revenue Action Callout */}
      <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-amber-200">
              Channel Diagnostic: 99.25% Roku Audience · 61.56% Nighttime Peak · $0.00 Paywall Conversion
            </div>
            <p className="text-slate-300 leading-relaxed">
              Your viewers strongly prefer free Roku On-Demand (83.46%) in the evening rather than paid subscriptions
              or PPV. Switching to rights-cleared AVOD (VAST ads + Detroit local sponsors) and removing your #1 flagged
              Hollywood movie file protects your Roku channel while unlocking immediate daily ad revenue.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenRevenueCalculator}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Model AVOD Revenue</span>
          </button>
          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Optimize Nighttime Slots</span>
          </button>
        </div>
      </div>

      {/* 3-Column Visual Breakdown: When Viewers Watch · Livestream vs VOD · How Viewers Watch */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Card 1: When Viewers Watch */}
        <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">When Viewers Watch</h3>
            <p className="text-xs text-slate-400 mt-0.5">Daytime vs. evening / nighttime share</p>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={WATCH_TIME_SPLIT}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={3}
                >
                  {WATCH_TIME_SPLIT.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const d = payload[0].payload as (typeof WATCH_TIME_SPLIT)[number];
                    return (
                      <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums text-white shadow-lg">
                        {d.name}: <strong>{d.value}%</strong>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80 text-xs">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-amber-300">
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span>Daytime</span>
              </div>
              <div className="font-mono tabular-nums text-base font-bold text-white">38.44%</div>
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sky-400">
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span>Nighttime</span>
              </div>
              <div className="font-mono tabular-nums text-base font-bold text-white">61.56%</div>
            </div>
          </div>
        </div>

        {/* Card 2: Livestream vs On Demand */}
        <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Livestream vs. On Demand</h3>
            <p className="text-xs text-slate-400 mt-0.5">Linear broadcast vs. VOD catalog consumption</p>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={DELIVERY_SPLIT}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={3}
                >
                  {DELIVERY_SPLIT.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const d = payload[0].payload as (typeof DELIVERY_SPLIT)[number];
                    return (
                      <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums text-white shadow-lg">
                        {d.name}: <strong>{d.value}%</strong>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80 text-xs">
            <div className="space-y-0.5">
              <div className="text-emerald-400">On Demand (VOD)</div>
              <div className="font-mono tabular-nums text-base font-bold text-white">83.46%</div>
            </div>
            <div className="space-y-0.5">
              <div className="text-violet-400">Livestream</div>
              <div className="font-mono tabular-nums text-base font-bold text-white">16.54%</div>
            </div>
          </div>
        </div>

        {/* Card 3: How Viewers Watch (Platform Breakdown) */}
        <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">How Viewers Watch</h3>
              <p className="text-xs text-slate-400 mt-0.5">Device &amp; Smart TV platform share</p>
            </div>
            <Tv className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            {DEVICE_PLATFORMS.map((dev) => (
              <div key={dev.platform} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className={dev.percent > 0 ? 'text-slate-200 font-medium' : 'text-slate-500'}>
                    {dev.platform}
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      dev.percent > 50
                        ? 'text-emerald-400 font-semibold'
                        : dev.percent > 0
                        ? 'text-slate-300'
                        : 'text-slate-600'
                    }`}
                  >
                    {dev.percent.toFixed(2)}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-xs bg-slate-900 overflow-hidden">
                  <div
                    className={dev.percent > 50 ? 'h-full bg-emerald-400' : 'h-full bg-cyan-400'}
                    style={{ width: `${Math.max(dev.percent > 0 ? 1.5 : 0, dev.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Geographic Locations Chart + Top Playlists & Top VOD Videos */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Top 10 Locations BarChart */}
        <div className="xl:col-span-5 p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Top Locations</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Views by country · UK (51.6%) &amp; US (39.0%) lead traffic
              </p>
            </div>
            <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={TOP_LOCATIONS}
                layout="vertical"
                margin={{ top: 2, right: 20, left: 6, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="country"
                  stroke="#cbd5e1"
                  fontSize={11}
                  width={96}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as LocationRow;
                    const pct = ((row.views / totalGeoViews) * 100).toFixed(1);
                    return (
                      <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums text-white shadow-xl">
                        <div className="font-sans font-semibold">{row.country}</div>
                        <div className="text-cyan-300 mt-0.5">
                          {row.views.toLocaleString()} views ({pct}%)
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="views" radius={[0, 4, 4, 0]} barSize={16}>
                  {TOP_LOCATIONS.map((entry, idx) => (
                    <Cell
                      key={entry.country}
                      fill={idx === 0 ? '#38bdf8' : idx === 1 ? '#34d399' : '#64748b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Top Video Playlists + Top VOD Videos with Rights Risk Screening */}
        <div className="xl:col-span-7 space-y-5">
          {/* Top Video Playlists */}
          <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <ListVideo className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Top Video Playlists</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">98 playlist views</span>
            </div>
            <div className="divide-y divide-slate-800/80 text-xs">
              {TOP_PLAYLISTS.map((pl, idx) => (
                <div
                  key={pl.title}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900/45 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono tabular-nums text-slate-500">0{idx + 1}</span>
                    <span className="font-medium text-white truncate">{pl.title}</span>
                  </div>
                  <span className="font-mono tabular-nums text-amber-300 font-semibold shrink-0">
                    {pl.views.toLocaleString()} views
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top VOD Videos with Automatic Compliance Flags */}
          <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Film className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Top VOD Videos &amp; Rights Risk Screen</span>
              </div>
              <button
                type="button"
                onClick={onOpenAuditor}
                className="text-xs text-cyan-300 hover:underline font-medium"
              >
                Open Full Compliance Auditor →
              </button>
            </div>

            <div className="divide-y divide-slate-800/80 text-xs">
              {TOP_VOD_VIDEOS.map((vid) => (
                <div
                  key={vid.title}
                  className={`p-4 space-y-1.5 ${
                    vid.rightsFlag === 'critical-copyright' ? 'bg-red-950/20' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-medium text-white break-all leading-snug">{vid.title}</div>
                    <span className="font-mono tabular-nums text-cyan-300 font-semibold whitespace-nowrap shrink-0">
                      {vid.views} views
                    </span>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11px]">
                    {vid.rightsFlag === 'critical-copyright' ? (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        <span className="text-red-300">
                          <strong>Critical Copyright Risk:</strong> {vid.rightsReason}
                        </span>
                      </>
                    ) : vid.rightsFlag === 'public-youtube' ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <span className="text-amber-200/90">
                          <strong>Public YouTube Attribution:</strong> {vid.rightsReason}
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span className="text-emerald-300">Cleared for Roku / VAST monetization</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Subscriptions, Pay-Per-View & Community Engagement Tables */}
      <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="font-semibold text-white">Direct Transaction &amp; Viewer Feedback Ledger</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-slate-400">
              Subscriptions: <strong className="text-white">{SNAPSHOT_SUBSCRIBERS} ($0.00)</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-slate-400">
              Pay Per View: <strong className="text-white">{SNAPSHOT_PPV_PURCHASES} ($0.00)</strong>
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto">
            {(
              [
                { id: 'revenue', label: 'Top by Revenue' },
                { id: 'purchases', label: 'Top by Purchases' },
                { id: 'renewals', label: 'Top by Renewals' },
                { id: 'engagement', label: 'Favorites & Ratings' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMonetizationTab(tab.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  monetizationTab === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              {monetizationTab === 'engagement' ? (
                <>
                  <Heart className="w-4 h-4 text-rose-400 shrink-0" />
                  <Star className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>No viewer favorites or star ratings recorded yet</span>
                </>
              ) : (
                <>
                  <DollarSign className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {monetizationTab === 'revenue'
                      ? 'No direct subscription or PPV video revenue recorded yet ($0.00)'
                      : monetizationTab === 'purchases'
                      ? '0 Pay-Per-View purchases recorded yet'
                      : '0 subscription renewals recorded yet'}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Your channel already has <strong className="text-slate-200">1,468 views</strong> and{' '}
              <strong className="text-slate-200">56.77 watch hours</strong> on free Roku TV. Rather than waiting on
              paywall purchases, attach 30-second S.T.E.A.R.Safe and local Detroit business sponsor pods to your
              original and public-domain schedule to monetize 100% directly.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenRevenueCalculator}
            className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Estimate AVOD Earnings
          </button>
        </div>
      </div>
    </div>
  );
};
