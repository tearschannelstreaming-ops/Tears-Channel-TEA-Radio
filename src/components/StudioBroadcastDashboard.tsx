import React, { useState, useMemo } from 'react';
import {
  Tv,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Download,
  Code2,
  Radio,
  Film,
  Eye,
  Smartphone,
  Plus,
  ExternalLink,
  ShieldCheck,
  SlidersHorizontal,
  BarChart3,
  Globe,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { HlsLivePlayer } from './HlsLivePlayer';
import { StudioMediaAsset } from './TearsStudioCMS';
import { useBroadcastStreamUrl, isValidStreamUrl, SOVEREIGN_DOMAIN_URL } from '../utils/streamConfig';

const PLACEHOLDER_SOVEREIGN_HLS = 'https://stream.tearschannel.online/live/master.m3u8';

interface BroadcastChannelRow {
  id: string;
  number: string;
  name: string;
  format: string;
  targets: string;
  status: 'On Air' | 'Standby';
  viewers: number;
}

const BROADCAST_CHANNELS: BroadcastChannelRow[] = [
  {
    id: 'tears-prime',
    number: 'CH 101',
    name: 'T.E.A.R.S. Channel Primetime 24/7',
    format: 'HLS Adaptive 1080p / 4K',
    targets: 'iOS · Roku · Fire TV · Web',
    status: 'On Air',
    viewers: 14820,
  },
  {
    id: 'real-estate-tv',
    number: 'CH 102',
    name: 'T.E.A.R.S. Real Estate & Land TV',
    format: 'HLS 1080p60 + MLS Sync',
    targets: 'iOS · Roku · Apple TV · Web',
    status: 'On Air',
    viewers: 8940,
  },
  {
    id: 'tear-radio',
    number: 'CH 103',
    name: 'T.E.A.R.adio Live Worldwide',
    format: 'HLS Audio + Visual Simulcast',
    targets: 'iOS · Android · CarPlay · Web',
    status: 'On Air',
    viewers: 19500,
  },
  {
    id: 'business-spotlight',
    number: 'CH 104',
    name: 'Metro Detroit Business Spotlight',
    format: 'HLS 1080p Commercial Loop',
    targets: 'Roku · Fire TV · Samsung Tizen',
    status: 'On Air',
    viewers: 4500,
  },
];

const ANALYTICS_SERIES = [
  { day: 'Mon', views: 12400, watchHours: 4120 },
  { day: 'Tue', views: 14850, watchHours: 4980 },
  { day: 'Wed', views: 16200, watchHours: 5340 },
  { day: 'Thu', views: 15900, watchHours: 5210 },
  { day: 'Fri', views: 19400, watchHours: 6680 },
  { day: 'Sat', views: 23800, watchHours: 8420 },
  { day: 'Sun', views: 21600, watchHours: 7750 },
];

interface StudioBroadcastDashboardProps {
  mode: 'dashboard' | 'embed' | 'analytics';
  mediaList: StudioMediaAsset[];
  onOpenUploadModal: () => void;
  onOpenLibrary: () => void;
  onSelectTab: (tab: string) => void;
  onNotify: (msg: string) => void;
}

export const StudioBroadcastDashboard: React.FC<StudioBroadcastDashboardProps> = ({
  mode,
  mediaList,
  onOpenUploadModal,
  onOpenLibrary,
  onSelectTab,
  onNotify,
}) => {
  const { streamUrl, updateStreamUrl, hasConfiguredStream } = useBroadcastStreamUrl();
  const [selectedChannelId, setSelectedChannelId] = useState<string>('tears-prime');
  const [draftStreamUrl, setDraftStreamUrl] = useState<string>(streamUrl);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [volume, setVolume] = useState<number>(0.75);

  // Embed Code Builder state (100% sovereign, zero vendor scripts)
  const [embedFlavor, setEmbedFlavor] = useState<'sovereign' | 'iframe'>('sovereign');
  const [embedMaxWidth, setEmbedMaxWidth] = useState<'900px' | '100%'>('900px');
  const [embedAutoPlay, setEmbedAutoPlay] = useState<boolean>(true);
  const [embedMuted, setEmbedMuted] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  React.useEffect(() => {
    setDraftStreamUrl(streamUrl);
  }, [streamUrl]);

  const activeChannel = useMemo(
    () => BROADCAST_CHANNELS.find((ch) => ch.id === selectedChannelId) || BROADCAST_CHANNELS[0],
    [selectedChannelId]
  );

  const totalViews = useMemo(
    () => mediaList.reduce((acc, item) => acc + item.views, 0),
    [mediaList]
  );

  const handleCopy = (value: string, id: string, label: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedId(id);
    onNotify(`${label} copied to clipboard.`);
    setTimeout(() => setCopiedId(null), 2200);
  };

  const handleSaveStreamSource = () => {
    const cleaned = draftStreamUrl.trim();
    if (cleaned && !isValidStreamUrl(cleaned)) {
      onNotify('Please enter a valid https:// HLS (.m3u8) stream URL.');
      return;
    }
    updateStreamUrl(cleaned);
    onNotify(
      cleaned
        ? 'Independent HLS stream URL saved across Live TV, Studio CMS & Embeds.'
        : 'Stream URL cleared. Broadcast monitor switched to standby.'
    );
  };

  const generatedEmbedCode = useMemo(() => {
    const cleanSource = streamUrl.trim() || draftStreamUrl.trim() || PLACEHOLDER_SOVEREIGN_HLS;

    if (embedFlavor === 'iframe') {
      const embedSrc = `${SOVEREIGN_DOMAIN_URL}/stream-embed.html?src=${encodeURIComponent(cleanSource)}`;
      return `<!-- T.E.A.R.S. Channel Sovereign 16:9 Responsive Iframe Embed -->
<div class="tears-video-wrapper">
  <iframe
    src="${embedSrc}"
    title="T.E.A.R.S. Channel Live Broadcast"
    allow="autoplay; fullscreen; picture-in-picture"
    allowfullscreen
    frameborder="0"
  ></iframe>
</div>
<style>
  .tears-video-wrapper { position: relative; width: 100%; max-width: ${embedMaxWidth}; margin: 0 auto; background: #000; border-radius: 12px; overflow: hidden; }
  .tears-video-wrapper::before { content: ""; display: block; padding-top: 56.25%; }
  .tears-video-wrapper iframe { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0; }
  @media (max-width: 480px) { .tears-video-wrapper { max-width: 100%; border-radius: 0; } }
</style>`;
    }

    return `<!-- T.E.A.R.S. Channel Sovereign Developer Player (Zero Third-Party Vendors) -->
<div class="tears-video-wrapper">
  <video id="tears_live_player" controls playsinline ${embedAutoPlay ? 'autoplay ' : ''}${embedMuted ? 'muted ' : ''}></video>
</div>
<style>
  .tears-video-wrapper { position: relative; width: 100%; max-width: ${embedMaxWidth}; margin: 0 auto; background: #000; border-radius: 12px; overflow: hidden; }
  .tears-video-wrapper::before { content: ""; display: block; padding-top: 56.25%; }
  #tears_live_player { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: contain; }
  @media (max-width: 480px) { .tears-video-wrapper { max-width: 100%; border-radius: 0; } }
</style>
<script src="https://cdn.jsdelivr.net/npm/hls.js@latest"></script>
<script>
  // Developed & Owned by T.E.A.R.S. Channel (com.tearschannel.app | https://tearschannel.online)
  (function () {
    var video = document.getElementById("tears_live_player");
    var streamUrl = "${cleanSource}";
    if (window.Hls && Hls.isSupported()) {
      var hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = streamUrl;
    }
  })();
</script>`;
  }, [embedFlavor, embedMaxWidth, embedAutoPlay, embedMuted, streamUrl, draftStreamUrl]);

  const handleDownloadEmbedHtml = () => {
    const fullDoc = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>T.E.A.R.S. Channel Live Broadcast Embed</title>
  <style>body{margin:0;background:#070c16;color:#fff;font-family:system-ui,sans-serif;padding:24px;}</style>
</head>
<body>
${generatedEmbedCode}
</body>
</html>`;
    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-channel-${embedFlavor}-embed.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded tears-channel-${embedFlavor}-embed.html.`);
  };

  if (mode === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <div className="text-xs font-mono text-amber-400">
              DEVELOPER ANALYTICS · T.E.A.R.S. CHANNEL NETWORK
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Audience &amp; Stream Performance
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('developer')}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5"
          >
            <span>Open Developer Hub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-[11px] font-mono text-slate-400 block">7-Day Stream Views</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-white mt-1 block">
              124,150
            </span>
          </div>
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-[11px] font-mono text-slate-400 block">Watch Hours (7d)</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1 block">
              42,500h
            </span>
          </div>
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-[11px] font-mono text-slate-400 block">Active Live Channels</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1 block">
              4 / 4
            </span>
          </div>
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-[11px] font-mono text-slate-400 block">Published VOD Assets</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-cyan-400 mt-1 block">
              {mediaList.length}
            </span>
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <span>Daily Broadcast Views &amp; Watch Hours (T.E.A.R.S. Channel OTT)</span>
            </h3>
            <span className="text-xs font-mono text-slate-400">HLS + Roku + iOS App</span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ANALYTICS_SERIES} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  name="Stream Views"
                  stroke="#fbbf24"
                  fill="#fbbf24"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="watchHours"
                  name="Watch Hours"
                  stroke="#22d3ee"
                  fill="#22d3ee"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* CMS Dashboard Header & Sovereign Developer Identity Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>DEVELOPER &amp; PLATFORM OWNER: T.E.A.R.S. CHANNEL</span>
            <span className="text-slate-600">·</span>
            <span className="text-cyan-300">com.tearschannel.app</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">tearschannel.online</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            {mode === 'embed'
              ? 'Live Stream Player & Responsive Embed Studio'
              : 'T.E.A.R.S. Channel Broadcast Dashboard'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Manage live HLS broadcast feeds, responsive web player embeds, multi-device OTT apps, and uploaded channel videos directly under T.E.A.R.S. Channel ownership.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Video</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('developer')}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            <span>Apps &amp; QR Codes</span>
          </button>
        </div>
      </div>

      {/* 4 Broadcast Dashboard KPI Cards (shown on Dashboard Home) */}
      {mode === 'dashboard' && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">Active Channels</span>
              <Tv className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">4 Channels</div>
            <div className={`text-[11px] font-mono ${hasConfiguredStream ? 'text-emerald-400' : 'text-amber-300'}`}>
              {hasConfiguredStream ? 'Independent HLS Connected' : 'Ready for Independent .m3u8'}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLibrary}
            className="p-4 rounded-xl bg-slate-900 hover:bg-slate-800/80 border border-slate-800 text-left space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">Video Library</span>
              <Film className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">
              {mediaList.length} Assets
            </div>
            <div className="text-[11px] text-amber-300 font-mono">Open Media Manager →</div>
          </button>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">Library Stream Views</span>
              <Eye className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">
              {totalViews.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">Across 4 Channels</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">Developer Targets</span>
              <Globe className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">6 Platforms</div>
            <div className="text-[11px] text-slate-400 font-mono">iOS · Roku · Fire · Web</div>
          </div>
        </div>
      )}

      {/* Live Broadcast Monitor + Responsive 16:9 Embed Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live HLS Broadcast Monitor */}
        <div className="xl:col-span-7 rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-red-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {activeChannel.number} · {activeChannel.name}
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  Developer Feed: T.E.A.R.S. Channel Master HLS
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 text-amber-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsMuted((prev) => !prev)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white"
                aria-label={isMuted ? 'Unmute monitor' : 'Mute monitor'}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setVolume(v);
                  if (v > 0 && isMuted) setIsMuted(false);
                }}
                aria-label="Monitor volume"
                className="w-16 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
              />
            </div>
          </div>

          {/* 16:9 Responsive Broadcast Frame */}
          <div className="p-4 bg-black">
            <div
              className="relative w-full mx-auto aspect-video rounded-lg overflow-hidden border border-slate-800 bg-black"
              style={{ maxWidth: embedMaxWidth }}
            >
              <HlsLivePlayer
                streamUrl={streamUrl}
                isPlaying={isPlaying}
                isMuted={isMuted}
                volume={volume}
                onPlayStateChange={setIsPlaying}
                onUpdateStreamUrl={(next) => {
                  updateStreamUrl(next);
                  onNotify('Independent HLS stream URL saved across Live TV & Studio CMS.');
                }}
                channelName={activeChannel.name}
              />
            </div>
          </div>

          {/* Independent Stream Source Saver & Quick Copy Bar */}
          <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/60 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <label htmlFor="cms-hls-source" className="text-[11px] font-mono text-slate-400 shrink-0">
                Independent HLS (.m3u8):
              </label>
              <input
                id="cms-hls-source"
                type="url"
                value={draftStreamUrl}
                onChange={(e) => setDraftStreamUrl(e.target.value)}
                placeholder="Paste Cloudflare Stream, Mux, Livepeer, or Vimeo .m3u8 URL"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-cyan-300 placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={handleSaveStreamSource}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Feed</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    streamUrl.trim() || draftStreamUrl.trim() || PLACEHOLDER_SOVEREIGN_HLS,
                    'hls-url',
                    'HLS Master Stream URL'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 inline-flex items-center justify-center gap-1 shrink-0"
              >
                {copiedId === 'hls-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'hls-url' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Responsive Embed Code Generator (T.E.A.R.S. Developer Branded) */}
        <div className="xl:col-span-5 rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm font-bold text-white">Website Embed Code</h3>
            </div>
            <span className="text-[11px] font-mono text-emerald-400">16:9 Responsive</span>
          </div>

          <div className="p-4 space-y-4">
            {/* Player Engine Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setEmbedFlavor('sovereign')}
                className={`py-2 px-2.5 rounded-md text-xs font-bold transition-colors ${
                  embedFlavor === 'sovereign'
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                T.E.A.R.S. Sovereign HLS
              </button>
              <button
                type="button"
                onClick={() => setEmbedFlavor('iframe')}
                className={`py-2 px-2.5 rounded-md text-xs font-bold transition-colors ${
                  embedFlavor === 'iframe'
                    ? 'bg-[#1b5fa8] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Responsive Iframe
              </button>
            </div>

            {/* Embed Configuration Toggles */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setEmbedMaxWidth((prev) => (prev === '900px' ? '100%' : '900px'))}
                className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-left"
              >
                <span className="text-[10px] font-mono text-slate-400 block">Max Width</span>
                <span className="font-mono font-bold text-white">{embedMaxWidth}</span>
              </button>
              <button
                type="button"
                onClick={() => setEmbedAutoPlay((prev) => !prev)}
                className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-left"
              >
                <span className="text-[10px] font-mono text-slate-400 block">AutoPlay</span>
                <span className={`font-mono font-bold ${embedAutoPlay ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {embedAutoPlay ? 'Enabled' : 'Off'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setEmbedMuted((prev) => !prev)}
                className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-left"
              >
                <span className="text-[10px] font-mono text-slate-400 block">Start Muted</span>
                <span className={`font-mono font-bold ${embedMuted ? 'text-amber-300' : 'text-slate-400'}`}>
                  {embedMuted ? 'Muted' : 'Audio On'}
                </span>
              </button>
            </div>

            {/* Read-only Copyable Code Block */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Paste into tearschannel.online or partner sites</span>
                </span>
                <span>56.25% Ratio</span>
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto max-h-60 leading-relaxed whitespace-pre">
                {generatedEmbedCode}
              </pre>
            </div>

            {/* Copy & Download Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCopy(generatedEmbedCode, 'embed-code', 'Responsive Embed Code')}
                className="py-2.5 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedId === 'embed-code' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'embed-code' ? 'Copied Embed' : 'Copy Embed Code'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadEmbedHtml}
                className="py-2.5 px-3 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Download .HTML</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Channel Playout & Distribution Table */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              T.E.A.R.S. Channel Playout Streams &amp; OTT Endpoints
            </h3>
            <p className="text-xs text-slate-400">
              All broadcast channels published directly under Developer: T.E.A.R.S. Channel (S.T.E.A.R.Safe Technologies Inc.).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Roku Feed: <strong className="text-cyan-300">/api/feed.json</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 font-mono text-[11px] border-b border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Channel</th>
                <th className="py-3 px-4 font-semibold">Stream Format</th>
                <th className="py-3 px-4 font-semibold">OTT Targets</th>
                <th className="py-3 px-4 font-semibold text-right">Active Viewers</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {BROADCAST_CHANNELS.map((ch) => {
                const isSelected = ch.id === selectedChannelId;
                return (
                  <tr
                    key={ch.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#1b5fa8]/15' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-white">{ch.name}</div>
                      <div className="text-[11px] font-mono text-amber-400">{ch.number}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {ch.format}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{ch.targets}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white whitespace-nowrap">
                      {ch.viewers.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-emerald-400 font-mono font-semibold">{ch.status}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChannelId(ch.id);
                            setIsPlaying(true);
                            onNotify(`Loaded ${ch.name} into Broadcast Monitor.`);
                          }}
                          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold text-xs transition-colors"
                        >
                          {isSelected ? 'Monitoring' : 'Monitor'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              streamUrl.trim() || PLACEHOLDER_SOVEREIGN_HLS,
                              `ch-${ch.id}`,
                              `${ch.number} HLS URL`
                            )
                          }
                          className="px-2.5 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 font-mono text-xs transition-colors"
                        >
                          {copiedId === `ch-${ch.id}` ? 'Copied' : 'HLS'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
