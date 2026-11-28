export type RightsStatus =
  | 'public-youtube'
  | 'original'
  | 'licensed'
  | 'public-domain';

export interface VideoChapter {
  time: string;
  label: string;
}

export interface CatalogVideoItem {
  id: string;
  originalTitle: string;
  title: string;
  creatorAttribution: string;
  description: string;
  genre: string;
  duration: string;
  durationSeconds: number;
  rating: string;
  releaseYear: string;
  contentType: string;
  rightsStatus: RightsStatus;
  videoUrl: string;
  chapters: VideoChapter[];
  scheduleStart: string;
  scheduleEnd: string;
}

export const CATALOG_CSV_PUBLIC_PATH = '/assets/aistudio/video-details_ca9da003.csv';
export const CATALOG_STORAGE_KEY = 'tears_sovereign_csv_catalog_v1';

export const RIGHTS_STATUS_META: Record<
  RightsStatus,
  {
    label: string;
    shortLabel: string;
    rokuEligible: boolean;
    vastAdEligible: boolean;
    note: string;
  }
> = {
  'public-youtube': {
    label: 'Public YouTube Upload (Creator Rights)',
    shortLabel: 'Public YouTube',
    rokuEligible: false,
    vastAdEligible: false,
    note: 'Link or embed via official YouTube player only. Do not re-host MP4/HLS or overlay third-party VAST ads without written permission.',
  },
  original: {
    label: 'T.E.A.R.S. Original (100% Owned)',
    shortLabel: 'T.E.A.R.S. Original',
    rokuEligible: true,
    vastAdEligible: true,
    note: 'Full worldwide rights owned by T.E.A.R.S. Channel. Safe for 24/7 HLS, Roku, Apple, Google Play, Fire TV, and VAST ads.',
  },
  licensed: {
    label: 'Written Creator License',
    shortLabel: 'Licensed',
    rokuEligible: true,
    vastAdEligible: true,
    note: 'Signed distribution agreement on file with creator. Safe for OTT apps and monetization per contract terms.',
  },
  'public-domain': {
    label: 'Public Domain / CC-BY (Royalty-Free)',
    shortLabel: 'Public Domain / CC-BY',
    rokuEligible: true,
    vastAdEligible: true,
    note: 'Zero licensing fees. Safe to upload and monetize (include creator credit if CC-BY).',
  },
};

/**
 * RFC-4180 compliant CSV parser supporting multi-line quoted descriptions and escaped quotes.
 */
export function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

