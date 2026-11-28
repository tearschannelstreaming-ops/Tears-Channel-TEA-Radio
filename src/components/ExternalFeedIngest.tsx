import React, { useState, useEffect, useMemo } from 'react';
import {
  Radio,
  Link2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  RefreshCw,
  Play,
  Trash2,
  Copy,
  CalendarClock,
  Tv,
  Plus,
  Square,
} from 'lucide-react';
import { ChannelId } from '../types';
import { StudioMediaAsset } from './TearsStudioCMS';
import { M3u8PreviewPlayer } from './M3u8PreviewPlayer';
import { saveStreamUrl, useBroadcastStreamUrl } from '../utils/streamConfig';

export type ExternalFeedRights = 'original' | 'public-domain' | 'licensed';

export interface StoredExternalFeed {
  id: string;
  title: string;
  url: string;
  host: string;
  channelId: ChannelId;
  category: StudioMediaAsset['category'];
  duration: string;
  rightsStatus: ExternalFeedRights;
  rightsLabel: string;
  probeStatus: 'verified-manifest' | 'cors-opaque' | 'unreachable';
  probeSummary: string;
  variantCount?: number;
  segmentCount?: number;
  validatedAt: string;
  playbackVerified?: boolean;
  decodedResolution?: string;
}

interface ValidationCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface ValidationReport {
  url: string;
  host: string;
  isBlocked: boolean;
  blockReason?: string;
  probeStatus: StoredExternalFeed['probeStatus'];
  probeSummary: string;
  variantCount?: number;
  segmentCount?: number;
  checks: ValidationCheck[];
}

const EXTERNAL_FEEDS_STORAGE_KEY = 'tears_external_m3u8_feeds_v1';

const BLOCKED_VENDOR_DOMAINS = [
  'tvstartup.com',
  'tvstartupengine.com',
  'jmp2.uk',
  'dulo.cx',
];

const BLOCKED_COMMERCIAL_SIGNATURES = [
  'disney',
  'comedy_central',
  'comedycentral',
  'rakutentv',
  'babyshark',
  'pinkfong',
  'starz',
  'pluto',
  'hbo',
  'espn',
  'lifetime',
  'paramount',
  'showtime',
  'bluey',
  'nickelodeon',
];

const SAFE_TEST_PRESETS: Array<{
  title: string;
  url: string;
  category: StudioMediaAsset['category'];
  channelId: ChannelId;
  duration: string;
  rightsStatus: ExternalFeedRights;
  note: string;
}> = [
  {
    title: 'Big Buck Bunny — Open CC-BY 3.0 HLS Reference Stream',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    category: 'Entertainment',
    channelId: 'tears-prime',
    duration: '00:10:34',
    rightsStatus: 'public-domain',
    note: 'Open Creative Commons (Blender Foundation) · CORS enabled',
  },
  {
    title: 'Apple HLS Adaptive Bitrate Technical Test Feed',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    category: 'Safety Dispatch',
    channelId: 'business-spotlight',
    duration: '00:30:00',
    rightsStatus: 'public-domain',
    note: 'Public developer HLS test stream · Multi-bitrate fMP4',
  },
];

const CHANNEL_LABELS: Record<ChannelId, string> = {
  'tears-prime': 'CH 101 · T.E.A.R.S. Primetime',
  'real-estate-tv': 'CH 102 · Real Estate TV',
  'tear-radio': 'CH 103 · T.E.A.R.adio',
  'business-spotlight': 'CH 104 · Business & S.T.E.A.R.Safe',
};

const RIGHTS_OPTIONS: Array<{ value: ExternalFeedRights; label: string; desc: string }> = [
  {
    value: 'original',
    label: 'T.E.A.R.S. Owned Live Stream',
    desc: 'Your own Cloudflare Stream, Mux, Livepeer, Vimeo, or OBS/SRT studio feed',
  },
  {
    value: 'public-domain',
    label: 'Public Domain / Government / CC-BY',
    desc: 'Verified federal public domain (e.g., NASA TV) or open CC-BY stream',
  },
  {
    value: 'licensed',
    label: 'Written Broadcaster License',
    desc: 'Signed written permission from the feed owner on file',
  },
];

