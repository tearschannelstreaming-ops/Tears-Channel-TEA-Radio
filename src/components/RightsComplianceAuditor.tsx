import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Download,
  Trash2,
  Plus,
  Database,
  ScanSearch,
  CalendarClock,
  Radio,
  FileCheck2,
  Ban,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import {
  DAYS,
  HOURS,
  PLAYLIST_SCHEDULER_STORAGE_KEY,
  WeeklyScheduleMap,
  formatHourLabel,
} from './PlaylistScheduler';
import { SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';
import { StoredExternalFeed } from './ExternalFeedIngest';
import { getSavedStreamUrl } from '../utils/streamConfig';
import {
  RuleSeverity,
  ComplianceRule,
  RuleHit,
  CUSTOM_RULES_STORAGE_KEY,
  COMPLIANCE_RULES_UPDATED_EVENT,
  BUILTIN_COMPLIANCE_RULES,
  extractHost,
  loadCustomComplianceRules,
  evaluateAssetCompliance,
} from '../utils/complianceEvaluator';

interface RightsComplianceAuditorProps {
  mediaList: StudioMediaAsset[];
  onQuarantineAsset: (assetId: string) => void;
  onVerifyAssetLicense: (assetId: string, licenseLabel: string) => void;
  onOpenScheduler: () => void;
  onOpenExternalFeedIngest: () => void;
  onNotify: (msg: string) => void;
}

type AuditSourceTag = 'Studio Library' | 'External M3U8 Registry' | '24h Playlist Schedule' | 'Primary Live URL';

interface AuditedAssetResult {
  id: string;
  assetId?: string;
  title: string;
  url: string;
  host: string;
  category: string;
  rightsStatus: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
  licenseLabel?: string;
  sources: AuditSourceTag[];
  scheduledSlots: string[];
  hits: RuleHit[];
  riskLevel: 'critical' | 'warning' | 'cleared';
  itemScore: number;
}

const EXTERNAL_FEEDS_STORAGE_KEY = 'tears_external_m3u8_feeds_v1';

function loadExternalFeeds(): StoredExternalFeed[] {
  try {
    const raw = localStorage.getItem(EXTERNAL_FEEDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredExternalFeed[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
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

export const RightsComplianceAuditor: React.FC<RightsComplianceAuditorProps> = ({
  mediaList,
  onQuarantineAsset,
  onVerifyAssetLicense,
  onOpenScheduler,
  onOpenExternalFeedIngest,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'report' | 'adhoc' | 'database'>('report');
  const [riskFilter, setRiskFilter] = useState<'all' | 'critical' | 'warning' | 'cleared'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [scanTick, setScanTick] = useState(0);
  const [lastScannedAt, setLastScannedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  // Live synced external feeds + weekly schedule
  const [externalFeeds, setExternalFeeds] = useState<StoredExternalFeed[]>(() => loadExternalFeeds());
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap | null>(() => loadWeeklySchedule());

  // Custom user-added compliance rules
  const [customRules, setCustomRules] = useState<ComplianceRule[]>(() => loadCustomComplianceRules());

  // Add-rule form state
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [newRuleMatchType, setNewRuleMatchType] = useState<'domain' | 'keyword'>('domain');
  const [newRuleSeverity, setNewRuleSeverity] = useState<RuleSeverity>('critical');
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleRationale, setNewRuleRationale] = useState('');

  // Ad-hoc pre-ingest tester state
  const [testTitle, setTestTitle] = useState('');
  const [testUrl, setTestUrl] = useState('');
  const [testRights, setTestRights] = useState<'original' | 'public-domain' | 'licensed' | 'public-youtube'>('original');

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_RULES_STORAGE_KEY, JSON.stringify(customRules));
      window.dispatchEvent(new CustomEvent(COMPLIANCE_RULES_UPDATED_EVENT));
    } catch {
      // ignore quota errors
    }
  }, [customRules]);

  useEffect(() => {
    const syncExternalSources = () => {
      setExternalFeeds(loadExternalFeeds());
      setWeeklySchedule(loadWeeklySchedule());
      setLastScannedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    };
    window.addEventListener(SCHEDULE_UPDATED_EVENT, syncExternalSources);
    window.addEventListener('storage', syncExternalSources);
    return () => {
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, syncExternalSources);
      window.removeEventListener('storage', syncExternalSources);
    };
  }, []);

  const allRules = useMemo(
    () => [...customRules, ...BUILTIN_COMPLIANCE_RULES],
    [customRules]
  );

  // Aggregate & audit all ingested assets across Library, External Feeds, 24h Schedule, and Primary Live URL
  const auditData = useMemo(() => {
    const byKey = new Map<
      string,
      {
        id: string;
        assetId?: string;
        title: string;
        url: string;
        category: string;
        rightsStatus: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
        licenseLabel?: string;
        sources: Set<AuditSourceTag>;
        scheduledSlots: Set<string>;
      }
    >();

    const upsert = (entry: {
      key: string;
      assetId?: string;
      title: string;
      url?: string;
      category: string;
      rightsStatus: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
      licenseLabel?: string;
      source: AuditSourceTag;
      slotLabel?: string;
    }) => {
      const existing = byKey.get(entry.key);
      if (existing) {
        existing.sources.add(entry.source);
        if (entry.slotLabel) existing.scheduledSlots.add(entry.slotLabel);
        if (!existing.url && entry.url) existing.url = entry.url;
        if (!existing.assetId && entry.assetId) existing.assetId = entry.assetId;
      } else {
        byKey.set(entry.key, {
          id: entry.key,
          assetId: entry.assetId,
          title: entry.title,
          url: entry.url || '',
          category: entry.category,
          rightsStatus: entry.rightsStatus,
          licenseLabel: entry.licenseLabel,
          sources: new Set([entry.source]),
          scheduledSlots: new Set(entry.slotLabel ? [entry.slotLabel] : []),
        });
      }
    };

    // 1. Studio Media Library
    for (const asset of mediaList) {
      const inferredRights: 'original' | 'public-domain' | 'licensed' | 'public-youtube' =
        asset.rightsStatus ||
        (asset.source === 'Internet Archive (Public Domain)'
          ? 'public-domain'
          : asset.source === 'YouTube Ingest' &&
            !asset.title.toLowerCase().includes('jeanell') &&
            !asset.title.toLowerCase().includes('t.e.a.r.s.')
          ? 'public-youtube'
          : 'original');

      upsert({
        key: asset.id,
        assetId: asset.id,
        title: asset.title,
        url: asset.sourceUrl,
        category: asset.category,
        rightsStatus: inferredRights,
        licenseLabel: asset.licenseLabel,
        source: 'Studio Library',
      });
    }

    // 2. Stored External M3U8 Registry
    for (const feed of externalFeeds) {
      upsert({
        key: feed.id,
        assetId: feed.id,
        title: feed.title,
        url: feed.url,
        category: feed.category,
        rightsStatus: feed.rightsStatus,
        licenseLabel: feed.rightsLabel,
        source: 'External M3U8 Registry',
      });
    }

    // 3. 7-Day 24-Hour Playlist Schedule
    if (weeklySchedule) {
      for (const day of DAYS) {
        const slots = weeklySchedule[day]?.slots || {};
        for (const hr of HOURS) {
          const items = slots[hr] || [];
          for (const item of items) {
            upsert({
              key: item.assetId || `sched-${item.title.toLowerCase().slice(0, 40)}`,
              assetId: mediaList.some((m) => m.id === item.assetId) ? item.assetId : undefined,
              title: item.title,
              url: item.sourceUrl,
              category: item.category,
              rightsStatus: item.rightsStatus,
              source: '24h Playlist Schedule',
              slotLabel: `${day.slice(0, 3)} ${formatHourLabel(hr)}`,
            });
          }
        }
      }
    }

    // 4. Primary Configured Master Live Stream URL (if set)
    const primaryLiveUrl = getSavedStreamUrl();
    if (primaryLiveUrl) {
      const alreadyMatched = Array.from(byKey.values()).find(
        (v) => v.url.toLowerCase() === primaryLiveUrl.toLowerCase()
      );
      if (alreadyMatched) {
        alreadyMatched.sources.add('Primary Live URL');
      } else {
        upsert({
          key: 'primary-live-master-url',
          title: 'Primary Channel Master Live Stream (.m3u8)',
          url: primaryLiveUrl,
          category: 'Live Broadcast',
          rightsStatus: 'original',
          source: 'Primary Live URL',
        });
      }
    }

    // Evaluate every aggregated item
    const results: AuditedAssetResult[] = Array.from(byKey.values()).map((item) => {
      const isScheduledLive = item.scheduledSlots.size > 0 || item.sources.has('Primary Live URL');
      const evaluated = evaluateAssetCompliance(
        {
          title: item.title,
          url: item.url,
          rightsStatus: item.rightsStatus,
          licenseLabel: item.licenseLabel,
          isScheduledLive,
        },
        allRules
      );

      return {
        id: item.id,
        assetId: item.assetId,
        title: item.title,
        url: item.url,
        host: extractHost(item.url),
        category: item.category,
        rightsStatus: item.rightsStatus,
        licenseLabel: item.licenseLabel,
        sources: Array.from(item.sources),
        scheduledSlots: Array.from(item.scheduledSlots),
        hits: evaluated.hits,
        riskLevel: evaluated.riskLevel,
        itemScore: evaluated.itemScore,
      };
    });

    // Sort: Critical first, then Warning, then Cleared
    const rank = { critical: 0, warning: 1, cleared: 2 };
    results.sort((a, b) => rank[a.riskLevel] - rank[b.riskLevel] || a.itemScore - b.itemScore);

    const criticalItems = results.filter((r) => r.riskLevel === 'critical');
    const warningItems = results.filter((r) => r.riskLevel === 'warning');
    const clearedItems = results.filter((r) => r.riskLevel === 'cleared');
    const liveCriticalCount = criticalItems.filter(
      (r) => r.scheduledSlots.length > 0 || r.sources.includes('Primary Live URL')
    ).length;

    const avgScore =
      results.length > 0
        ? results.reduce((acc, r) => acc + r.itemScore, 0) / results.length
        : 100;
    const complianceScore = Math.max(
      0,
      Math.min(100, Math.round(avgScore - liveCriticalCount * 8))
    );

    const readinessLabel =
      complianceScore >= 90 && criticalItems.length === 0
        ? 'Broadcast Cleared'
        : complianceScore >= 70 && criticalItems.length === 0
        ? 'Review Required'
        : 'Pre-Broadcast Hold';

    return {
      results,
      criticalItems,
      warningItems,
      clearedItems,
      liveCriticalCount,
      complianceScore,
      readinessLabel,
    };
  }, [mediaList, externalFeeds, weeklySchedule, allRules, scanTick]);

  // Ad-hoc scanner result
  const adhocResult = useMemo(() => {
    if (!testTitle.trim() && !testUrl.trim()) return null;
    return evaluateAssetCompliance(
      {
        title: testTitle.trim() || 'Untitled Test Asset',
        url: testUrl.trim(),
        rightsStatus: testRights,
        isScheduledLive: true,
      },
      allRules
    );
  }, [testTitle, testUrl, testRights, allRules]);

  const removeAssetFromWeeklySchedule = (targetAssetId: string, targetTitle: string) => {
    const current = loadWeeklySchedule();
    if (!current) return 0;
    let removedSlots = 0;
    const updated: WeeklyScheduleMap = { ...current };

    for (const day of DAYS) {
      const slots = current[day]?.slots || {};
      const nextSlots: typeof slots = {};
      for (const hr of HOURS) {
        const list = slots[hr] || [];
        const filtered = list.filter((item) => {
          const match = item.assetId === targetAssetId || item.title === targetTitle;
          if (match) removedSlots++;
          return !match;
        });
        if (filtered.length > 0) nextSlots[hr] = filtered;
      }
      updated[day] = { ...current[day], slots: nextSlots };
    }

    if (removedSlots > 0) {
      try {
        localStorage.setItem(PLAYLIST_SCHEDULER_STORAGE_KEY, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT));
        setWeeklySchedule(updated);
      } catch {
        // ignore storage errors
      }
    }
    return removedSlots;
  };

  const handleQuarantineItem = (item: AuditedAssetResult) => {
    const stripped = removeAssetFromWeeklySchedule(item.id, item.title);
    if (item.assetId) {
      onQuarantineAsset(item.assetId);
    }
    // Also strip from external feeds registry if present
    const feeds = loadExternalFeeds();
    if (feeds.some((f) => f.id === item.id || (item.url && f.url === item.url))) {
      const nextFeeds = feeds.filter((f) => f.id !== item.id && f.url !== item.url);
      try {
        localStorage.setItem(EXTERNAL_FEEDS_STORAGE_KEY, JSON.stringify(nextFeeds));
        setExternalFeeds(nextFeeds);
      } catch {
        // ignore storage errors
      }
    }
    setScanTick((t) => t + 1);
    onNotify(
      `Quarantined "${item.title}"${stripped > 0 ? ` and removed from ${stripped} scheduled 24h slot(s)` : ''}.`
    );
  };

  const handleQuarantineAllCritical = () => {
    if (auditData.criticalItems.length === 0) return;
    let count = 0;
    for (const item of auditData.criticalItems) {
      removeAssetFromWeeklySchedule(item.id, item.title);
      if (item.assetId) {
        onQuarantineAsset(item.assetId);
      }
      count++;
    }
    setScanTick((t) => t + 1);
    onNotify(`Quarantined all ${count} critical violation(s) and updated your compliance score.`);
  };

  const handleStripFromScheduleOnly = (item: AuditedAssetResult) => {
    const removed = removeAssetFromWeeklySchedule(item.id, item.title);
    setScanTick((t) => t + 1);
    onNotify(
      removed > 0
        ? `Removed "${item.title}" from ${removed} linear 24h schedule slot(s).`
        : `"${item.title}" is not currently scheduled in the 24h grid.`
    );
  };

  const handleRunManualScan = () => {
    setExternalFeeds(loadExternalFeeds());
    setWeeklySchedule(loadWeeklySchedule());
    setScanTick((t) => t + 1);
    setLastScannedAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    onNotify(
      `Audit complete: ${auditData.complianceScore}/100 (${auditData.readinessLabel}) across ${auditData.results.length} broadcast asset(s).`
    );
  };

  const handleAddCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleLabel.trim() || !newRulePattern.trim()) return;
    const rule: ComplianceRule = {
      id: `custom-${Date.now()}`,
      label: newRuleLabel.trim(),
      category: newRuleMatchType === 'domain' ? 'Blacklisted Domain' : 'Commercial Network / Studio',
      severity: newRuleSeverity,
      matchType: newRuleMatchType,
      pattern: newRulePattern.trim(),
      rationale: newRuleRationale.trim() || 'Custom station compliance rule added by T.E.A.R.S. Studio administrator.',
      isCustom: true,
    };
    setCustomRules((prev) => [rule, ...prev]);
    setNewRuleLabel('');
    setNewRulePattern('');
    setNewRuleRationale('');
    onNotify(`Added custom compliance rule "${rule.label}" and re-scanned all studio assets.`);
  };

  const handleExportAuditReport = () => {
    const payload = {
      network: 'T.E.A.R.S. Channel (Sovereign Independent)',
      domain: 'https://tearschannel.online',
      auditedAt: new Date().toISOString(),
      preBroadcastComplianceScore: auditData.complianceScore,
      verdict: auditData.readinessLabel,
      summary: {
        totalAssetsAudited: auditData.results.length,
        clearedCount: auditData.clearedItems.length,
        warningCount: auditData.warningItems.length,
        criticalCount: auditData.criticalItems.length,
        liveScheduledCriticalCount: auditData.liveCriticalCount,
        activeDatabaseRules: allRules.length,
      },
      findings: auditData.results.map((r) => ({
        title: r.title,
        url: r.url || null,
        rightsStatus: r.rightsStatus,
        sources: r.sources,
        scheduledSlots: r.scheduledSlots,
        riskLevel: r.riskLevel,
        itemScore: r.itemScore,
        ruleHits: r.hits.map((h) => ({
          rule: h.label,
          category: h.category,
          severity: h.severity,
          detail: h.detail,
        })),
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-prebroadcast-compliance-audit-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Exported Pre-Broadcast Rights & Compliance Audit dossier (JSON).');
  };

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditData.results.filter((item) => {
      if (riskFilter !== 'all' && item.riskLevel !== riskFilter) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.hits.some((h) => h.label.toLowerCase().includes(q) || h.detail.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [auditData.results, riskFilter, searchQuery]);

  const scoreToneClass =
    auditData.readinessLabel === 'Broadcast Cleared'
      ? 'text-emerald-400'
      : auditData.readinessLabel === 'Review Required'
      ? 'text-amber-300'
      : 'text-red-400';

  const scoreBarClass =
    auditData.readinessLabel === 'Broadcast Cleared'
      ? 'bg-emerald-400'
      : auditData.readinessLabel === 'Review Required'
      ? 'bg-amber-400'
      : 'bg-red-500';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400">
            Pre-Broadcast Clearance Engine · Copyright &amp; Domain Blacklist Scanner
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Automated Rights &amp; Compliance Auditor
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Continuously audits ingested Studio Library metadata, external <code className="font-mono text-slate-300">.m3u8</code>{' '}
            feeds, and 24-hour scheduled programs against copyrighted studio signatures, PRO music catalogs, and
            blacklisted domains to compute your live Pre-Broadcast Compliance Score.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunManualScan}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            <span>Re-Run Full Audit</span>
          </button>

          <button
            type="button"
            onClick={handleExportAuditReport}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Audit Dossier</span>
          </button>
        </div>
      </div>

      {/* Compliance Scoreboard & 4-Column KPI Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Dominant Pre-Broadcast Compliance Score Card */}
        <div
          className={`lg:col-span-5 p-5 rounded-xl border flex flex-col justify-between gap-4 ${
            auditData.readinessLabel === 'Pre-Broadcast Hold'
              ? 'bg-red-950/25 border-red-500/60'
              : auditData.readinessLabel === 'Review Required'
              ? 'bg-amber-950/20 border-amber-500/40'
              : 'bg-emerald-950/20 border-emerald-500/40'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-mono text-slate-400 block">
                Pre-Broadcast Compliance Score
              </span>
              <div className="flex items-baseline gap-2">
                <span className={`text-4xl font-bold font-mono tabular-nums ${scoreToneClass}`}>
                  {auditData.complianceScore}
                </span>
                <span className="text-sm font-mono text-slate-500">/ 100</span>
              </div>
            </div>

            <div className={`flex items-center gap-1.5 text-xs font-semibold ${scoreToneClass}`}>
              {auditData.readinessLabel === 'Broadcast Cleared' ? (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              ) : auditData.readinessLabel === 'Review Required' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              )}
              <span>{auditData.readinessLabel}</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${scoreBarClass}`}
                style={{ width: `${auditData.complianceScore}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <span>Last scan: {lastScannedAt}</span>
              <span>{allRules.length} active rules enforced</span>
            </div>
          </div>
        </div>

        {/* 3 Breakdown Metrics */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
            <span className="text-xs text-slate-400">Critical Violations</span>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                auditData.criticalItems.length > 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {auditData.criticalItems.length}
            </div>
            <span className="text-[11px] text-slate-400 font-mono tabular-nums mt-1">
              {auditData.liveCriticalCount > 0
                ? `${auditData.liveCriticalCount} active in 24h schedule`
                : '0 blacklisted/studio hits'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
            <span className="text-xs text-slate-400">License Warnings</span>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                auditData.warningItems.length > 0 ? 'text-amber-300' : 'text-slate-200'
              }`}
            >
              {auditData.warningItems.length}
            </div>
            <span className="text-[11px] text-slate-400 mt-1">
              PRO music, YouTube, or HTTP
            </span>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
            <span className="text-xs text-slate-400">Cleared for OTT / Roku</span>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
              {auditData.clearedItems.length}
              <span className="text-sm font-normal text-slate-500"> / {auditData.results.length}</span>
            </div>
            <span className="text-[11px] text-slate-400 mt-1">
              Original, Licensed, or Public Domain
            </span>
          </div>
        </div>
      </div>

      {/* Actionable Critical Alert Bar (only shown when critical items exist) */}
      {auditData.criticalItems.length > 0 && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-950/35 border border-red-500/60 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-red-200">
                {auditData.criticalItems.length} Critical Pre-Broadcast Violation
                {auditData.criticalItems.length === 1 ? '' : 's'} Detected
              </div>
              <p className="text-xs text-red-300/90">
                Quarantine flagged assets below to strip them from your 24-hour broadcast schedule and protect your
                Roku, Apple TV, Fire TV, and Google Play developer accounts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleQuarantineAllCritical}
            className="px-4 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>Quarantine All Critical ({auditData.criticalItems.length})</span>
          </button>
        </div>
      )}

      {/* Segmented Workspace Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'report' ? 'bg-[#1b5fa8] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Studio Audit Report ({auditData.results.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('adhoc')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'adhoc' ? 'bg-[#1b5fa8] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>Pre-Ingest URL &amp; Title Scanner</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('database')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'database' ? 'bg-[#1b5fa8] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Blacklist &amp; Copyright Rules ({allRules.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
            <span>24h Scheduler</span>
          </button>
          <button
            type="button"
            onClick={onOpenExternalFeedIngest}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Radio className="w-3.5 h-3.5 text-cyan-400" />
            <span>External Feeds</span>
          </button>
        </div>
      </div>

      {/* TAB 1: FULL STUDIO AUDIT REPORT */}
      {activeTab === 'report' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search audited titles, stream URLs, or matched rules..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
              {(
                [
                  { id: 'all', label: `All (${auditData.results.length})` },
                  { id: 'critical', label: `Critical (${auditData.criticalItems.length})` },
                  { id: 'warning', label: `Warnings (${auditData.warningItems.length})` },
                  { id: 'cleared', label: `Cleared (${auditData.clearedItems.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRiskFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    riskFilter === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredResults.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-1">
              <div className="text-sm font-semibold text-white">No assets match this compliance filter</div>
              <p className="text-xs text-slate-400">
                Switch filters above or run the Pre-Ingest Scanner to test an external stream URL or title.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden divide-y divide-slate-800/80">
              {filteredResults.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 transition-colors ${
                    item.riskLevel === 'critical'
                      ? 'bg-red-950/20'
                      : item.riskLevel === 'warning'
                      ? 'bg-amber-950/10'
                      : 'hover:bg-slate-900/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      {item.riskLevel === 'critical' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Critical Violation</span>
                        </span>
                      ) : item.riskLevel === 'warning' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>License Warning</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Cleared</span>
                        </span>
                      )}
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-mono tabular-nums text-slate-300">Score {item.itemScore}/100</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-slate-400">{item.category}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-mono text-slate-400">{item.rightsStatus}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-slate-400">{item.sources.join(' + ')}</span>
                    </div>

                    <h3 className="text-sm font-semibold text-white leading-snug">{item.title}</h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                      <span className="truncate max-w-xl" title={item.url || 'No external stream URL'}>
                        {item.url ? `Source: ${item.url}` : 'Local studio asset (no external URL)'}
                      </span>
                      {item.scheduledSlots.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-300">
                            Scheduled: {item.scheduledSlots.slice(0, 3).join(', ')}
                            {item.scheduledSlots.length > 3 ? ` (+${item.scheduledSlots.length - 3} more)` : ''}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Matched Compliance Hits */}
                    {item.hits.length > 0 && (
                      <div className="pt-1.5 space-y-1">
                        {item.hits.map((hit, idx) => (
                          <div
                            key={`${hit.ruleId}-${idx}`}
                            className={`text-xs flex items-start gap-2 ${
                              hit.severity === 'critical' ? 'text-red-300' : 'text-amber-200/90'
                            }`}
                          >
                            <span className="font-mono text-[11px] shrink-0 mt-0.5 text-slate-400">
                              [{hit.matchedOn}]
                            </span>
                            <span>
                              <strong className="font-semibold">{hit.label}:</strong> {hit.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Actionable Remediation Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.riskLevel === 'warning' && item.assetId && item.rightsStatus !== 'licensed' && (
                      <button
                        type="button"
                        onClick={() => {
                          onVerifyAssetLicense(item.assetId!, 'Written Broadcaster License Verified');
                          setScanTick((t) => t + 1);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        Verify Written License
                      </button>
                    )}

                    {item.scheduledSlots.length > 0 && item.riskLevel !== 'cleared' && (
                      <button
                        type="button"
                        onClick={() => handleStripFromScheduleOnly(item)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        Unschedule
                      </button>
                    )}

                    {item.riskLevel !== 'cleared' && (
                      <button
                        type="button"
                        onClick={() => handleQuarantineItem(item)}
                        className="px-3 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-900 border border-red-500/50 text-xs font-medium text-red-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Quarantine</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PRE-INGEST AD-HOC URL & METADATA SCANNER */}
      {activeTab === 'adhoc' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-white">Pre-Ingest Compliance Check</h3>
              <p className="text-xs text-slate-400">
                Paste any video title and external feed URL before uploading or scheduling to see whether it triggers
                copyright, PRO music, or domain-blacklist rules.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="audit-test-title" className="block text-xs text-slate-300 mb-1">
                  Video Title or Metadata String
                </label>
                <input
                  id="audit-test-title"
                  type="text"
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  placeholder="e.g. Comedy Central Live Feed or His Girl Friday (1940)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label htmlFor="audit-test-url" className="block text-xs text-slate-300 mb-1">
                  External Stream or Video URL (.m3u8 / .mp4)
                </label>
                <input
                  id="audit-test-url"
                  type="url"
                  value={testUrl}
                  onChange={(e) => setTestUrl(e.target.value)}
                  placeholder="https://stream.example.com/live/master.m3u8"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-cyan-300 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label htmlFor="audit-test-rights" className="block text-xs text-slate-300 mb-1">
                  Claimed Rights Basis
                </label>
                <select
                  id="audit-test-rights"
                  value={testRights}
                  onChange={(e) => setTestRights(e.target.value as typeof testRights)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="original">T.E.A.R.S. Original (100% Owned)</option>
                  <option value="public-domain">Public Domain / CC-BY</option>
                  <option value="licensed">Written Broadcaster License</option>
                  <option value="public-youtube">Public YouTube Upload</option>
                </select>
              </div>
            </div>

            {/* Quick Test Presets */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <span className="text-xs text-slate-400 block">Run instant test cases:</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTestTitle('USA Comedy Central Live IPTV');
                    setTestUrl('http://23.237.104.106:8080/USA_COMEDY_CENTRAL/index.m3u8');
                    setTestRights('original');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-red-300 transition-colors"
                >
                  Test Raw-IP Pirated IPTV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTestTitle('Rakuten Baby Shark FAST Proxy');
                    setTestUrl('https://jmp2.uk/plu-58af4c093a41ca9d4ecabe96.m3u8');
                    setTestRights('original');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-red-300 transition-colors"
                >
                  Test Scraped FAST Proxy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTestTitle('His Girl Friday (1940) — Verified Public Domain');
                    setTestUrl('https://archive.org/download/his_girl_friday/his_girl_friday_512kb.mp4');
                    setTestRights('public-domain');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-emerald-300 transition-colors"
                >
                  Test Verified Public Domain
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
            <div className="text-xs font-semibold text-white">Live Pre-Broadcast Verdict</div>
            {!adhocResult ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Enter a title or URL on the left (or click a test preset) to inspect its compliance score and rule
                matches in real time.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {adhocResult.riskLevel === 'cleared' ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        <span className="text-emerald-400">Cleared for Broadcast</span>
                      </>
                    ) : adhocResult.riskLevel === 'warning' ? (
                      <>
                        <AlertTriangle className="w-5 h-5 text-amber-300" />
                        <span className="text-amber-300">License Warning</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-5 h-5 text-red-400" />
                        <span className="text-red-400">Blocked — Do Not Air</span>
                      </>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-lg font-bold text-white">
                    {adhocResult.itemScore}/100
                  </span>
                </div>

                {adhocResult.hits.length === 0 ? (
                  <p className="text-xs text-emerald-300/90 leading-relaxed">
                    Passed all {allRules.length} blacklisted domain, commercial network, PRO music, and HTTPS transport
                    checks. Safe to ingest into your 24-hour playlist schedule.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {adhocResult.hits.map((hit, i) => (
                      <div
                        key={i}
                        className={`p-3 rounded-lg border text-xs space-y-1 ${
                          hit.severity === 'critical'
                            ? 'bg-red-950/30 border-red-500/40 text-red-200'
                            : 'bg-amber-950/20 border-amber-500/40 text-amber-200'
                        }`}
                      >
                        <div className="font-semibold">
                          {hit.label} · <span className="font-mono text-[11px] opacity-80">{hit.matchedOn}</span>
                        </div>
                        <p className="opacity-90 leading-relaxed">{hit.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BLACKLIST & COPYRIGHT SIGNATURE DATABASE */}
      {activeTab === 'database' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Add Custom Rule Form */}
          <form
            onSubmit={handleAddCustomRule}
            className="lg:col-span-4 p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3.5"
          >
            <div className="text-sm font-semibold text-white">Add Custom Blacklist / Copyright Rule</div>
            <p className="text-xs text-slate-400">
              Extend the scanner with station-specific blocked domains or restricted program keywords.
            </p>

            <div>
              <label htmlFor="rule-label" className="block text-xs text-slate-300 mb-1">
                Rule Name
              </label>
              <input
                id="rule-label"
                type="text"
                required
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="e.g. Expired Syndication Partner"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="rule-type" className="block text-xs text-slate-300 mb-1">
                  Match Target
                </label>
                <select
                  id="rule-type"
                  value={newRuleMatchType}
                  onChange={(e) => setNewRuleMatchType(e.target.value as 'domain' | 'keyword')}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="domain">Blacklisted Domain</option>
                  <option value="keyword">Title / URL Keyword</option>
                </select>
              </div>
              <div>
                <label htmlFor="rule-severity" className="block text-xs text-slate-300 mb-1">
                  Severity
                </label>
                <select
                  id="rule-severity"
                  value={newRuleSeverity}
                  onChange={(e) => setNewRuleSeverity(e.target.value as RuleSeverity)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="critical">Critical Block</option>
                  <option value="warning">License Warning</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="rule-pattern" className="block text-xs text-slate-300 mb-1">
                Comma-Separated Domains or Keywords
              </label>
              <input
                id="rule-pattern"
                type="text"
                required
                value={newRulePattern}
                onChange={(e) => setNewRulePattern(e.target.value)}
                placeholder="e.g. bad-iptv.net, pirate-relay.tv"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-cyan-300 placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label htmlFor="rule-rationale" className="block text-xs text-slate-300 mb-1">
                Compliance Rationale (Optional)
              </label>
              <input
                id="rule-rationale"
                type="text"
                value={newRuleRationale}
                onChange={(e) => setNewRuleRationale(e.target.value)}
                placeholder="Reason for pre-broadcast hold or clearance check"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Rule &amp; Re-Scan</span>
            </button>
          </form>

          {/* Active Rules List */}
          <div className="lg:col-span-8 rounded-xl bg-slate-950 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
            {allRules.map((rule) => (
              <div key={rule.id} className="p-4 flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span
                      className={`font-semibold ${
                        rule.severity === 'critical' ? 'text-red-400' : 'text-amber-300'
                      }`}
                    >
                      {rule.severity === 'critical' ? 'Critical Block' : 'Warning'}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">{rule.category}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-slate-500">
                      {rule.isCustom ? 'Custom Station Rule' : 'Built-in Database'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-white">{rule.label}</div>
                  <p className="text-xs text-slate-400">{rule.rationale}</p>
                  <div className="text-[11px] font-mono text-slate-500 break-words">
                    Signatures: {rule.pattern}
                  </div>
                </div>

                {rule.isCustom && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomRules((prev) => prev.filter((r) => r.id !== rule.id));
                      onNotify(`Removed custom rule "${rule.label}".`);
                    }}
                    className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-slate-900 transition-colors shrink-0"
                    title="Delete custom rule"
                    aria-label={`Delete rule ${rule.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
