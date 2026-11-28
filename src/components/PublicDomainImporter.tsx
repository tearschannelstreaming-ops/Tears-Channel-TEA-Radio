import React, { useState, useMemo } from 'react';
import {
  Search,
  ShieldCheck,
  Film,
  Tv,
  BookOpen,
  Music,
  Landmark,
  Plus,
  Check,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  CalendarClock,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import { ChannelId } from '../types';

export interface PublicDomainCatalogEntry {
  identifier: string;
  title: string;
  creator: string;
  year: string;
  collection: 'feature_films' | 'classic_cartoons' | 'prelinger' | 'classic_tv' | 'librivoxaudio';
  mediaType: 'movies' | 'audio';
  duration: string;
  licenseLabel: string;
  description: string;
  directStreamUrl?: string;
  category: StudioMediaAsset['category'];
  channelId: ChannelId;
}

const BLOCKED_COPYRIGHT_TERMS = [
  'starz',
  'disney',
  'bluey',
  'pinkfong',
  'baby shark',
  'lifetime',
  'comedy central',
  'hbo',
  'showtime',
  'paramount',
  'netflix',
  'espn',
  'nickelodeon',
  'cartoon network',
  'gracie',
  'cocomelon',
  'marvel',
  'warner bros',
  'universal pictures',
];

const CURATED_PUBLIC_DOMAIN_ITEMS: PublicDomainCatalogEntry[] = [
  {
    identifier: 'night_of_the_living_dead',
    title: 'Night of the Living Dead (1968) — Public Domain Restoration',
    creator: 'George A. Romero · Image Ten',
    year: '1968',
    collection: 'feature_films',
    mediaType: 'movies',
    duration: '1:35:52',
    licenseLabel: 'Public Domain Mark 1.0',
    description:
      'Landmark independent horror classic that entered the US public domain upon release due to omitted copyright notice. Cleared for 24/7 OTT & VAST ad breaks.',
    directStreamUrl: 'https://archive.org/download/night_of_the_living_dead/night_of_the_living_dead_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'his_girl_friday',
    title: 'His Girl Friday (1940) — Classic Screwball Comedy',
    creator: 'Howard Hawks · Cary Grant & Rosalind Russell',
    year: '1940',
    collection: 'feature_films',
    mediaType: 'movies',
    duration: '1:31:55',
    licenseLabel: 'Public Domain (Copyright Not Renewed)',
    description:
      'Fast-talking newsroom comedy starring Cary Grant and Rosalind Russell. Verified US public domain feature film ready for prime-time broadcast.',
    directStreamUrl: 'https://archive.org/download/his_girl_friday/his_girl_friday_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'Charade_201507',
    title: 'Charade (1963) — Classic Mystery Thriller',
    creator: 'Stanley Donen · Audrey Hepburn & Cary Grant',
    year: '1963',
    collection: 'feature_films',
    mediaType: 'movies',
    duration: '1:53:10',
    licenseLabel: 'Public Domain Mark 1.0',
    description:
      'Parisian romantic suspense classic starring Audrey Hepburn and Cary Grant. Entered the public domain at release due to defective copyright notice.',
    directStreamUrl: 'https://archive.org/download/Charade_201507/Charade.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'superman_1941',
    title: 'Classic Animation: Superman — The Mad Scientist (1941)',
    creator: 'Fleischer Studios',
    year: '1941',
    collection: 'classic_cartoons',
    mediaType: 'movies',
    duration: '10:25',
    licenseLabel: 'Public Domain Mark 1.0',
    description:
      'Academy Award-nominated 1941 Technicolor theatrical cartoon from Fleischer Studios. Safe, legal children and family matinee programming.',
    directStreamUrl: 'https://archive.org/download/superman_1941/superman_1941_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'Popeye_forPresident',
    title: 'Classic Animation: Popeye the Sailor Classic Reel',
    creator: 'Fleischer Studios · Public Domain Cartoons',
    year: '1956',
    collection: 'classic_cartoons',
    mediaType: 'movies',
    duration: '06:20',
    licenseLabel: 'Public Domain (Unrenewed Cartoon)',
    description:
      'Classic family animation short with cleared US public domain status. Ideal legal replacement for copyrighted kids channels.',
    directStreamUrl: 'https://archive.org/download/Popeye_forPresident/Popeye_forPresident_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'BettyBoopMinnieTheMoocher',
    title: 'Classic Animation: Betty Boop — Minnie the Moocher (1932)',
    creator: 'Fleischer Studios · Cab Calloway',
    year: '1932',
    collection: 'classic_cartoons',
    mediaType: 'movies',
    duration: '07:55',
    licenseLabel: 'Public Domain Mark 1.0',
    description:
      'Historic 1932 jazz-era animated short featuring Cab Calloway and his orchestra. Cleared for family and cultural showcase hours.',
    directStreamUrl: 'https://archive.org/download/BettyBoopMinnieTheMoocher/BettyBoopMinnieTheMoocher_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'DetroitY1950',
    title: 'Prelinger Archive: Dynamic Detroit & Motor City Heritage',
    creator: 'Prelinger Archives · Industrial Documentary',
    year: '1950',
    collection: 'prelinger',
    mediaType: 'movies',
    duration: '24:15',
    licenseLabel: 'Public Domain (Prelinger Archives)',
    description:
      'Historic documentary footage of Detroit architecture, manufacturing corridors, and urban neighborhoods — ideal between Real Estate TV segments.',
    directStreamUrl: 'https://archive.org/download/DetroitY1950/DetroitY1950_512kb.mp4',
    category: 'Real Estate',
    channelId: 'real-estate-tv',
  },
  {
    identifier: 'DriverEd1950',
    title: 'Prelinger Archive: Highway Safety & Defensive Driving',
    creator: 'Prelinger Archives · Public Safety Film',
    year: '1952',
    collection: 'prelinger',
    mediaType: 'movies',
    duration: '14:40',
    licenseLabel: 'Public Domain (Prelinger Archives)',
    description:
      'Vintage public-domain traffic safety film pairing naturally with S.T.E.A.R.Safe Technologies highway safety dispatches.',
    directStreamUrl: 'https://archive.org/download/DriverEd1950/DriverEd1950_512kb.mp4',
    category: 'Safety Dispatch',
    channelId: 'business-spotlight',
  },
  {
    identifier: 'sherlock_holmes_1954_ep01',
    title: 'Classic TV: The Adventures of Sherlock Holmes — Pilot',
    creator: 'Sheldon Reynolds Productions · Ronald Howard',
    year: '1954',
    collection: 'classic_tv',
    mediaType: 'movies',
    duration: '26:30',
    licenseLabel: 'Public Domain Television',
    description:
      'Half-hour classic detective television episode cleared in the public domain for linear 24/7 mystery blocks.',
    directStreamUrl: 'https://archive.org/download/sherlock_holmes_1954_ep01/sherlock_holmes_1954_ep01_512kb.mp4',
    category: 'Entertainment',
    channelId: 'tears-prime',
  },
  {
    identifier: 'game_of_life_shinn_librivox',
    title: 'LibriVox Audiobook: The Game of Life and How to Play It (1925)',
    creator: 'Florence Scovel Shinn · LibriVox Public Domain Audio',
    year: '1925',
    collection: 'librivoxaudio',
    mediaType: 'audio',
    duration: '2:18:00',
    licenseLabel: 'CC0 1.0 Public Domain Audio',
    description:
      '100% public-domain 1925 inspirational classic read by LibriVox volunteers. Safe for T.E.A.R.adio overnight broadcast and calm affirmation hours.',
    directStreamUrl: 'https://archive.org/download/game_of_life_shinn_librivox/gameoflife_01_shinn_64kb.mp3',
    category: 'Radio & Music',
    channelId: 'tear-radio',
  },
];

const COLLECTION_TABS: Array<{
  id: 'all' | PublicDomainCatalogEntry['collection'];
  label: string;
  archiveCollection: string;
  mediaType: 'movies' | 'audio';
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'all', label: 'All Verified', archiveCollection: 'feature_films OR classic_cartoons OR prelinger', mediaType: 'movies', icon: ShieldCheck },
  { id: 'feature_films', label: 'Classic Movies', archiveCollection: 'feature_films', mediaType: 'movies', icon: Film },
  { id: 'classic_cartoons', label: 'Kids Cartoons', archiveCollection: 'classic_cartoons', mediaType: 'movies', icon: Tv },
  { id: 'prelinger', label: 'Detroit & Docs', archiveCollection: 'prelinger', mediaType: 'movies', icon: Landmark },
  { id: 'classic_tv', label: 'Classic TV', archiveCollection: 'classic_tv', mediaType: 'movies', icon: BookOpen },
  { id: 'librivoxaudio', label: 'Radio Audiobooks', archiveCollection: 'librivoxaudio', mediaType: 'audio', icon: Music },
];