function isRawIpHostname(hostname: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
}

async function runM3u8Validation(rawUrl: string): Promise<ValidationReport> {
  const trimmed = rawUrl.trim();
  const checks: ValidationCheck[] = [];

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: trimmed,
      host: 'Invalid URL',
      isBlocked: true,
      blockReason: 'Enter a complete URL starting with https:// and pointing to an .m3u8 manifest.',
      probeStatus: 'unreachable',
      probeSummary: 'Invalid URL syntax',
      checks: [
        {
          id: 'syntax',
          label: 'URL Syntax',
          status: 'fail',
          detail: 'Could not parse URL. Example: https://stream.yourdomain.com/live/master.m3u8',
        },
      ],
    };
  }

  const host = parsed.hostname.toLowerCase();
  const fullLower = trimmed.toLowerCase();

  // 1. Protocol check
  const isHttps = parsed.protocol === 'https:';
  checks.push({
    id: 'protocol',
    label: 'HTTPS Transport',
    status: isHttps ? 'pass' : 'fail',
    detail: isHttps
      ? 'Encrypted HTTPS stream (compatible with iOS, Android, Roku, and web browsers).'
      : 'Insecure HTTP feed detected. Modern HTTPS websites, iOS, and Android block mixed-content http:// streams.',
  });

  // 2. M3U8 manifest path check
  const hasM3u8 = /\.m3u8(\?|$|#)/i.test(parsed.pathname + parsed.search) || fullLower.includes('m3u8');
  checks.push({
    id: 'format',
    label: 'HLS (.m3u8) Manifest Format',
    status: hasM3u8 ? 'pass' : 'fail',
    detail: hasM3u8
      ? 'Valid HLS playlist path (.m3u8) detected.'
      : 'URL does not reference an .m3u8 HLS playlist. Web pages and piracy portals cannot be ingested as live streams.',
  });

  // 3. Raw IP & IPTV screening
  const rawIp = isRawIpHostname(host);
  const blockedDomain = BLOCKED_VENDOR_DOMAINS.find((d) => host === d || host.endsWith(`.${d}`));
  const blockedBrand = BLOCKED_COMMERCIAL_SIGNATURES.find((sig) => fullLower.includes(sig));

  if (rawIp) {
    checks.push({
      id: 'host-trust',
      label: 'Domain & Host Verification',
      status: 'fail',
      detail: `Raw IP server (${host}) blocked. Unlicensed IPTV relay IPs are unstable and cause permanent Roku/Apple/Google developer bans.`,
    });
  } else if (blockedDomain) {
    checks.push({
      id: 'host-trust',
      label: 'Vendor Independence Check',
      status: 'fail',
      detail: `Blocked domain (${blockedDomain}): cancelled third-party vendor or unofficial FAST proxy URLs are excluded from your sovereign lineup.`,
    });
  } else {
    checks.push({
      id: 'host-trust',
      label: 'Domain & Host Verification',
      status: 'pass',
      detail: `Verified domain host: ${host}`,
    });
  }

  if (blockedBrand) {
    checks.push({
      id: 'rights-screen',
      label: 'Commercial Network Copyright Screen',
      status: 'fail',
      detail: `Detected commercial network signature ("${blockedBrand}"). Unlicensed cable or FAST channels cannot be ingested into T.E.A.R.S. Channel.`,
    });
  } else {
    checks.push({
      id: 'rights-screen',
      label: 'Commercial Network Copyright Screen',
      status: 'pass',
      detail: 'No restricted third-party cable or scraped FAST signatures detected.',
    });
  }

  const hardBlocked = !isHttps || !hasM3u8 || rawIp || Boolean(blockedDomain) || Boolean(blockedBrand);
  let blockReason: string | undefined;
  if (rawIp) blockReason = 'Raw-IP IPTV relay streams are blocked for app-store and legal safety.';
  else if (blockedDomain) blockReason = `Domain "${blockedDomain}" is blocked (cancelled vendor or unofficial proxy).`;
  else if (blockedBrand) blockReason = `Commercial network feed ("${blockedBrand}") is blocked to prevent copyright strikes.`;
  else if (!isHttps) blockReason = 'Only encrypted https:// .m3u8 streams can be scheduled safely.';
  else if (!hasM3u8) blockReason = 'Stream URL must point to a valid .m3u8 HLS playlist.';

  // 4. Live manifest probe (only if not hard-blocked on syntax/protocol/copyright)
  let probeStatus: StoredExternalFeed['probeStatus'] = 'cors-opaque';
  let probeSummary = 'Not probed due to compliance block';
  let variantCount: number | undefined;
  let segmentCount: number | undefined;

  if (!hardBlocked) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(trimmed, {
        method: 'GET',
        mode: 'cors',
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      if (!response.ok) {
        probeStatus = 'unreachable';
        probeSummary = `Manifest server returned HTTP ${response.status}`;
        checks.push({
          id: 'manifest-probe',
          label: 'Live Manifest Probe (#EXTM3U)',
          status: 'warn',
          detail: `Endpoint responded with HTTP ${response.status}. Confirm the encoder is live before airing.`,
        });
      } else {
        const text = await response.text();
        if (text.trimStart().startsWith('#EXTM3U')) {
          const variants = (text.match(/#EXT-X-STREAM-INF/g) || []).length;
          const segments = (text.match(/#EXTINF:/g) || []).length;
          variantCount = variants;
          segmentCount = segments;
          probeStatus = 'verified-manifest';
          probeSummary =
            variants > 0
              ? `Verified #EXTM3U Master Playlist · ${variants} bitrate variant${variants === 1 ? '' : 's'}`
              : `Verified #EXTM3U Media Playlist · ${segments} active segment${segments === 1 ? '' : 's'}`;
          checks.push({
            id: 'manifest-probe',
            label: 'Live Manifest Probe (#EXTM3U)',
            status: 'pass',
            detail: `${probeSummary} (CORS Open — ready for Web, Roku, iOS & Android).`,
          });
        } else {
          probeStatus = 'unreachable';
          probeSummary = 'URL responded, but body is not an #EXTM3U playlist';
          checks.push({
            id: 'manifest-probe',
            label: 'Live Manifest Probe (#EXTM3U)',
            status: 'warn',
            detail: 'Response did not begin with #EXTM3U. Double-check that this URL is a direct HLS manifest.',
          });
        }
      }
    } catch {
      window.clearTimeout(timeoutId);
      probeStatus = 'cors-opaque';
      probeSummary = 'Browser CORS header not exposed (may still play on Roku/Apple TV/native apps)';
      checks.push({
        id: 'manifest-probe',
        label: 'Live Manifest Probe (#EXTM3U)',
        status: 'warn',
        detail:
          'Browser could not read manifest text directly (CORS restricted or offline). Use Preview Monitor below or enable Access-Control-Allow-Origin: * on your CDN for web playback.',
      });
    }
  }

  return {
    url: trimmed,
    host,
    isBlocked: hardBlocked,
    blockReason,
    probeStatus,
    probeSummary,
    variantCount,
    segmentCount,
    checks,
  };
}

interface ExternalFeedIngestProps {
  onIngestToLibrary: (asset: StudioMediaAsset) => void;
  onRemoveFromLibrary: (assetId: string) => void;
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

export const ExternalFeedIngest: React.FC<ExternalFeedIngestProps> = ({
  onIngestToLibrary,
  onRemoveFromLibrary,
  onOpenScheduler,
  onNotify,
}) => {
  const { streamUrl: activePrimaryUrl, updateStreamUrl } = useBroadcastStreamUrl();

  const [storedFeeds, setStoredFeeds] = useState<StoredExternalFeed[]>(() => {
    try {
      const saved = localStorage.getItem(EXTERNAL_FEEDS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StoredExternalFeed[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  // Form state
  const [feedUrl, setFeedUrl] = useState('');
  const [feedTitle, setFeedTitle] = useState('');
  const [channelId, setChannelId] = useState<ChannelId>('tears-prime');
  const [category, setCategory] = useState<StudioMediaAsset['category']>('Entertainment');
  const [duration, setDuration] = useState('01:00:00');
  const [rightsStatus, setRightsStatus] = useState<ExternalFeedRights>('original');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  // Validation & Preview state
  const [isValidating, setIsValidating] = useState(false);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [previewFeed, setPreviewFeed] = useState<{ id?: string; title: string; url: string } | null>(null);
  const [verifiedPreviewUrls, setVerifiedPreviewUrls] = useState<Record<string, string>>({});
  const [recheckingId, setRecheckingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(EXTERNAL_FEEDS_STORAGE_KEY, JSON.stringify(storedFeeds));
    } catch {
      // ignore quota issues
    }
  }, [storedFeeds]);

  const handleValidate = async (targetUrl?: string, titleOverride?: string) => {
    const candidate = (targetUrl ?? feedUrl).trim();
    if (!candidate) {
      onNotify('Paste an https:// .m3u8 URL first to run validation.');
      return null;
    }
    setIsValidating(true);
    const report = await runM3u8Validation(candidate);
    setValidationReport(report);
    setIsValidating(false);

    // Automatically launch the real-time preview player for non-blocked feeds
    if (!report.isBlocked) {
      setPreviewFeed({
        title: (titleOverride ?? feedTitle).trim() || `Live Preview (${report.host})`,
        url: report.url,
      });
    }
    return report;
  };

  const handleStoreFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = feedUrl.trim();
    if (!cleanedUrl) return;

    const report =
      validationReport && validationReport.url === cleanedUrl
        ? validationReport
        : await handleValidate(cleanedUrl);

    if (!report || report.isBlocked) {
      onNotify(report?.blockReason || 'Stream failed validation and cannot be stored.');
      return;
    }

    if (!rightsConfirmed) {
      onNotify('Confirm broadcast authorization before storing an external feed.');
      return;
    }

    const existing = storedFeeds.find((f) => f.url.toLowerCase() === cleanedUrl.toLowerCase());
    const id = existing ? existing.id : `ext-m3u8-${Date.now()}`;
    const finalTitle =
      feedTitle.trim() || `External Live HLS Feed (${report.host})`;
    const rightsOption = RIGHTS_OPTIONS.find((r) => r.value === rightsStatus) || RIGHTS_OPTIONS[0];

    const decodedRes = verifiedPreviewUrls[cleanedUrl];

    const record: StoredExternalFeed = {
      id,
      title: finalTitle,
      url: cleanedUrl,
      host: report.host,
      channelId,
      category,
      duration,
      rightsStatus,
      rightsLabel: rightsOption.label,
      probeStatus: report.probeStatus,
      probeSummary: report.probeSummary,
      variantCount: report.variantCount,
      segmentCount: report.segmentCount,
      validatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      playbackVerified: Boolean(decodedRes),
      decodedResolution: decodedRes,
    };

    setStoredFeeds((prev) => [record, ...prev.filter((f) => f.id !== id)]);

    const libraryAsset: StudioMediaAsset = {
      id,
      title: finalTitle,
      source: 'External M3U8 Feed',
      sourceUrl: cleanedUrl,
      category,
      channelId,
      duration,
      resolution: decodedRes
        ? `HLS Live (${decodedRes})`
        : report.variantCount
        ? `HLS ABR (${report.variantCount} variants)`
        : 'HLS Live (.m3u8)',
      fileSize: 'Live Stream',
      uploadDate: new Date().toISOString().split('T')[0],
      views: 0,
      status: 'Published',
      rightsStatus,
      licenseLabel: rightsOption.label,
    };

    onIngestToLibrary(libraryAsset);
    setPreviewFeed({ id, title: finalTitle, url: cleanedUrl });
    setFeedUrl('');
    setFeedTitle('');
    setRightsConfirmed(false);
    setValidationReport(null);
    onNotify(`Ingested "${finalTitle}" — verify real-time playback in the monitor before scheduling.`);
  };

  const handlePreviewVerified = (details: { resolution: string; bitrateKbps?: number }) => {
    if (!previewFeed) return;
    const url = previewFeed.url;
    setVerifiedPreviewUrls((prev) => ({ ...prev, [url]: details.resolution }));
    setStoredFeeds((prev) =>
      prev.map((item) =>
        item.url === url
          ? { ...item, playbackVerified: true, decodedResolution: details.resolution }
          : item
      )
    );
  };

  const handleRecheckStoredFeed = async (feed: StoredExternalFeed) => {
    setRecheckingId(feed.id);
    const report = await runM3u8Validation(feed.url);
    setStoredFeeds((prev) =>
      prev.map((item) =>
        item.id === feed.id
          ? {
              ...item,
              probeStatus: report.probeStatus,
              probeSummary: report.probeSummary,
              variantCount: report.variantCount,
              segmentCount: report.segmentCount,
              validatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }
          : item
      )
    );
    setRecheckingId(null);
    onNotify(`Re-validated "${feed.title}": ${report.probeSummary}`);
  };

  const handleDeleteStoredFeed = (feed: StoredExternalFeed) => {
    setStoredFeeds((prev) => prev.filter((item) => item.id !== feed.id));
    onRemoveFromLibrary(feed.id);
    if (previewFeed?.url === feed.url) setPreviewFeed(null);
    onNotify(`Removed external feed "${feed.title}" from registry and library.`);
  };

  const handleSetAsPrimaryLive = (feed: StoredExternalFeed) => {
    saveStreamUrl(feed.url);
    updateStreamUrl(feed.url);
    onNotify(`Set "${feed.title}" as T.E.A.R.S. Channel primary live stream.`);
  };

  const handleLoadPreset = async (preset: (typeof SAFE_TEST_PRESETS)[number]) => {
    setFeedUrl(preset.url);
    setFeedTitle(preset.title);
    setCategory(preset.category);
    setChannelId(preset.channelId);
    setDuration(preset.duration);
    setRightsStatus(preset.rightsStatus);
    setRightsConfirmed(true);
    await handleValidate(preset.url, preset.title);
  };

  const handleCopyUrl = (feed: StoredExternalFeed) => {
    navigator.clipboard?.writeText(feed.url);
    setCopiedId(feed.id);
    setTimeout(() => setCopiedId(null), 1800);
    onNotify(`Copied .m3u8 URL for "${feed.title}".`);
  };

  const verifiedCount = useMemo(
    () => storedFeeds.filter((f) => f.probeStatus === 'verified-manifest').length,
    [storedFeeds]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-cyan-400">
            Sovereign HLS Feed Registry · Live Manifest Validation (#EXTM3U)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Ingest External M3U8 Live Feed
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Validate, preview, and store independent HTTPS <code className="font-mono text-slate-300">.m3u8</code>{' '}
            streaming feeds from Cloudflare Stream, Mux, Livepeer, Vimeo Live, or verified public-domain sources for
            scheduling in your 24-hour channel lineup.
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

      {/* Main Two-Column Ingest & Preview Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Validation & Storage Form */}
        <form
          onSubmit={handleStoreFeed}
          className="xl:col-span-7 p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Validate &amp; Register M3U8 Stream</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {storedFeeds.length} stored · {verifiedCount} manifest-verified
            </span>
          </div>

          {/* URL Input + Validate Button */}
          <div className="space-y-2">
            <label htmlFor="external-m3u8-url" className="block text-xs font-medium text-slate-300">
              HLS Stream Manifest URL (.m3u8)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="external-m3u8-url"
                  type="url"
                  required
                  value={feedUrl}
                  onChange={(e) => {
                    setFeedUrl(e.target.value);
                    if (validationReport && validationReport.url !== e.target.value.trim()) {
                      setValidationReport(null);
                    }
                  }}
                  placeholder="https://stream.yourdomain.com/live/master.m3u8"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <button
                type="button"
                disabled={isValidating || !feedUrl.trim()}
                onClick={() => handleValidate()}
                className="px-4 py-2.5 rounded-lg bg-[#1b5fa8] hover:bg-[#2270c5] disabled:opacity-50 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} />
                <span>{isValidating ? 'Validating' : 'Validate Stream'}</span>
              </button>
            </div>
          </div>

          {/* Safe Open Test Presets */}
          <div className="space-y-2">
            <div className="text-xs text-slate-400">Load a rights-cleared test manifest:</div>
            <div className="flex flex-wrap gap-2">
              {SAFE_TEST_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => handleLoadPreset(preset)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors text-left"
                >
                  {preset.title.split('—')[0].trim()}
                </button>
              ))}
            </div>
          </div>

          {/* Live 4-Stage Validation Report */}
          {validationReport && (
            <div
              className={`p-4 rounded-lg border space-y-3 ${
                validationReport.isBlocked
                  ? 'bg-red-950/25 border-red-500/40'
                  : validationReport.probeStatus === 'verified-manifest'
                  ? 'bg-emerald-950/20 border-emerald-500/40'
                  : 'bg-amber-950/20 border-amber-500/40'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {validationReport.isBlocked ? (
                    <>
                      <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span className="text-red-300">Feed Blocked — Compliance / Format Issue</span>
                    </>
                  ) : validationReport.probeStatus === 'verified-manifest' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300">Stream Validated — Ready to Schedule</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-amber-300">URL Validated — Verify Playback Below</span>
                    </>
                  )}
                </div>

                {!validationReport.isBlocked && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewFeed({
                        title: feedTitle.trim() || `Preview (${validationReport.host})`,
                        url: validationReport.url,
                      })
                    }
                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-white flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3 h-3 text-amber-400" />
                    <span>Test in Monitor</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-800/70">
                {validationReport.checks.map((chk) => (
                  <div key={chk.id} className="py-2 flex items-start gap-2.5 text-xs">
                    {chk.status === 'pass' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : chk.status === 'warn' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <span className="font-medium text-slate-200">{chk.label}: </span>
                      <span className="text-slate-400">{chk.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="external-feed-title" className="block text-xs font-medium text-slate-300">
                Lineup Program Title
              </label>
              <input
                id="external-feed-title"
                type="text"
                value={feedTitle}
                onChange={(e) => setFeedTitle(e.target.value)}
                placeholder="e.g. T.E.A.R.S. Detroit Evening Live Broadcast"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="external-feed-channel" className="block text-xs font-medium text-slate-300">
                Target Channel
              </label>
              <select
                id="external-feed-channel"
                value={channelId}
                onChange={(e) => setChannelId(e.target.value as ChannelId)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {(Object.entries(CHANNEL_LABELS) as Array<[ChannelId, string]>).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="external-feed-category" className="block text-xs font-medium text-slate-300">
                Program Category
              </label>
              <select
                id="external-feed-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as StudioMediaAsset['category'])}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="Entertainment">Entertainment</option>
                <option value="Real Estate">Real Estate</option>
                <option value="Radio & Music">Radio &amp; Music</option>
                <option value="Safety Dispatch">Safety Dispatch</option>
                <option value="Commercial">Commercial</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="external-feed-duration" className="block text-xs font-medium text-slate-300">
                Scheduled Slot Block Length
              </label>
              <select
                id="external-feed-duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
              >
                <option value="00:30:00">00:30:00 (30 Min Block)</option>
                <option value="01:00:00">01:00:00 (1 Hour Slot)</option>
                <option value="02:00:00">02:00:00 (2 Hour Special)</option>
                <option value="03:00:00">03:00:00 (3 Hour Live Block)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="external-feed-rights" className="block text-xs font-medium text-slate-300">
                Broadcast Rights Basis
              </label>
              <select
                id="external-feed-rights"
                value={rightsStatus}
                onChange={(e) => setRightsStatus(e.target.value as ExternalFeedRights)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {RIGHTS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Rights Attestation Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/70 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 accent-amber-400"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              I confirm T.E.A.R.S. Channel owns this stream, holds written distribution rights, or it is a verified
              Public Domain / CC-BY feed cleared for web, mobile, and Smart TV broadcast.
            </span>
          </label>

          {/* Submit Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Stored feeds auto-sync to your 24h Playlist Scheduler library</span>
            </div>

            <button
              type="submit"
              disabled={isValidating || !feedUrl.trim() || !rightsConfirmed || Boolean(validationReport?.isBlocked)}
              className="px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Store Feed &amp; Add to Lineup</span>
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN: Real-Time M3U8 Verification Preview Player */}
        <div className="xl:col-span-5 space-y-3">
          {previewFeed ? (
            <M3u8PreviewPlayer
              streamUrl={previewFeed.url}
              title={previewFeed.title}
              onPlaybackVerified={handlePreviewVerified}
              onScheduleClick={onOpenScheduler}
              onClose={() => setPreviewFeed(null)}
              scheduleButtonLabel="Open 24h Scheduler"
            />
          ) : (
            <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-white truncate">
                    Real-Time M3U8 Preview Player
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400 truncate">
                    Auto-plays immediately when a stream is validated or ingested
                  </p>
                </div>
              </div>

              <div className="aspect-video w-full bg-black flex flex-col items-center justify-center p-6 text-center space-y-2">
                <Tv className="w-8 h-8 text-slate-700" />
                <p className="text-xs font-medium text-slate-300">Ready for Live M3U8 Verification</p>
                <p className="text-[11px] text-slate-500 max-w-xs">
                  Validate or ingest an external <code className="font-mono text-slate-400">.m3u8</code> feed on the
                  left to decode live video frames, inspect resolution/ABR variants, and verify playback before
                  scheduling.
                </p>
              </div>
            </div>
          )}

          <div className="px-4 py-3 rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-400 flex items-center justify-between gap-2">
            <span>Primary Channel Live URL:</span>
            <span className="font-mono text-[11px] text-slate-200 truncate max-w-[220px]">
              {activePrimaryUrl || 'Not configured yet'}
            </span>
          </div>
        </div>
      </div>

      {/* Stored External M3U8 Feeds Registry */}
      <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-900/50">
          <div>
            <h3 className="text-sm font-semibold text-white">Stored External M3U8 Feeds</h3>
            <p className="text-xs text-slate-400">
              All feeds below are saved to your Studio Library and ready to drag into any hourly slot in the Playlist
              Scheduler.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {storedFeeds.length} feed{storedFeeds.length === 1 ? '' : 's'} registered
          </span>
        </div>

        {storedFeeds.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-white">No external M3U8 feeds stored yet</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Paste your Cloudflare Stream, Mux, Livepeer, Vimeo Live, or open public-domain{' '}
              <code className="font-mono text-slate-300">.m3u8</code> manifest above and validate it to store it for
              24-hour scheduling.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {storedFeeds.map((feed) => {
              const isPrimary = activePrimaryUrl === feed.url;
              return (
                <div
                  key={feed.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-900/45 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-semibold text-white truncate">{feed.title}</h4>
                      {isPrimary && (
                        <span className="text-xs font-mono text-emerald-400 font-semibold">
                          · Primary Live Feed
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span
                        className={
                          feed.playbackVerified
                            ? 'text-emerald-400 font-medium'
                            : 'text-amber-300 font-medium'
                        }
                      >
                        {feed.playbackVerified
                          ? `Playback Verified${feed.decodedResolution ? ` (${feed.decodedResolution})` : ''}`
                          : 'Unverified — Preview Before Scheduling'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          feed.probeStatus === 'verified-manifest'
                            ? 'text-slate-300'
                            : feed.probeStatus === 'cors-opaque'
                            ? 'text-amber-300'
                            : 'text-red-400'
                        }
                      >
                        {feed.probeSummary}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-300">{feed.duration}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CHANNEL_LABELS[feed.channelId]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{feed.rightsLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Checked {feed.validatedAt}</span>
                    </div>

                    <div className="text-[11px] font-mono text-slate-500 truncate max-w-2xl">
                      {feed.url}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewFeed({ id: feed.id, title: feed.title, url: feed.url })}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 text-amber-400" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetAsPrimaryLive(feed)}
                      disabled={isPrimary}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        isPrimary
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 cursor-default'
                          : 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200'
                      }`}
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>{isPrimary ? 'Primary Live' : 'Set Primary Live'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenScheduler}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>

                    <button
                      type="button"
                      disabled={recheckingId === feed.id}
                      onClick={() => handleRecheckStoredFeed(feed)}
                      title="Re-validate manifest"
                      className="p-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${recheckingId === feed.id ? 'animate-spin' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyUrl(feed)}
                      title="Copy M3U8 URL"
                      className="p-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white transition-colors"
                    >
                      {copiedId === feed.id ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteStoredFeed(feed)}
                      title="Remove external feed"
                      className="p-1.5 rounded-lg border border-slate-800 hover:border-red-500/40 text-slate-400 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
