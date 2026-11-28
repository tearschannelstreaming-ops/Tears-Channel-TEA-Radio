import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
  Globe,
  Link2,
  SlidersHorizontal,
  Building2,
  Tv,
  AlertCircle,
} from 'lucide-react';

interface QrPreset {
  id: string;
  label: string;
  platform: string;
  subtitle: string;
  url: string;
  filenameSlug: string;
  badgeText: string;
}

type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
type QrExportSize = 256 | 512 | 1024;
type QrStylePreset = 'classic' | 'navy' | 'charcoal';

const QR_STYLE_COLORS: Record<QrStylePreset, { dark: string; light: string; label: string }> = {
  classic: { dark: '#000000', light: '#ffffff', label: 'Classic Black' },
  navy: { dark: '#0b192e', light: '#ffffff', label: 'Broadcast Navy' },
  charcoal: { dark: '#18181b', light: '#fffbeb', label: 'Warm Print' },
};

const QUICK_PRESETS: QrPreset[] = [
  {
    id: 'sovereign-domain',
    label: 'T.E.A.R.S. Universal Domain',
    platform: 'tearschannel.online (Recommended)',
    subtitle: 'Future-proof domain QR for flyers, TV & cards — always stays under your control',
    url: 'https://tearschannel.online',
    filenameSlug: 'tears-channel-universal-domain',
    badgeText: 'All Devices',
  },
  {
    id: 'live-tv-direct',
    label: 'Watch Live TV Direct',
    platform: 'Zero-Install Mobile Web Player',
    subtitle: 'Opens the T.E.A.R.S. Channel 24/7 live broadcast player in any phone browser',
    url: 'https://tearschannel.online/?tab=live',
    filenameSlug: 'tears-channel-live-tv',
    badgeText: 'Live TV',
  },
  {
    id: 'tear-radio-direct',
    label: 'T.E.A.R.adio 24/7 Stream',
    platform: 'Mobile Audio & Traffic Dispatch',
    subtitle: 'Instant listener link for car Bluetooth, smartphones, and radio promotions',
    url: 'https://tearschannel.online/?tab=radio',
    filenameSlug: 'tears-radio-live',
    badgeText: 'Radio',
  },
  {
    id: 'mls-real-estate-app',
    label: 'MLS Real Estate Client App',
    platform: 'Access Code: AC8E6C053',
    subtitle: 'Jeanell Land licensed Detroit commercial & land brokerage mobile app',
    url: 'https://mls-client.com/AC8E6C053',
    filenameSlug: 'tears-mls-real-estate-app',
    badgeText: 'MLS Mobile',
  },
  {
    id: 'google-play-android',
    label: 'Independent Android App',
    platform: 'com.tearschannel.app (Your Play Account)',
    subtitle: 'Target package link for your independent Google Play Developer listing',
    url: 'https://play.google.com/store/apps/details?id=com.tearschannel.app',
    filenameSlug: 'tears-channel-android-sovereign',
    badgeText: 'Android',
  },
  {
    id: 'amazon-fire-appstore',
    label: 'Independent Amazon Fire App',
    platform: 'com.tearschannel.firetv (Free Amazon Dev)',
    subtitle: 'Direct Amazon Appstore link for your own Fire OS & Fire TV release',
    url: 'https://www.amazon.com/gp/mas/dl/android?p=com.tearschannel.firetv',
    filenameSlug: 'tears-channel-amazon-fire',
    badgeText: 'Fire OS',
  },
];

const QUICK_SHEET_IDS = [
  'sovereign-domain',
  'live-tv-direct',
  'tear-radio-direct',
  'mls-real-estate-app',
];

