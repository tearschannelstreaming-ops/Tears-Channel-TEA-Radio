import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  FileSpreadsheet,
  ShieldCheck,
  AlertTriangle,
  Search,
  Edit3,
  Check,
  X,
  Download,
  Clock,
  Youtube,
  ExternalLink,
  RotateCcw,
  Plus,
  BookOpen,
  ListVideo,
  CheckCircle2,
  Tv,
} from 'lucide-react';
import {
  CatalogVideoItem,
  RightsStatus,
  RIGHTS_STATUS_META,
  CATALOG_CSV_PUBLIC_PATH,
  CATALOG_STORAGE_KEY,
  buildCatalogFromCsv,
  exportCatalogToCsv,
  buildCompliantRokuFeed,
  recomputeSchedule,
} from '../utils/csvVideoCatalog';
import { StudioMediaAsset } from './TearsStudioCMS';

interface CatalogCsvManagerProps {
  onNotify: (msg: string) => void;
  onSyncToLibrary: (assets: StudioMediaAsset[]) => void;
}

const GENRE_OPTIONS = [
  'All Genres',
  'Health & Wellness',
  'Relationships & Empowerment',
  'Wealth & Business',
  'Music & Culture',
  'Wildlife & Documentary',
  'Real Estate & Land',
  'Talk & Culture',
];

