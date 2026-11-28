import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Radio,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Bookmark,
  SlidersHorizontal,
  ArrowUpDown,
  MapPin,
  ChevronDown,
  ChevronUp,
  Search,
  RefreshCw,
} from 'lucide-react';
import {
  FrequencyCandidate,
  FrequencyComplianceStatus,
  FrequencyScoutResult,
} from '../types';

export interface RadioFrequencyListProps {
  scoutResult: FrequencyScoutResult | null;
  isLoading?: boolean;
  onRunScout?: () => void;
  onFilteredChange?: (filtered: FrequencyCandidate[]) => void;
}

type StatusFilter = 'all' | 'viable' | FrequencyComplianceStatus;
type BandFilter = 'all' | 'nce' | 'commercial';
type SortOption = 'compliance' | 'freq-asc' | 'freq-desc' | 'proximity';

const SHORTLIST_STORAGE_KEY = 'tears_radio_frequency_shortlist_v1';

const parseMiles = (distanceStr?: string): number => {
  if (!distanceStr) return 999;
  const match = distanceStr.match(/(\d+(?:\.\d+)?)\s*(?:mi|miles)/i);
  return match ? parseFloat(match[1]) : 999;
};

const deriveProximityMetrics = (item: FrequencyCandidate) => {
  if (item.proximityMetrics) {
    return item.proximityMetrics;
  }

  const channelSeparation =
    item.complianceStatus === 'Co-Channel Occupied'
      ? '0 kHz (Co-Channel)'
      : item.complianceStatus === '1st-Adj Conflict'
      ? '±200 kHz (1st-Adj)'
      : item.complianceStatus === 'Waiver Needed (2nd-Adj)'
      ? '±400 kHz (2nd-Adj)'
      : '≥600 kHz Clear';

  const serviceContourRadius = item.eligibleServices.some((s) =>
    s.toLowerCase().includes('lpfm')
  )
    ? '~3.5 mi (100W LPFM)'
    : '~200 ft (Part 15)';

  return {
    nearestConflictDistance: item.nearbyConflicts.split(',')[0]?.trim() || 'Metro Detroit / Windsor',
    channelSeparation,
    serviceContourRadius,
  };
};