export const MobileAppQrGenerator: React.FC = () => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('sovereign-domain');
  const [customUrl, setCustomUrl] = useState<string>(QUICK_PRESETS[0].url);
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [campaignTag, setCampaignTag] = useState<string>('');
  const [ecLevel, setEcLevel] = useState<ErrorCorrectionLevel>('H');
  const [exportSize, setExportSize] = useState<QrExportSize>(512);
  const [stylePreset, setStylePreset] = useState<QrStylePreset>('classic');

  const [mainPngDataUrl, setMainPngDataUrl] = useState<string>('');
  const [mainSvgString, setMainSvgString] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [quickSheetQrs, setQuickSheetQrs] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activePreset = useMemo(
    () => QUICK_PRESETS.find((p) => p.id === selectedPresetId) || QUICK_PRESETS[0],
    [selectedPresetId]
  );

  // Build final encoded URL (optionally appending UTM campaign parameter cleanly)
  const finalUrl = useMemo(() => {
    const base = (isCustomMode ? customUrl : activePreset.url).trim();
    if (!base) return '';
    const cleanTag = campaignTag.trim();
    if (!cleanTag) return base;

    try {
      const parsed = new URL(base);
      parsed.searchParams.set('utm_source', 'tears_qr');
      parsed.searchParams.set('utm_campaign', cleanTag.toLowerCase().replace(/\s+/g, '_'));
      return parsed.toString();
    } catch {
      return base;
    }
  }, [isCustomMode, customUrl, activePreset.url, campaignTag]);

  // Generate primary QR code (PNG data URL + raw SVG string)
  useEffect(() => {
    let cancelled = false;

    if (!finalUrl) {
      setMainPngDataUrl('');
      setMainSvgString('');
      setQrError('Enter a valid app store or web URL to generate a scannable QR code.');
      return;
    }

    const palette = QR_STYLE_COLORS[stylePreset];
    const options = {
      errorCorrectionLevel: ecLevel,
      margin: 2,
      width: exportSize,
      color: {
        dark: palette.dark,
        light: palette.light,
      },
    };

    Promise.all([
      QRCode.toDataURL(finalUrl, options),
      QRCode.toString(finalUrl, { ...options, type: 'svg' }),
    ])
      .then(([dataUrl, svg]) => {
        if (!cancelled) {
          setMainPngDataUrl(dataUrl);
          setMainSvgString(svg);
          setQrError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrError('Unable to encode this URL. Please check the link length and format.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [finalUrl, ecLevel, exportSize, stylePreset]);

  // Pre-generate the 4-device quick scan sheet once
  useEffect(() => {
    let cancelled = false;
    const targets = QUICK_PRESETS.filter((p) => QUICK_SHEET_IDS.includes(p.id));

    Promise.all(
      targets.map(async (preset) => {
        const dataUrl = await QRCode.toDataURL(preset.url, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 240,
          color: { dark: '#000000', light: '#ffffff' },
        });
        return [preset.id, dataUrl] as const;
      })
    )
      .then((entries) => {
        if (!cancelled) {
          setQuickSheetQrs(Object.fromEntries(entries));
        }
      })
      .catch(() => {
        // Individual generator error handled separately
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectPreset = (preset: QrPreset) => {
    setSelectedPresetId(preset.id);
    setCustomUrl(preset.url);
    setIsCustomMode(false);
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2200);
  };

  const handleDownloadPng = (dataUrl: string, filename: string) => {
    if (!dataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = `${filename}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleDownloadSvg = () => {
    if (!mainSvgString) return;
    const blob = new Blob([mainSvgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const slug = isCustomMode ? 'tears-channel-custom-qr' : activePreset.filenameSlug;
    anchor.download = `${slug}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const activeSlug = isCustomMode ? 'tears-channel-custom-qr' : activePreset.filenameSlug;

  return (
    <div className="space-y-6">
      {/* Main Interactive Generator Card */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="p-6 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
              <QrCode className="w-4 h-4 shrink-0" />
              <span>INSTANT DEVICE DOWNLOAD · CLIENT-SIDE HIGH-CONTRAST QR GENERATOR</span>
            </div>
            <h3 className="text-xl font-bold text-white tracking-tight">
              T.E.A.R.S. Mobile App QR Code Studio
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Generate scannable QR codes for iPhone, iPad, Android, Fire OS, and Web PWA downloads. Scan directly from your monitor or export high-resolution PNG and vector SVG files for TV broadcasts, flyers, and yard signs.
            </p>
          </div>

          <div className="text-xs font-mono text-slate-400 shrink-0 tabular-nums">
            <span>EC Level: </span>
            <strong className="text-emerald-400">{ecLevel}</strong>
            <span> · </span>
            <span>Export: </span>
            <strong className="text-white">{exportSize}×{exportSize}px</strong>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Platform Presets & Customization */}
          <div className="lg:col-span-7 space-y-5">
            <div>
              <span className="block text-xs font-mono text-slate-400 mb-2.5">
                1. SELECT MOBILE APP DOWNLOAD TARGET
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {QUICK_PRESETS.map((preset) => {
                  const isSelected = !isCustomMode && selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        isSelected
                          ? 'bg-slate-950 border-amber-400 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">{preset.label}</span>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            isSelected ? 'text-amber-400 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {preset.badgeText}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 block truncate mt-0.5">
                        {preset.platform}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Destination URL & Campaign Tag */}
            <div className="space-y-3 pt-1 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <label htmlFor="qr-target-url" className="text-xs font-mono text-slate-400">
                  2. DESTINATION URL (EDITABLE FOR DEEP LINKS)
                </label>
                {isCustomMode && (
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(activePreset)}
                    className="text-[11px] font-mono text-amber-400 hover:underline"
                  >
                    Reset to preset
                  </button>
                )}
              </div>

              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qr-target-url"
                  type="url"
                  value={isCustomMode ? customUrl : activePreset.url}
                  onChange={(e) => {
                    setCustomUrl(e.target.value);
                    setIsCustomMode(true);
                  }}
                  placeholder="https://tearschannel.online"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qr-campaign" className="block text-xs text-slate-300 mb-1">
                    Optional Broadcast / Print Tracking Tag
                  </label>
                  <input
                    id="qr-campaign"
                    type="text"
                    value={campaignTag}
                    onChange={(e) => setCampaignTag(e.target.value)}
                    placeholder="e.g. roku_tv_overlay or detroit_flyer"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label htmlFor="qr-style" className="block text-xs text-slate-300 mb-1">
                    QR Print / Screen Contrast Theme
                  </label>
                  <select
                    id="qr-style"
                    value={stylePreset}
                    onChange={(e) => setStylePreset(e.target.value as QrStylePreset)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {(Object.keys(QR_STYLE_COLORS) as QrStylePreset[]).map((key) => (
                      <option key={key} value={key}>
                        {QR_STYLE_COLORS[key].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Technical Output Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                    <span>Error Correction (TV / Print Resilience)</span>
                  </span>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
                    {(['L', 'M', 'Q', 'H'] as ErrorCorrectionLevel[]).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setEcLevel(level)}
                        className={`py-1.5 rounded-md text-xs font-mono font-bold transition-colors ${
                          ecLevel === level
                            ? 'bg-amber-400 text-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-slate-400 mb-1.5">
                    PNG Download Resolution
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
                    {([256, 512, 1024] as QrExportSize[]).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setExportSize(size)}
                        className={`py-1.5 rounded-md text-xs font-mono tabular-nums font-bold transition-colors ${
                          exportSize === size
                            ? 'bg-slate-800 text-amber-300'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {size}px
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Scannable QR Preview & Export Controls */}
          <div className="lg:col-span-5 rounded-xl bg-slate-950 border border-slate-800 p-5 flex flex-col items-center text-center space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-amber-400">
                {isCustomMode ? 'CUSTOM DOWNLOAD LINK' : activePreset.platform}
              </div>
              <h4 className="text-base font-bold text-white">
                {isCustomMode ? 'Custom T.E.A.R.S. QR Code' : activePreset.label}
              </h4>
              <p className="text-xs text-slate-400">
                Point your phone camera at the code below to open directly on your device.
              </p>
            </div>

            {qrError ? (
              <div className="w-56 h-56 rounded-xl bg-red-950/40 border border-red-500/40 p-4 flex flex-col items-center justify-center gap-2 text-xs text-red-300">
                <AlertCircle className="w-6 h-6 text-red-400" />
                <span>{qrError}</span>
              </div>
            ) : (
              <div
                className="p-4 rounded-xl border border-slate-700 shadow-lg inline-flex flex-col items-center gap-2"
                style={{ backgroundColor: QR_STYLE_COLORS[stylePreset].light }}
              >
                {mainPngDataUrl ? (
                  <img
                    src={mainPngDataUrl}
                    alt={`Scannable QR code for ${activePreset.label}`}
                    className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                  />
                ) : (
                  <div className="w-52 h-52 sm:w-56 sm:h-56 bg-slate-200 animate-pulse rounded" />
                )}
                <span className="text-[11px] font-mono font-bold text-slate-900 tracking-wide">
                  T.E.A.R.S. CHANNEL · SCAN TO DOWNLOAD
                </span>
              </div>
            )}

            {/* Encoded URL Readout */}
            <div className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-300 truncate">
              {finalUrl || 'No URL specified'}
            </div>

            {/* Primary Export Actions */}
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!mainPngDataUrl}
                onClick={() => handleDownloadPng(mainPngDataUrl, `${activeSlug}-${exportSize}px`)}
                className="py-2.5 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>

              <button
                type="button"
                disabled={!mainSvgString}
                onClick={handleDownloadSvg}
                className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Download SVG</span>
              </button>
            </div>

            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!finalUrl}
                onClick={() => handleCopy(finalUrl, 'main-qr-url')}
                className="py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-800 text-slate-200 font-mono text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedId === 'main-qr-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copiedId === 'main-qr-url' ? 'Link Copied' : 'Copy Link'}</span>
              </button>

              <a
                href={finalUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-cyan-300 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors ${
                  !finalUrl ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <span>Open Target</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Device Quick-Scan Sheet */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-amber-400" />
              <span>All-Device Quick Scan Sheet</span>
            </h4>
            <p className="text-xs text-slate-400">
              Scan any code below directly with your phone or tablet camera to install T.E.A.R.S. Channel right now.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Domain · Live TV · Radio · MLS
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {QUICK_PRESETS.filter((p) => QUICK_SHEET_IDS.includes(p.id)).map((preset) => {
            const qrSrc = quickSheetQrs[preset.id];
            const Icon =
              preset.id === 'sovereign-domain'
                ? Globe
                : preset.id === 'mls-real-estate-app'
                ? Building2
                : preset.id === 'live-tv-direct' || preset.id === 'amazon-fire-appstore'
                ? Tv
                : Smartphone;

            return (
              <div
                key={preset.id}
                className="rounded-xl bg-slate-950 border border-slate-800 p-4 flex flex-col items-center text-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Icon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{preset.label}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">{preset.platform}</div>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-700">
                  {qrSrc ? (
                    <img
                      src={qrSrc}
                      alt={`QR code to download ${preset.label}`}
                      className="w-36 h-36 object-contain"
                    />
                  ) : (
                    <div className="w-36 h-36 bg-slate-200 animate-pulse rounded" />
                  )}
                </div>

                <div className="w-full flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!qrSrc}
                    onClick={() => handleDownloadPng(qrSrc, `${preset.filenameSlug}-qr`)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <Download className="w-3 h-3 text-amber-400" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(preset.url, `sheet-${preset.id}`)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-300 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    {copiedId === `sheet-${preset.id}` ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === `sheet-${preset.id}` ? 'Copied' : 'Link'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
