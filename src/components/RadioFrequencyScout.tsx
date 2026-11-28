import React, { useState, useMemo, useCallback } from 'react';
import {
  Radio,
  Search,
  MapPin,
  Copy,
  Check,
  Download,
  ExternalLink,
  ShieldAlert,
  RefreshCw,
  FileText,
} from 'lucide-react';
import {
  FrequencyCandidate,
  FrequencyScoutResult,
} from '../types';
import { RadioFrequencyList } from './RadioFrequencyList';

type ServiceMode = 'all' | 'lpfm' | 'part15' | 'nce';

const DEFAULT_ADDRESS = '14177 Saint Marys St, Detroit, MI 48227';
const DEFAULT_LAT = '42.390433';
const DEFAULT_LNG = '-83.206127';
const DEFAULT_DMS_LAT = `42° 23' 25.6" N`;
const DEFAULT_DMS_LNG = `83° 12' 22.1" W`;

export const RadioFrequencyScout: React.FC = () => {
  const [address, setAddress] = useState(DEFAULT_ADDRESS);
  const [latitude, setLatitude] = useState(DEFAULT_LAT);
  const [longitude, setLongitude] = useState(DEFAULT_LNG);
  const [serviceMode, setServiceMode] = useState<ServiceMode>('all');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scoutResult, setScoutResult] = useState<FrequencyScoutResult | null>(null);
  const [exportableFrequencies, setExportableFrequencies] = useState<FrequencyCandidate[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleFilteredChange = useCallback((filtered: FrequencyCandidate[]) => {
    setExportableFrequencies(filtered);
  }, []);

  const handleRunScout = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!address.trim()) {
      setErrorMessage('Enter a street address or transmitter site before scanning.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/radio/frequency-scout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: address.trim(),
          latitude: latitude.trim() || undefined,
          longitude: longitude.trim() || undefined,
          serviceClass: serviceMode,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Request failed with status ${response.status}`);
      }

      const typed = data as FrequencyScoutResult;
      setScoutResult(typed);
      setExportableFrequencies(typed.frequencies);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete frequency scan.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!scoutResult) return;
    const rowsToExport =
      exportableFrequencies.length > 0 ? exportableFrequencies : scoutResult.frequencies;
    if (rowsToExport.length === 0) return;

    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const headers = [
      'Frequency (MHz)',
      'FCC Channel',
      'Band',
      'Compliance Status',
      'Nearest Conflict Distance',
      'Channel Separation',
      'Service Contour Radius',
      'Eligible Services',
      'Nearby Conflicts',
      'Spacing & Engineering Notes',
      'FCC Rule',
      'Recommended Action',
    ];

    const rows = rowsToExport.map((item) => [
      item.frequencyMhz,
      item.channelNumber,
      item.bandType,
      item.complianceStatus,
      item.proximityMetrics?.nearestConflictDistance || '',
      item.proximityMetrics?.channelSeparation || '',
      item.proximityMetrics?.serviceContourRadius || '',
      item.eligibleServices.join('; '),
      item.nearbyConflicts,
      item.spacingAnalysis,
      item.fccRuleRef,
      item.recommendedAction,
    ]);

    const csvContent =
      [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fcc-lpfm-scout-${scoutResult.decimalCoords.lat}_${scoutResult.decimalCoords.lng}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const summaryCounts = useMemo(() => {
    if (!scoutResult) return { total: 0, viable: 0, conflicts: 0 };
    const viable = scoutResult.frequencies.filter(
      (f) =>
        f.complianceStatus === 'Candidate Clear' ||
        f.complianceStatus === 'Waiver Needed (2nd-Adj)'
    ).length;
    return {
      total: scoutResult.frequencies.length,
      viable,
      conflicts: scoutResult.frequencies.length - viable,
    };
  }, [scoutResult]);

  const activeDecimalLat = scoutResult?.decimalCoords.lat || latitude || DEFAULT_LAT;
  const activeDecimalLng = scoutResult?.decimalCoords.lng || longitude || DEFAULT_LNG;
  const activeDmsLat = scoutResult?.dmsCoords.lat || DEFAULT_DMS_LAT;
  const activeDmsLng = scoutResult?.dmsCoords.lng || DEFAULT_DMS_LNG;

  return (
    <section className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
      {/* Header & Site Coordinates Strip */}
      <div className="p-6 border-b border-slate-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
              <Radio className="w-4 h-4 shrink-0" />
              <span>T.E.A.R.ADIO SPECTRUM COMPLIANCE · GOOGLE SEARCH GROUNDED</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Radio Frequency Scout
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Query live FM, LPFM, translator, and cross-border Windsor allocations around your transmitter site to screen non-overlapping frequencies under 47 CFR § 73.807 and § 15.239.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://www.fcc.gov/encyclopedia/low-power-fm-lpfm-channel-finder"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>FCC LPFM Finder</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
            <a
              href="https://fccinfo.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>FCCInfo Radius Check</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          </div>
        </div>

        {/* FCC LMS Coordinate Readout Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-950 border border-slate-800">
            <div className="min-w-0">
              <span className="text-[11px] font-mono text-slate-400 block">
                Decimal Degrees (Channel Finder / GIS)
              </span>
              <span className="text-sm font-mono tabular-nums font-semibold text-white truncate block">
                {activeDecimalLat}, {activeDecimalLng}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(`${activeDecimalLat}, ${activeDecimalLng}`, 'dec')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300 inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              {copiedKey === 'dec' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'dec' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-950 border border-slate-800">
            <div className="min-w-0">
              <span className="text-[11px] font-mono text-slate-400 block">
                DMS NAD83 (FCC Form 2100 Schedule 318)
              </span>
              <span className="text-sm font-mono tabular-nums font-semibold text-amber-300 truncate block">
                {activeDmsLat} / {activeDmsLng}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(`${activeDmsLat}, ${activeDmsLng}`, 'dms')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300 inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              {copiedKey === 'dms' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'dms' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Query Form */}
        <form onSubmit={handleRunScout} className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
          <div className="lg:col-span-5">
            <label htmlFor="scout-address" className="block text-xs font-medium text-slate-300 mb-1">
              Transmitter Site Address
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="scout-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="14177 Saint Marys St, Detroit, MI 48227"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="scout-lat" className="block text-xs font-medium text-slate-300 mb-1">
              Latitude
            </label>
            <input
              id="scout-lat"
              type="text"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="42.390433"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono tabular-nums text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="scout-lng" className="block text-xs font-medium text-slate-300 mb-1">
              Longitude
            </label>
            <input
              id="scout-lng"
              type="text"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="-83.206127"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono tabular-nums text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="lg:col-span-3 flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="scout-service" className="block text-xs font-medium text-slate-300 mb-1">
                FCC Class
              </label>
              <select
                id="scout-service"
                value={serviceMode}
                onChange={(e) => setServiceMode(e.target.value as ServiceMode)}
                className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
              >
                <option value="all">All FM (LPFM + Part 15)</option>
                <option value="lpfm">LPFM 100W (§ 73.807)</option>
                <option value="part15">Part 15 (§ 15.239)</option>
                <option value="nce">NCE Band (88.1–91.9)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black font-bold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>{isLoading ? 'Scouting...' : 'Scout FM'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div className="mx-6 my-6 p-4 rounded-xl bg-red-950/50 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <div className="font-semibold text-red-200">Frequency Scout Error</div>
              <p className="text-red-300/90 text-xs leading-relaxed">{errorMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleRunScout()}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-100 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Retry Scan</span>
          </button>
        </div>
      )}

      {/* Executive Summary & KPI Strip */}
      {!isLoading && scoutResult && (
        <div className="p-6 space-y-4 bg-slate-950/40 border-b border-slate-800">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-mono text-slate-400">
                Site: <span className="text-white">{scoutResult.resolvedAddress}</span> · Updated{' '}
                <span className="tabular-nums">
                  {new Date(scoutResult.scoutedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed max-w-4xl">
                {scoutResult.executiveSummary}
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={scoutResult.frequencies.length === 0}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Export CSV</span>
            </button>
          </div>

          {scoutResult.fccWindowNotice && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
              <FileText className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{scoutResult.fccWindowNotice}</span>
            </div>
          )}

          {/* Summary KPI Row */}
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-mono text-slate-400 block">Channels Screened</span>
              <span className="text-lg font-bold font-mono tabular-nums text-white">
                {summaryCounts.total}
              </span>
            </div>
            <div className="px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-mono text-emerald-400 block">
                Clear / Waiver Viable
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                {summaryCounts.viable}
              </span>
            </div>
            <div className="px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-mono text-red-400 block">
                Occupied / Adjacent Block
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-red-400">
                {summaryCounts.conflicts}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Stateful Card-Based Frequency List */}
      <RadioFrequencyList
        scoutResult={scoutResult}
        isLoading={isLoading}
        onRunScout={() => handleRunScout()}
        onFilteredChange={handleFilteredChange}
      />

      {/* Grounding Sources Footer */}
      {!isLoading && scoutResult?.sources && scoutResult.sources.length > 0 && (
        <div className="p-6 bg-slate-950/60 border-t border-slate-800 space-y-2.5">
          <span className="text-xs font-mono text-slate-400 block">
            Google Search Verification Sources ({scoutResult.sources.length})
          </span>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
            {scoutResult.sources.map((src, i) => (
              <a
                key={`${src.uri}-${i}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1"
              >
                <span>{src.title || src.uri}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