export function parseDurationToSeconds(duration: string): number {
  const parts = (duration || '').trim().split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function formatSecondsToClock(totalSec: number): string {
  const normalized = ((totalSec % 86400) + 86400) % 86400;
  const hrs24 = Math.floor(normalized / 3600);
  const mins = Math.floor((normalized % 3600) / 60);
  const ampm = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${hrs12}:${String(mins).padStart(2, '0')} ${ampm}`;
}

export function extractChapters(description: string): VideoChapter[] {
  const chapters: VideoChapter[] = [];
  const lines = description.split(/\r?\n/);
  const regex = /^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(?:[—–\-:]|\s)\s*(.+)$/;

  for (const line of lines) {
    const match = line.match(regex);
    if (match) {
      const time = match[1].trim();
      const label = match[2].trim();
      if (label.length > 1 && label.length < 140) {
        chapters.push({ time, label });
      }
    }
  }
  return chapters.slice(0, 40);
}

function detectCreatorAndCleanTitle(rawTitle: string, description: string): {
  cleanTitle: string;
  creator: string;
  genre: string;
  detectedUrl: string;
  rights: RightsStatus;
} {
  const combined = `${rawTitle}\n${description}`;
  const lower = combined.toLowerCase();

  // Detect original creator / channel attribution accurately
  let creator = 'Public YouTube Creator';
  if (lower.includes('vault empowers')) creator = 'Vault Empowers (feat. Dr. Alduan Tartt)';
  else if (lower.includes('rich roll')) creator = 'Rich Roll Podcast (feat. Mel Robbins)';
  else if (lower.includes('the mel robbins podcast') || lower.includes('melrobbins.com')) {
    creator = 'The Mel Robbins Podcast';
  } else if (lower.includes('women of impact') || lower.includes('lisa bilyeu')) {
    creator = 'Women of Impact · Lisa Bilyeu (feat. April Mason)';
  } else if (lower.includes('dr. tartt') || lower.includes('drtartt') || lower.includes('alduan tartt')) {
    creator = 'Dr. Alduan Tartt';
  } else if (lower.includes('building wealth without borders') || lower.includes('lamide')) {
    creator = 'Building Wealth Without Borders (feat. Tony Stephens)';
  } else if (lower.includes('grace & truth') || lower.includes('tiffaney edwards')) {
    creator = 'Grace & Truth · Pastor Tiffaney Edwards';
  } else if (lower.includes('she’s so lucky') || lower.includes("she's so lucky") || lower.includes('emma grede')) {
    creator = "She's So Lucky Podcast (feat. Emma Grede)";
  } else if (lower.includes('bigdeal') || lower.includes('codie sanchez')) {
    creator = 'BigDeal · Codie Sanchez (feat. Evy Poumpouras)';
  } else if (lower.includes('mj harris') || lower.includes('mjharrisspeaks')) {
    creator = 'MJ Harris';
  } else if (lower.includes('just i podcast') || lower.includes('seal')) {
    creator = 'Just I Podcast (feat. Seal)';
  } else if (lower.includes('slow jams') || lower.includes('r&b mix')) {
    creator = 'Public YouTube R&B Mix Channel';
  } else if (lower.includes('animal rescue') || lower.includes('soderbusiness')) {
    creator = 'Public YouTube Wildlife Rescue Channel';
  } else if (lower.includes('ménopause') || lower.includes('menopause')) {
    creator = 'Public YouTube Wellness Creator (FR)';
  } else if (lower.includes('#thewholewoman') || lower.includes('rebuildingher')) {
    creator = 'The Whole Woman Panel (Public YouTube)';
  } else if (lower.includes('t.e.a.r.s.') || lower.includes('jeanell land')) {
    creator = 'T.E.A.R.S. Channel · Jeanell Land';
  }

  // Auto-categorize genre
  let genre = 'Talk & Culture';
  if (
    lower.includes('lose fat') ||
    lower.includes('weight') ||
    lower.includes('menopause') ||
    lower.includes('ménopause') ||
    lower.includes('orthopedic') ||
    lower.includes('body reset') ||
    lower.includes('protein') ||
    lower.includes('anxiety') ||
    lower.includes('high five habit')
  ) {
    genre = 'Health & Wellness';
  } else if (
    lower.includes('millionaire') ||
    lower.includes('wealth') ||
    lower.includes('investment') ||
    lower.includes('secret agent') ||
    lower.includes('negotiation')
  ) {
    genre = 'Wealth & Business';
  } else if (
    lower.includes('relationships') ||
    lower.includes('marriage') ||
    lower.includes('nice girl') ||
    lower.includes('dating') ||
    lower.includes('feminine') ||
    lower.includes('friendships') ||
    lower.includes('whole woman')
  ) {
    genre = 'Relationships & Empowerment';
  } else if (lower.includes('slow jams') || lower.includes('r&b') || lower.includes('seal')) {
    genre = 'Music & Culture';
  } else if (lower.includes('animals') || lower.includes('wildlife')) {
    genre = 'Wildlife & Documentary';
  }

  // Detect any YouTube video URL present in the description
  const ytMatch = description.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=[\w-]+|@[\w.-]+|c\/[\w.-]+)|youtu\.be\/[\w-]+)/i);
  const detectedUrl = ytMatch ? ytMatch[0] : '';

  const isTearsOriginal = lower.includes('t.e.a.r.s. channel') || lower.includes('jeanell land');
  const rights: RightsStatus = isTearsOriginal ? 'original' : 'public-youtube';

  // Clean up title with proper creator attribution (respecting creator rights)
  const baseTitle = rawTitle.replace(/\s+/g, ' ').trim();
  const shortCreator = creator.split('(')[0].trim();
  const alreadyMentionsCreator =
    shortCreator.length > 3 &&
    baseTitle.toLowerCase().includes(shortCreator.toLowerCase().replace(/^the\s+/i, ''));

  const cleanTitle = isTearsOriginal
    ? baseTitle
    : alreadyMentionsCreator
    ? `${baseTitle} [Public YouTube]`
    : `${baseTitle} — ${shortCreator} [Public YouTube]`;

  return { cleanTitle, creator, genre, detectedUrl, rights };
}

export function recomputeSchedule(items: CatalogVideoItem[]): CatalogVideoItem[] {
  // Start daily EPG schedule at 6:00 AM ET (21600 seconds)
  let cursor = 6 * 3600;
  return items.map((item) => {
    const dur = item.durationSeconds > 0 ? item.durationSeconds : 3600;
    const start = formatSecondsToClock(cursor);
    cursor += dur;
    const end = formatSecondsToClock(cursor);
    return {
      ...item,
      scheduleStart: start,
      scheduleEnd: end,
    };
  });
}

export function buildCatalogFromCsv(csvText: string): CatalogVideoItem[] {
  const rows = parseCsvText(csvText);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {
    title: Math.max(0, header.findIndex((h) => h.includes('title'))),
    description: header.findIndex((h) => h.includes('desc')),
    genre: header.findIndex((h) => h.includes('genre') || h.includes('category')),
    duration: header.findIndex((h) => h.includes('duration') || h.includes('length')),
    rating: header.findIndex((h) => h.includes('rating')),
    year: header.findIndex((h) => h.includes('year')),
    type: header.findIndex((h) => h.includes('type')),
    url: header.findIndex((h) => h.includes('url') || h.includes('link') || h.includes('video')),
  };

  const rawItems: CatalogVideoItem[] = rows.slice(1).map((cols, i) => {
    const rawTitle = (cols[idx.title] || `Untitled Video ${i + 1}`).trim();
    const description = (idx.description >= 0 ? cols[idx.description] : '') || '';
    const rawGenre = (idx.genre >= 0 ? cols[idx.genre] : '')?.trim() || '';
    const duration = (idx.duration >= 0 ? cols[idx.duration] : '')?.trim() || '01:00:00';
    const rating = (idx.rating >= 0 ? cols[idx.rating] : '')?.trim() || 'TV-PG';
    const releaseYear = (idx.year >= 0 ? cols[idx.year] : '')?.trim() || '2025';
    const rawType = (idx.type >= 0 ? cols[idx.type] : '')?.trim() || '';
    const csvUrl = (idx.url >= 0 ? cols[idx.url] : '')?.trim() || '';

    const analyzed = detectCreatorAndCleanTitle(rawTitle, description);
    const durationSeconds = parseDurationToSeconds(duration);

    return {
      id: `csv-vid-${i + 1}`,
      originalTitle: rawTitle,
      title: analyzed.cleanTitle,
      creatorAttribution: analyzed.creator,
      description: description.trim(),
      genre: rawGenre || analyzed.genre,
      duration,
      durationSeconds,
      rating,
      releaseYear,
      contentType: rawType || (analyzed.rights === 'public-youtube' ? 'Public YouTube Upload' : 'Original Broadcast'),
      rightsStatus: analyzed.rights,
      videoUrl: csvUrl || analyzed.detectedUrl,
      chapters: extractChapters(description),
      scheduleStart: '',
      scheduleEnd: '',
    };
  });

  return recomputeSchedule(rawItems);
}

export function exportCatalogToCsv(items: CatalogVideoItem[]): string {
  const escapeCell = (val: string) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Title',
    'Creator Attribution',
    'Rights Status',
    'Content Type',
    'Genre',
    'Duration',
    'Schedule Slot',
    'Rating',
    'Year of Release',
    'Video / YouTube URL',
    'Description',
  ];

  const lines = [
    headers.map(escapeCell).join(','),
    ...items.map((item) =>
      [
        item.title,
        item.creatorAttribution,
        RIGHTS_STATUS_META[item.rightsStatus].label,
        item.contentType,
        item.genre,
        item.duration,
        `${item.scheduleStart} - ${item.scheduleEnd}`,
        item.rating,
        item.releaseYear,
        item.videoUrl,
        item.description,
      ]
        .map(escapeCell)
        .join(',')
    ),
  ];

  return lines.join('\r\n');
}

export function buildCompliantRokuFeed(items: CatalogVideoItem[]) {
  const cleared = items.filter(
    (item) =>
      RIGHTS_STATUS_META[item.rightsStatus].rokuEligible &&
      /^https?:\/\/.+\.(m3u8|mp4)(\?.*)?$/i.test(item.videoUrl.trim())
  );

  return {
    providerName: 'T.E.A.R.S. Channel Network (Sovereign Independent)',
    lastUpdated: new Date().toISOString(),
    language: 'en-US',
    shortFormVideos: cleared.map((item) => ({
      id: item.id,
      title: item.title,
      shortDescription: item.description.slice(0, 190) || item.title,
      longDescription: item.description.slice(0, 490) || item.title,
      thumbnail: 'https://tearschannel.online/app-media/app_logo.jpg',
      genres: [item.genre.toLowerCase()],
      releaseDate: `${item.releaseYear || '2026'}-01-01`,
      content: {
        dateAdded: new Date().toISOString(),
        duration: item.durationSeconds || 1800,
        videos: [
          {
            url: item.videoUrl.trim(),
            quality: 'HD',
            videoType: item.videoUrl.toLowerCase().includes('.m3u8') ? 'HLS' : 'MP4',
          },
        ],
      },
    })),
    complianceSummary: {
      totalCatalogItems: items.length,
      rightsClearedForDirectOtt: cleared.length,
      excludedPublicYoutubeEmbeds: items.filter((i) => i.rightsStatus === 'public-youtube').length,
      note: 'Only T.E.A.R.S. Original, Written-Licensed, and Public Domain / CC-BY videos with direct .m3u8/.mp4 streams are exported to Roku/Fire TV/Apple feeds to prevent copyright strikes.',
    },
  };
}