interface PublicDomainImporterProps {
  existingLibraryIds: Set<string>;
  onImportAsset: (asset: StudioMediaAsset) => void;
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

function containsBlockedCommercialBrand(text: string): boolean {
  const lower = text.toLowerCase();
  return BLOCKED_COPYRIGHT_TERMS.some((term) => lower.includes(term));
}

function formatArchiveRuntime(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    const cleaned = raw.trim();
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(cleaned)) return cleaned;
    const mins = parseFloat(cleaned);
    if (!Number.isNaN(mins) && mins > 0) {
      const h = Math.floor(mins / 60);
      const m = Math.round(mins % 60);
      return h > 0 ? `${h}:${String(m).padStart(2, '0')}:00` : `${String(m).padStart(2, '0')}:00`;
    }
  }
  return fallback;
}

export const PublicDomainImporter: React.FC<PublicDomainImporterProps> = ({
  existingLibraryIds,
  onImportAsset,
  onOpenScheduler,
  onNotify,
}) => {
  const [activeCollection, setActiveCollection] = useState<'all' | PublicDomainCatalogEntry['collection']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveResults, setLiveResults] = useState<PublicDomainCatalogEntry[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(() => new Set());
  const [blockedCount, setBlockedCount] = useState(0);

  const displayedItems = useMemo(() => {
    const source = liveResults !== null ? liveResults : CURATED_PUBLIC_DOMAIN_ITEMS;
    return source.filter((item) => {
      if (activeCollection !== 'all' && item.collection !== activeCollection) return false;
      if (liveResults === null && searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.creator.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeCollection, liveResults, searchQuery]);

  const handleLiveArchiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchError(null);
    setBlockedCount(0);

    if (q && containsBlockedCommercialBrand(q)) {
      setSearchError(
        `Blocked search term "${q}": commercial cable networks and studio brands are excluded to protect T.E.A.R.S. Channel from copyright strikes.`
      );
      return;
    }

    setIsSearching(true);
    try {
      const tab = COLLECTION_TABS.find((t) => t.id === activeCollection) || COLLECTION_TABS[0];
      const collectionClause =
        activeCollection === 'all'
          ? 'collection:(feature_films OR classic_cartoons OR prelinger OR classic_tv OR librivoxaudio)'
          : `collection:(${tab.archiveCollection})`;
      const licenseClause =
        '(licenseurl:*publicdomain* OR licenseurl:*zero* OR rights:"Public Domain" OR collection:prelinger OR collection:librivoxaudio)';
      const keywordClause = q ? ` AND (${q.replace(/["()]/g, ' ')})` : '';
      const fullQuery = `${collectionClause} AND ${licenseClause} AND NOT collection:inlibrary AND NOT collection:printdisabled${keywordClause}`;

      const params = new URLSearchParams({
        q: fullQuery,
        'fl[]': 'identifier',
        rows: '18',
        page: '1',
        output: 'json',
      });
      const url = `https://archive.org/advancedsearch.php?${params.toString()}&fl[]=title&fl[]=creator&fl[]=year&fl[]=description&fl[]=runtime&fl[]=licenseurl&fl[]=mediatype&fl[]=collection&sort[]=downloads+desc`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`Internet Archive returned HTTP ${res.status}`);
      const json = await res.json();
      const docs: Array<Record<string, unknown>> = json?.response?.docs || [];

      let filteredBlocked = 0;
      const mapped: PublicDomainCatalogEntry[] = [];

      for (const doc of docs) {
        const identifier = String(doc.identifier || '').trim();
        const title = String(doc.title || identifier).trim();
        const rawDesc = Array.isArray(doc.description)
          ? String(doc.description[0] || '')
          : String(doc.description || '');
        const cleanDesc = rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const creator = Array.isArray(doc.creator)
          ? String(doc.creator[0] || 'Internet Archive Public Domain')
          : String(doc.creator || 'Internet Archive Public Domain');

        if (!identifier || containsBlockedCommercialBrand(`${title} ${creator} ${identifier}`)) {
          filteredBlocked++;
          continue;
        }

        const collections = Array.isArray(doc.collection)
          ? doc.collection.map(String)
          : [String(doc.collection || '')];

        let col: PublicDomainCatalogEntry['collection'] = 'feature_films';
        if (collections.includes('classic_cartoons')) col = 'classic_cartoons';
        else if (collections.includes('prelinger')) col = 'prelinger';
        else if (collections.includes('classic_tv')) col = 'classic_tv';
        else if (collections.includes('librivoxaudio') || doc.mediatype === 'audio') col = 'librivoxaudio';

        const isAudio = col === 'librivoxaudio' || doc.mediatype === 'audio';
        const licenseUrl = String(doc.licenseurl || '');
        const licenseLabel = licenseUrl.includes('zero')
          ? 'CC0 1.0 Public Domain'
          : licenseUrl.includes('publicdomain')
          ? 'Public Domain Mark 1.0'
          : col === 'librivoxaudio'
          ? 'CC0 1.0 LibriVox Public Domain'
          : 'Public Domain Archive Collection';

        mapped.push({
          identifier,
          title,
          creator,
          year: String(doc.year || 'Classic'),
          collection: col,
          mediaType: isAudio ? 'audio' : 'movies',
          duration: formatArchiveRuntime(doc.runtime, isAudio ? '45:00' : '30:00'),
          licenseLabel,
          description:
            cleanDesc.slice(0, 220) ||
            'Verified public domain archive title retrieved via Internet Archive API.',
          category: isAudio ? 'Radio & Music' : col === 'prelinger' ? 'Real Estate' : 'Entertainment',
          channelId: isAudio ? 'tear-radio' : col === 'prelinger' ? 'real-estate-tv' : 'tears-prime',
        });
      }

      setBlockedCount(filteredBlocked);
      setLiveResults(mapped);
      if (mapped.length === 0) {
        setSearchError('No verified public-domain titles matched that query. Try broader keywords or reset to curated classics.');
      }
    } catch {
      setSearchError(
        'Could not reach archive.org directly from this browser session. Showing verified offline Public Domain classics below.'
      );
      setLiveResults(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleImportEntry = async (entry: PublicDomainCatalogEntry) => {
    setResolvingId(entry.identifier);
    let resolvedUrl = entry.directStreamUrl || `https://archive.org/details/${entry.identifier}`;
    let resolvedDuration = entry.duration;

    // Attempt live metadata lookup to grab the exact playable .mp4 or .mp3 stream URL
    try {
      const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(entry.identifier)}`);
      if (metaRes.ok) {
        const metaJson = await metaRes.json();
        const files: Array<{ name?: string; format?: string; length?: string }> = metaJson?.files || [];
        const preferred =
          entry.mediaType === 'audio'
            ? files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp3'))
            : files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp4') && !f.name.includes('_archive')) ||
              files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp4'));

        if (preferred?.name) {
          resolvedUrl = `https://archive.org/download/${entry.identifier}/${encodeURIComponent(preferred.name)}`;
          if (preferred.length) {
            const secs = Math.round(Number(preferred.length));
            if (!Number.isNaN(secs) && secs > 0) {
              const h = Math.floor(secs / 3600);
              const m = Math.floor((secs % 3600) / 60);
              const s = secs % 60;
              resolvedDuration =
                h > 0
                  ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
                  : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            }
          }
        }
      }
    } catch {
      // Keep curated direct URL if metadata fetch is blocked
    }

    const assetId = `pd-archive-${entry.identifier}`;
    const newAsset: StudioMediaAsset = {
      id: assetId,
      title: entry.title,
      source: 'Internet Archive (Public Domain)',
      sourceUrl: resolvedUrl,
      category: entry.category,
      channelId: entry.channelId,
      duration: resolvedDuration,
      resolution: entry.mediaType === 'audio' ? 'Lossless Audio / MP3' : 'MP4 Stream',
      fileSize: 'Archive CDN',
      uploadDate: new Date().toISOString().split('T')[0],
      views: 0,
      status: 'Published',
      rightsStatus: 'public-domain',
      licenseLabel: entry.licenseLabel,
    };

    onImportAsset(newAsset);
    setImportedIds((prev) => new Set(prev).add(assetId));
    setResolvingId(null);
    onNotify(`Imported "${entry.title}" (${entry.licenseLabel}) into Studio Library & Playlist Scheduler.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400">
            Zero-Fee Rights-Cleared Media Sourcing · Internet Archive Public Domain Filter
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Verified Public Domain Media Importer
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Search verified Public Domain and CC0 movies, classic cartoons, Detroit historical documentaries, and
            LibriVox audiobooks. Copyrighted cable rips and borrow-only books are automatically excluded.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4" />
            <span>Open 24h Playlist Scheduler</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs + Live Search Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
          {COLLECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeCollection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveCollection(tab.id);
                  setLiveResults(null);
                  setSearchError(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleLiveArchiveSearch} className="flex items-center gap-2 w-full xl:w-auto">
          <div className="relative flex-1 xl:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Detroit, jazz, noir, cartoons..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-4 py-2 rounded-lg bg-[#1b5fa8] hover:bg-[#2270c5] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSearching ? 'animate-spin' : ''}`} />
            <span>{isSearching ? 'Searching' : 'Search Archive.org'}</span>
          </button>
          {liveResults !== null && (
            <button
              type="button"
              onClick={() => {
                setLiveResults(null);
                setSearchQuery('');
                setSearchError(null);
              }}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              Reset
            </button>
          )}
        </form>
      </div>

      {/* Compliance Guard Notice */}
      {searchError && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{searchError}</span>
        </div>
      )}

      {/* Results Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span>{displayedItems.length} verified titles ready</span>
          <span aria-hidden="true">·</span>
          <span>{liveResults !== null ? 'Live Archive.org query' : 'Curated Public Domain starter library'}</span>
          {blockedCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400">{blockedCount} commercial brand uploads filtered out</span>
            </>
          )}
        </div>
        <div className="text-emerald-400 font-medium">
          Roku Direct Publisher · Apple TV · Google Play · VAST Ad Eligible
        </div>
      </div>

      {/* Loading Skeleton */}
      {isSearching ? (
        <div className="border border-slate-800 rounded-xl divide-y divide-slate-800/80 bg-slate-950/60">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-2/5 bg-slate-800 rounded" />
                <div className="h-3 w-3/4 bg-slate-900 rounded" />
              </div>
              <div className="h-8 w-28 bg-slate-800 rounded-lg" />
            </div>
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-800 bg-slate-950/50 text-center space-y-3">
          <p className="text-sm font-semibold text-white">No verified titles in this filter</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Try a different collection tab or search Archive.org for public domain films, cartoons, or Prelinger archives.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCollection('all');
              setLiveResults(null);
              setSearchQuery('');
            }}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            Show Verified Starter Pack
          </button>
        </div>
      ) : (
        <div className="border border-slate-800 rounded-xl divide-y divide-slate-800/80 bg-slate-950/70 overflow-hidden">
          {displayedItems.map((item) => {
            const assetId = `pd-archive-${item.identifier}`;
            const isAlreadyInLibrary = existingLibraryIds.has(assetId) || importedIds.has(assetId);
            const isResolving = resolvingId === item.identifier;

            return (
              <div
                key={item.identifier}
                className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-900/50 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <h3 className="text-sm font-semibold text-white truncate max-w-full">
                      {item.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span className="text-emerald-400 font-medium">{item.licenseLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-300">{item.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-xs">{item.creator}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                  </div>

                  <p className="text-xs text-slate-400 line-clamp-2 max-w-3xl leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`https://archive.org/details/${encodeURIComponent(item.identifier)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg border border-slate-800 hover:border-slate-700 text-xs text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Verify Page</span>
                  </a>

                  <button
                    type="button"
                    disabled={isResolving || isAlreadyInLibrary}
                    onClick={() => handleImportEntry(item)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isAlreadyInLibrary
                        ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 cursor-default'
                        : 'bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-60'
                    }`}
                  >
                    {isAlreadyInLibrary ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>In Studio Library</span>
                      </>
                    ) : isResolving ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Resolving Stream</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add to Library</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