export const CatalogCsvManager: React.FC<CatalogCsvManagerProps> = ({
  onNotify,
  onSyncToLibrary,
}) => {
  const [items, setItems] = useState<CatalogVideoItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [genreFilter, setGenreFilter] = useState<string>('All Genres');
  const [rightsFilter, setRightsFilter] = useState<'all' | RightsStatus>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<CatalogVideoItem>>({});
  const [expandedChaptersId, setExpandedChaptersId] = useState<string | null>(null);
  const [showComplianceGuide, setShowComplianceGuide] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadBundledCsv = async (forceReset = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      if (!forceReset) {
        const cached = localStorage.getItem(CATALOG_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as CatalogVideoItem[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setItems(recomputeSchedule(parsed));
            setIsLoading(false);
            return;
          }
        }
      }
      const res = await fetch(CATALOG_CSV_PUBLIC_PATH);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const parsed = buildCatalogFromCsv(text);
      setItems(parsed);
      localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(parsed));
      if (forceReset) {
        onNotify(`Reloaded all ${parsed.length} shows from your attached CSV with rights-compliant titles.`);
      }
    } catch {
      setLoadError('Unable to load the default video catalog CSV. Use "Upload CSV" to import a file.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBundledCsv(false);
  }, []);

  const persistItems = (next: CatalogVideoItem[]) => {
    const scheduled = recomputeSchedule(next);
    setItems(scheduled);
    try {
      localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(scheduled));
    } catch {
      // Ignore quota errors
    }
  };

  const handleUploadCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = buildCatalogFromCsv(text);
      if (parsed.length === 0) {
        onNotify('No valid video rows were found in that CSV file.');
        return;
      }
      persistItems(parsed);
      onNotify(`Imported ${parsed.length} videos from ${file.name} with auto-tagged genres & rights.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const startEdit = (item: CatalogVideoItem) => {
    setEditingId(item.id);
    setDraft({
      title: item.title,
      creatorAttribution: item.creatorAttribution,
      genre: item.genre,
      rightsStatus: item.rightsStatus,
      contentType: item.contentType,
      videoUrl: item.videoUrl,
      rating: item.rating,
      releaseYear: item.releaseYear,
    });
  };

  const saveEdit = (id: string) => {
    const nextRights = (draft.rightsStatus as RightsStatus) || 'public-youtube';
    const next = items.map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        title: (draft.title || item.title).trim(),
        creatorAttribution: (draft.creatorAttribution || item.creatorAttribution).trim(),
        genre: (draft.genre || item.genre).trim(),
        rightsStatus: nextRights,
        contentType:
          nextRights === 'public-youtube'
            ? 'Public YouTube Upload'
            : (draft.contentType || RIGHTS_STATUS_META[nextRights].shortLabel).trim(),
        videoUrl: (draft.videoUrl ?? item.videoUrl).trim(),
        rating: (draft.rating || item.rating).trim(),
        releaseYear: (draft.releaseYear || item.releaseYear).trim(),
      };
    });
    persistItems(next);
    setEditingId(null);
    setDraft({});
    onNotify('Updated video title, rights classification, and metadata.');
  };

  const handleAddOriginalVideo = () => {
    const newItem: CatalogVideoItem = {
      id: `original-${Date.now()}`,
      originalTitle: 'New T.E.A.R.S. Channel Original Broadcast',
      title: 'T.E.A.R.S. Channel Original — Detroit Commercial Spotlight',
      creatorAttribution: 'T.E.A.R.S. Channel · Jeanell Land',
      description: '100% original broadcast owned by T.E.A.R.S. Channel / All Your Needs Reality LLC. Cleared for 24/7 HLS, Roku, Apple TV, Fire TV, Google Play, and VAST monetization.',
      genre: 'Real Estate & Land',
      duration: '00:30:00',
      durationSeconds: 1800,
      rating: 'TV-G',
      releaseYear: '2026',
      contentType: 'Original Broadcast',
      rightsStatus: 'original',
      videoUrl: '',
      chapters: [],
      scheduleStart: '',
      scheduleEnd: '',
    };
    persistItems([newItem, ...items]);
    startEdit(newItem);
    onNotify('Added a new 100% T.E.A.R.S. Original slot ready for your direct video link.');
  };

  const handleExportCleanCsv = () => {
    const csv = exportCatalogToCsv(items);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tears-channel-rights-cleared-catalog.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Exported clean CSV with corrected titles, creator credits, genres, and rights.');
  };

  const handleExportCompliantRokuFeed = () => {
    const feed = buildCompliantRokuFeed(items);
    const blob = new Blob([JSON.stringify(feed, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tears-roku-compliant-feed.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(
      `Exported compliant Roku feed (${feed.complianceSummary.rightsClearedForDirectOtt} cleared direct-stream videos; ${feed.complianceSummary.excludedPublicYoutubeEmbeds} public YouTube uploads safely excluded).`
    );
  };

  const handleSyncAllToStudioLibrary = () => {
    const mapped: StudioMediaAsset[] = items.map((item) => ({
      id: `sync-${item.id}`,
      title: item.title,
      source: item.rightsStatus === 'public-youtube' ? 'YouTube Ingest' : 'Direct Upload',
      sourceUrl: item.videoUrl || undefined,
      category:
        item.genre === 'Real Estate & Land'
          ? 'Real Estate'
          : item.genre === 'Music & Culture'
          ? 'Radio & Music'
          : 'Entertainment',
      channelId: item.genre === 'Real Estate & Land' ? 'real-estate-tv' : 'tears-prime',
      duration: item.duration,
      resolution: item.rightsStatus === 'public-youtube' ? 'Public YouTube' : '1080p HD',
      fileSize: item.rightsStatus === 'public-youtube' ? 'YouTube Hosted' : 'Direct HLS/MP4',
      uploadDate: new Date().toISOString().split('T')[0],
      views: 0,
      status: 'Published',
    }));
    onSyncToLibrary(mapped);
    onNotify(`Synced ${mapped.length} catalog items into your Studio Video Library.`);
  };

  const stats = useMemo(() => {
    const totalSec = items.reduce((acc, i) => acc + i.durationSeconds, 0);
    const publicYt = items.filter((i) => i.rightsStatus === 'public-youtube').length;
    const ottCleared = items.filter((i) => RIGHTS_STATUS_META[i.rightsStatus].rokuEligible).length;
    return {
      totalHours: (totalSec / 3600).toFixed(2),
      publicYt,
      ottCleared,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return items.filter((item) => {
      const matchesGenre = genreFilter === 'All Genres' || item.genre === genreFilter;
      const matchesRights = rightsFilter === 'all' || item.rightsStatus === rightsFilter;
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.creatorAttribution.toLowerCase().includes(q) ||
        item.genre.toLowerCase().includes(q);
      return matchesGenre && matchesRights && matchesQuery;
    });
  }, [items, searchQuery, genreFilter, rightsFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>CSV VIDEO CATALOG · RIGHTS ATTRIBUTION &amp; 24-HOUR EPG BUILDER</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Imported Video Catalog &amp; Copyright-Safe Distribution
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            All 20 shows from your CSV are loaded with properly attributed titles, auto-tagged genres, chapter timestamps, and public YouTube rights labels so your developer accounts stay 100% compliant.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleUploadCsvFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            <span>Upload CSV</span>
          </button>
          <button
            type="button"
            onClick={handleAddOriginalVideo}
            className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Original Show</span>
          </button>
          <button
            type="button"
            onClick={handleSyncAllToStudioLibrary}
            className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-semibold text-xs inline-flex items-center gap-1.5"
          >
            <ListVideo className="w-3.5 h-3.5" />
            <span>Sync to Library</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <span className="text-[11px] font-mono text-slate-400 block">Total Catalog Shows</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-white mt-1 block">
            {items.length}
          </span>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <span className="text-[11px] font-mono text-slate-400 block">24/7 Lineup Runtime</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1 block">
            {stats.totalHours} hrs
          </span>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <span className="text-[11px] font-mono text-slate-400 block">Public YouTube Uploads</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-red-400 mt-1 block">
            {stats.publicYt}
          </span>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
          <span className="text-[11px] font-mono text-slate-400 block">Roku / VAST Ad Cleared</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1 block">
            {stats.ottCleared}
          </span>
        </div>
      </div>

      {/* Zero-Fee & Legal Upload Compliance Blueprint */}
      <div className="rounded-2xl bg-slate-900 border border-emerald-500/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowComplianceGuide((prev) => !prev)}
          className="w-full px-5 py-3.5 bg-emerald-950/30 flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="text-sm font-bold text-white block">
                How to Upload &amp; Broadcast for $0 Fees Without Violating Laws or Store Rules
              </span>
              <span className="text-xs text-slate-400">
                5 legal rules to protect your YouTube, Roku, Apple, Google Play, and Amazon accounts
              </span>
            </div>
          </div>
          <span className="text-xs font-mono text-emerald-300 shrink-0">
            {showComplianceGuide ? 'Hide Guide' : 'Show Guide'}
          </span>
        </button>

        {showComplianceGuide && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs border-t border-slate-800">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>1. Never Re-Upload Someone Else&apos;s YouTube Video</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Keep third-party podcasts (like the 20 shows below) as <strong>official YouTube embeds or playlists</strong>—never download and re-upload them as your own files or run your own VAST ads on them.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-amber-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>2. Upload 100% Original Content for $0</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Upload your own Detroit real estate tours, Jeanell Land talks, local business spotlights, and S.T.E.A.R.Safe demos for <strong>free</strong> on YouTube (Public), Rumble, or Internet Archive.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-cyan-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>3. Use Free Public Domain &amp; CC-BY Libraries</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Fill 24/7 airtime legally for $0 with classic films &amp; docs from <strong>Archive.org (Public Domain)</strong>, <strong>Wikimedia Commons</strong>, and YouTube videos filtered by <strong>Creative Commons (CC-BY)</strong> with credit.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-purple-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>4. Get a 1-Page Creator Release for Indie Shows</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Invite Detroit podcasters, musicians, and filmmakers onto T.E.A.R.S. Channel using a simple <strong>non-exclusive distribution permission email</strong> so you can legally air and monetize their shows.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-rose-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>5. Use Royalty-Free Music Only</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Avoid commercial R&amp;B mixes on your own uploads (automatic Content ID block). Use <strong>YouTube Audio Library</strong>, <strong>Pixabay Music</strong>, or signed independent Detroit artists instead.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Auto-Protected Roku / OTT Export</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                When you export <strong>Compliant Roku feed.json</strong> below, our exporter automatically skips <em>Public YouTube</em> items and only includes your verified Original, Licensed, or Public Domain videos.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Filter & Export Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, creators, or genres..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <select
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            aria-label="Filter by genre"
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
          >
            {GENRE_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={rightsFilter}
            onChange={(e) => setRightsFilter(e.target.value as 'all' | RightsStatus)}
            aria-label="Filter by rights status"
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
          >
            <option value="all">All Rights Statuses</option>
            <option value="public-youtube">Public YouTube Uploads</option>
            <option value="original">T.E.A.R.S. Original</option>
            <option value="licensed">Written Creator License</option>
            <option value="public-domain">Public Domain / CC-BY</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCleanCsv}
            className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Export Clean CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportCompliantRokuFeed}
            className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Compliant Roku JSON</span>
          </button>
          <button
            type="button"
            onClick={() => loadBundledCsv(true)}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white"
            title="Reset to original 20-video CSV"
            aria-label="Reset to original CSV"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Loading / Error / Table */}
      {isLoading ? (
        <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs font-mono text-slate-400">
          Parsing attached video catalog CSV and computing 24-hour EPG slots...
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl bg-red-950/30 border border-red-500/40 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item, idx) => {
            const isEditing = editingId === item.id;
            const meta = RIGHTS_STATUS_META[item.rightsStatus];
            const chaptersOpen = expandedChaptersId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">
                          Rights-Attributed Title
                        </label>
                        <input
                          type="text"
                          value={draft.title ?? ''}
                          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">
                          Original Creator / Rights Holder
                        </label>
                        <input
                          type="text"
                          value={draft.creatorAttribution ?? ''}
                          onChange={(e) =>
                            setDraft({ ...draft, creatorAttribution: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">
                          Rights Classification
                        </label>
                        <select
                          value={draft.rightsStatus ?? item.rightsStatus}
                          onChange={(e) =>
                            setDraft({ ...draft, rightsStatus: e.target.value as RightsStatus })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="public-youtube">Public YouTube Upload (Creator Rights)</option>
                          <option value="original">T.E.A.R.S. Original (100% Owned)</option>
                          <option value="licensed">Written Creator License</option>
                          <option value="public-domain">Public Domain / CC-BY (Royalty-Free)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">
                          Genre
                        </label>
                        <select
                          value={draft.genre ?? item.genre}
                          onChange={(e) => setDraft({ ...draft, genre: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        >
                          {GENRE_OPTIONS.filter((g) => g !== 'All Genres').map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">
                          Public YouTube / Direct HLS (.m3u8) URL
                        </label>
                        <input
                          type="url"
                          value={draft.videoUrl ?? ''}
                          onChange={(e) => setDraft({ ...draft, videoUrl: e.target.value })}
                          placeholder="https://youtube.com/watch?v=... or https://.../video.m3u8"
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-cyan-300 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(item.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="text-slate-500">#{String(idx + 1).padStart(2, '0')}</span>
                          <span className="text-amber-400">{item.scheduleStart} – {item.scheduleEnd}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-cyan-300">{item.genre}</span>
                          <span className="text-slate-600">·</span>
                          <span
                            className={`font-semibold ${
                              item.rightsStatus === 'public-youtube'
                                ? 'text-red-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {meta.shortLabel}
                          </span>
                        </div>

                        <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                          {item.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                          <span>
                            Rights Holder: <strong className="text-slate-200">{item.creatorAttribution}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-slate-500" />
                            {item.duration}
                          </span>
                          {item.chapters.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedChaptersId(chaptersOpen ? null : item.id)
                              }
                              className="text-amber-300 hover:underline font-mono inline-flex items-center gap-1"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>
                                {chaptersOpen
                                  ? 'Hide Chapters'
                                  : `${item.chapters.length} Chapters`}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {item.videoUrl && (
                          <a
                            href={item.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-red-300 inline-flex items-center gap-1"
                          >
                            <Youtube className="w-3.5 h-3.5" />
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                          <span>Edit Rights / Title</span>
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 border-t border-slate-800/80 pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span>{meta.note}</span>
                      <span className="font-mono shrink-0 text-slate-500">
                        {meta.rokuEligible ? 'OTT + VAST Ads Cleared' : 'YouTube Embed Only'}
                      </span>
                    </div>

                    {chaptersOpen && item.chapters.length > 0 && (
                      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono">
                        {item.chapters.map((ch, cIdx) => (
                          <div key={cIdx} className="flex items-start gap-2 text-slate-300">
                            <span className="text-amber-400 shrink-0 tabular-nums">{ch.time}</span>
                            <span className="truncate">{ch.label}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