export const RadioFrequencyList: React.FC<RadioFrequencyListProps> = ({
  scoutResult,
  isLoading = false,
  onRunScout,
  onFilteredChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [bandFilter, setBandFilter] = useState<BandFilter>('all');
  const [shortlistOnly, setShortlistOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('compliance');
  const [expandedFreqs, setExpandedFreqs] = useState<Record<string, boolean>>({});
  const [shortlistedFreqs, setShortlistedFreqs] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(SHORTLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SHORTLIST_STORAGE_KEY, JSON.stringify(shortlistedFreqs));
    } catch {
      // Ignore storage quota errors
    }
  }, [shortlistedFreqs]);

  const toggleShortlist = (freq: string) => {
    setShortlistedFreqs((prev) =>
      prev.includes(freq) ? prev.filter((f) => f !== freq) : [...prev, freq]
    );
  };

  const toggleExpanded = (freq: string) => {
    setExpandedFreqs((prev) => ({ ...prev, [freq]: !prev[freq] }));
  };

  const filteredFrequencies = useMemo(() => {
    if (!scoutResult) return [];

    const q = searchQuery.trim().toLowerCase();
    const statusPriority: Record<FrequencyComplianceStatus, number> = {
      'Candidate Clear': 0,
      'Waiver Needed (2nd-Adj)': 1,
      '1st-Adj Conflict': 2,
      'Co-Channel Occupied': 3,
    };

    return scoutResult.frequencies
      .filter((item) => {
        if (shortlistOnly && !shortlistedFreqs.includes(item.frequencyMhz)) {
          return false;
        }
        if (bandFilter === 'nce' && !item.bandType.includes('88.1')) return false;
        if (bandFilter === 'commercial' && !item.bandType.includes('92.1')) return false;

        if (statusFilter === 'viable') {
          if (
            item.complianceStatus !== 'Candidate Clear' &&
            item.complianceStatus !== 'Waiver Needed (2nd-Adj)'
          ) {
            return false;
          }
        } else if (statusFilter !== 'all' && item.complianceStatus !== statusFilter) {
          return false;
        }

        if (q) {
          const prox = deriveProximityMetrics(item);
          const haystack = `${item.frequencyMhz} ${item.channelNumber} ${item.nearbyConflicts} ${item.spacingAnalysis} ${item.fccRuleRef} ${item.eligibleServices.join(' ')} ${prox.nearestConflictDistance} ${prox.channelSeparation}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const freqA = parseFloat(a.frequencyMhz);
        const freqB = parseFloat(b.frequencyMhz);
        if (sortBy === 'freq-asc') return freqA - freqB;
        if (sortBy === 'freq-desc') return freqB - freqA;
        if (sortBy === 'proximity') {
          const distA = parseMiles(deriveProximityMetrics(a).nearestConflictDistance);
          const distB = parseMiles(deriveProximityMetrics(b).nearestConflictDistance);
          return distB - distA; // Farthest conflict distance first
        }
        const prioDiff =
          (statusPriority[a.complianceStatus] ?? 9) -
          (statusPriority[b.complianceStatus] ?? 9);
        return prioDiff !== 0 ? prioDiff : freqA - freqB;
      });
  }, [scoutResult, searchQuery, statusFilter, bandFilter, shortlistOnly, shortlistedFreqs, sortBy]);

  const onFilteredChangeRef = useRef(onFilteredChange);
  onFilteredChangeRef.current = onFilteredChange;

  useEffect(() => {
    onFilteredChangeRef.current?.(filteredFrequencies);
  }, [filteredFrequencies]);

  const renderStatus = (status: FrequencyComplianceStatus) => {
    switch (status) {
      case 'Candidate Clear':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Candidate Clear</span>
          </span>
        );
      case 'Waiver Needed (2nd-Adj)':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Waiver Needed (2nd-Adj)</span>
          </span>
        );
      case '1st-Adj Conflict':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-400">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>1st-Adj Conflict</span>
          </span>
        );
      case 'Co-Channel Occupied':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Co-Channel Occupied</span>
          </span>
        );
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between text-xs font-mono text-amber-300">
          <span className="inline-flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Querying Google Search for Detroit &amp; Windsor FM spectrum cards...</span>
          </span>
          <span className="tabular-nums">42.390433, -83.206127</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-56 rounded-xl bg-slate-950 border border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!scoutResult) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center mx-auto text-amber-400">
          <Radio className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-lg mx-auto">
          <h4 className="text-base font-semibold text-white">
            Ready to Screen 14177 Saint Marys Street FM Channels
          </h4>
          <p className="text-xs text-slate-400 leading-relaxed">
            Run a live Google Search-grounded scan of Northwest Detroit (`42.390433, -83.206127`) to populate filterable frequency cards with FCC spacing status and transmitter proximity metrics.
          </p>
        </div>
        {onRunScout && (
          <button
            type="button"
            onClick={onRunScout}
            className="px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center gap-2 transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>Run Spectrum Scan for 14177 Saint Marys St</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800">
      {/* Stateful Filter & Sort Toolbar */}
      <div className="p-4 sm:px-6 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({scoutResult.frequencies.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('viable')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === 'viable'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Clear / Waiver
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('1st-Adj Conflict')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === '1st-Adj Conflict'
                  ? 'bg-orange-500/20 text-orange-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              1st-Adj
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Co-Channel Occupied')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === 'Co-Channel Occupied'
                  ? 'bg-red-500/20 text-red-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Occupied
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setBandFilter('all')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                bandFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Bands
            </button>
            <button
              type="button"
              onClick={() => setBandFilter('nce')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                bandFilter === 'nce'
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              88.1–91.9
            </button>
            <button
              type="button"
              onClick={() => setBandFilter('commercial')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                bandFilter === 'commercial'
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              92.1–107.9
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShortlistOnly((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              shortlistOnly
                ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${shortlistOnly ? 'fill-current' : ''}`} />
            <span>Shortlist ({shortlistedFreqs.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter MHz, callsign, miles..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              setSortBy((prev) =>
                prev === 'compliance'
                  ? 'proximity'
                  : prev === 'proximity'
                  ? 'freq-asc'
                  : prev === 'freq-asc'
                  ? 'freq-desc'
                  : 'compliance'
              )
            }
            className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {sortBy === 'compliance'
                ? 'Sort: Viability'
                : sortBy === 'proximity'
                ? 'Sort: Proximity'
                : sortBy === 'freq-asc'
                ? 'Sort: MHz ↑'
                : 'Sort: MHz ↓'}
            </span>
          </button>
        </div>
      </div>

      {/* Card-Based Frequency Grid */}
      <div className="p-6">
        {filteredFrequencies.length === 0 ? (
          <div className="p-8 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-2">
            <p className="text-sm text-slate-300">
              No frequencies match your active filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setBandFilter('all');
                setShortlistOnly(false);
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-amber-400 hover:underline"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredFrequencies.map((item) => {
              const metrics = deriveProximityMetrics(item);
              const isShortlisted = shortlistedFreqs.includes(item.frequencyMhz);
              const isExpanded = !!expandedFreqs[item.frequencyMhz];

              return (
                <article
                  key={item.frequencyMhz}
                  className="rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  {/* Card Top: Frequency, Channel & Bookmark */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-baseline gap-2.5">
                          <h4 className="text-2xl font-bold font-mono tabular-nums text-white tracking-tight">
                            {item.frequencyMhz}
                          </h4>
                          <span className="text-xs font-mono tabular-nums text-slate-400">
                            Ch. {item.channelNumber}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {item.bandType}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleShortlist(item.frequencyMhz)}
                        aria-label={
                          isShortlisted
                            ? `Remove ${item.frequencyMhz} from shortlist`
                            : `Save ${item.frequencyMhz} to shortlist`
                        }
                        className={`p-2 rounded-lg border transition-colors shrink-0 ${
                          isShortlisted
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-400'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <Bookmark
                          className={`w-4 h-4 ${isShortlisted ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>

                    {/* Explicit Status Line */}
                    <div className="flex items-center justify-between gap-2">
                      {renderStatus(item.complianceStatus)}
                      <span className="text-xs font-mono text-cyan-300">
                        {item.fccRuleRef}
                      </span>
                    </div>

                    {/* Proximity Metrics Strip (Hairline Dividers, Zero Nested Cards) */}
                    <div className="border-y border-slate-800/90 py-3 grid grid-cols-1 gap-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>Nearest Conflict</span>
                        </span>
                        <span className="font-mono tabular-nums font-medium text-white text-right truncate">
                          {metrics.nearestConflictDistance}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Channel Offset</span>
                        <span className="font-mono tabular-nums text-slate-200 text-right">
                          {metrics.channelSeparation}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Est. Service Contour</span>
                        <span className="font-mono tabular-nums text-slate-200 text-right">
                          {metrics.serviceContourRadius}
                        </span>
                      </div>
                    </div>

                    {/* Incumbent Stations & Eligible Services */}
                    <div className="space-y-1.5 text-xs">
                      <div>
                        <span className="text-slate-500 font-mono">Conflicts: </span>
                        <span className="text-slate-200">{item.nearbyConflicts}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 font-mono">Eligible: </span>
                        <span className="text-slate-300">
                          {item.eligibleServices.join(' · ')}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Engineering Notes */}
                    {isExpanded && (
                      <div className="pt-3 border-t border-slate-800/80 space-y-2 text-xs">
                        <div>
                          <span className="font-mono text-slate-400 block mb-0.5">
                            Spacing &amp; Border Notes
                          </span>
                          <p className="text-slate-300 leading-relaxed">
                            {item.spacingAnalysis}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-slate-400 block mb-0.5">
                            Compliance Next Step
                          </span>
                          <p className="text-amber-300 leading-relaxed">
                            {item.recommendedAction}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Footer Action */}
                  <div className="pt-2 flex items-center justify-between border-t border-slate-800/60">
                    <span className="text-[11px] font-mono text-slate-500 truncate">
                      {scoutResult.decimalCoords.lat}, {scoutResult.decimalCoords.lng}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(item.frequencyMhz)}
                      className="text-xs font-semibold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'Spacing & Action'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
