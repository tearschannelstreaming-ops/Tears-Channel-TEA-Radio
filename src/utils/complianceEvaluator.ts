export type RuleSeverity = 'critical' | 'warning';

export type RuleCategory =
  | 'Blacklisted Domain'
  | 'Raw-IP IPTV Relay'
  | 'Commercial Network / Studio'
  | 'Copyrighted Music / Master'
  | 'Third-Party Creator / Podcast'
  | 'Transport & OTT Clearance';

export interface ComplianceRule {
  id: string;
  label: string;
  category: RuleCategory;
  severity: RuleSeverity;
  matchType: 'domain' | 'keyword';
  pattern: string;
  rationale: string;
  isCustom?: boolean;
}

export interface RuleHit {
  ruleId: string;
  label: string;
  category: RuleCategory;
  severity: RuleSeverity;
  matchedOn: 'URL / Domain' | 'Title / Metadata' | 'Rights Policy' | 'Transport';
  detail: string;
}

export const CUSTOM_RULES_STORAGE_KEY = 'tears_compliance_auditor_custom_rules_v1';
export const COMPLIANCE_RULES_UPDATED_EVENT = 'tears:compliance-rules-updated';

export const BUILTIN_COMPLIANCE_RULES: ComplianceRule[] = [
  // Blacklisted Domains
  {
    id: 'dom-tvstartup',
    label: 'Cancelled TVStartup Vendor CDN',
    category: 'Blacklisted Domain',
    severity: 'critical',
    matchType: 'domain',
    pattern: 'tvstartup.com,tvstartupengine.com,dynalinks.app,clappr.io',
    rationale: 'Legacy third-party vendor infrastructure excluded from sovereign T.E.A.R.S. Channel broadcast.',
  },
  {
    id: 'dom-fast-proxy',
    label: 'Scraped FAST Proxy & Piracy Domains',
    category: 'Blacklisted Domain',
    severity: 'critical',
    matchType: 'domain',
    pattern: 'jmp2.uk,dulo.cx,fmovies,123movies,soap2day,crackstreams,iptv-org.github.io',
    rationale: 'Unofficial playlist relays and piracy portals trigger immediate Roku, Apple TV, and Google Play account bans.',
  },
  {
    id: 'dom-mediatailor-scraped',
    label: 'Third-Party Rakuten / Pluto MediaTailor Feed',
    category: 'Blacklisted Domain',
    severity: 'critical',
    matchType: 'keyword',
    pattern: 'rakutentv,pluto.tv,mediatailor.us-east-1.amazonaws.com/v1/master/04fd913bb',
    rationale: 'Unauthorized rebroadcast of third-party FAST ad-stitched streams violates distributor TOS and DMCA.',
  },
  {
    id: 'dom-archive-borrow',
    label: 'Archive.org Borrow-Only / Print-Disabled Item',
    category: 'Commercial Network / Studio',
    severity: 'critical',
    matchType: 'keyword',
    pattern: '/inlibrary,/printdisabled,archive.org/details/texts',
    rationale: 'Controlled Digital Lending items on Internet Archive are still under copyright and cannot be broadcast.',
  },
  // Commercial Cable / Studio Networks
  {
    id: 'sig-cable-networks',
    label: 'Commercial Cable & Studio Network Marks',
    category: 'Commercial Network / Studio',
    severity: 'critical',
    matchType: 'keyword',
    pattern:
      'starz,starzcinema,disney,disney_junior,comedy_central,comedy central,hbo,espn,showtime,paramount,nickelodeon,nat geo,national geographic,lifetime,someones_offspring,lmn,bluey,pinkfong,babyshark,netflix,hulu',
    rationale: 'Pay-TV networks and major studio franchises require formal carriage agreements before linear OTT playout.',
  },
  {
    id: 'sig-studio-films',
    label: 'Known Commercial Film / Thriller Releases',
    category: 'Commercial Network / Studio',
    severity: 'critical',
    matchType: 'keyword',
    pattern:
      '50 cent,emma roberts,married to a psycho,full crime movie,thriller movies 2026,ruled the mafia,salt_2,denzel_washington,angelina_jolie,hollywood_best_action_movies',
    rationale: 'Modern commercial feature films carry active studio copyrights and automated Content ID enforcement.',
  },
  // Commercial Music
  {
    id: 'sig-commercial-music',
    label: 'Commercial Record Label / PRO Music Catalog',
    category: 'Copyrighted Music / Master',
    severity: 'warning',
    matchType: 'keyword',
    pattern: 'toni braxton,keith sweat,usher,tlc,slow jams mix,r&b mix,johnnie taylor,motown soul',
    rationale: 'Commercial recordings require ASCAP/BMI/SESAC public performance and master/sync clearance for OTT video.',
  },
  // Third-Party Podcasts / Creators
  {
    id: 'sig-third-party-podcasts',
    label: 'Third-Party YouTube / Podcast Creator Catalog',
    category: 'Third-Party Creator / Podcast',
    severity: 'warning',
    matchType: 'keyword',
    pattern:
      'mel robbins,rich roll,alduan tartt,dr. william li,dr. stacy sims,april mason,emma grede,evy poumpouras,stormi steele,tony stephens,just i podcast,nba playoffs,detroit pistons problem',
    rationale: 'Third-party creator podcasts and sports commentary require written distribution release before direct OTT playout or VAST ad insertion.',
  },
];

export function extractHost(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'No external URL';
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    return 'Malformed URL';
  }
}

export function isRawIpHost(host: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(host);
}

export function loadCustomComplianceRules(): ComplianceRule[] {
  try {
    const raw = localStorage.getItem(CUSTOM_RULES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ComplianceRule[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function evaluateAssetCompliance(
  input: {
    title: string;
    url: string;
    rightsStatus: 'original' | 'public-domain' | 'licensed' | 'public-youtube';
    licenseLabel?: string;
    isScheduledLive?: boolean;
  },
  allRules: ComplianceRule[]
): { hits: RuleHit[]; riskLevel: 'critical' | 'warning' | 'cleared'; itemScore: number } {
  const hits: RuleHit[] = [];
  const titleLower = (input.title || '').toLowerCase();
  const urlTrimmed = (input.url || '').trim();
  const urlLower = urlTrimmed.toLowerCase();
  const host = extractHost(urlTrimmed);
  const combined = `${titleLower} ${urlLower}`;

  // 1. Raw-IP IPTV check
  if (urlTrimmed && isRawIpHost(host)) {
    hits.push({
      ruleId: 'sys-raw-ip',
      label: 'Raw-IP IPTV Relay Detected',
      category: 'Raw-IP IPTV Relay',
      severity: 'critical',
      matchedOn: 'URL / Domain',
      detail: `Host "${host}" is a raw IP address typical of unlicensed IPTV relays.`,
    });
  }

  // 2. Malformed or non-HTTPS URL check (allow sovereign local studio media paths like /assets/...)
  const isLocalStudioAsset = urlTrimmed.startsWith('/assets/') || urlTrimmed.startsWith('/app-media/');
  if (urlTrimmed && !isLocalStudioAsset) {
    if (!/^https?:\/\/.+/i.test(urlTrimmed)) {
      hits.push({
        ruleId: 'sys-malformed-url',
        label: 'Malformed Stream URL',
        category: 'Transport & OTT Clearance',
        severity: 'warning',
        matchedOn: 'Transport',
        detail: 'Stream URL does not start with https:// or http://.',
      });
    } else if (urlLower.startsWith('http://')) {
      hits.push({
        ruleId: 'sys-insecure-http',
        label: 'Unencrypted HTTP Stream',
        category: 'Transport & OTT Clearance',
        severity: 'warning',
        matchedOn: 'Transport',
        detail: 'Cleartext http:// streams are blocked by HTTPS web players, iOS ATS, and Roku review.',
      });
    }
  }

  // 3. Scan against Built-in + Custom Blacklist & Copyright Database
  for (const rule of allRules) {
    const tokens = rule.pattern
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    let matchedToken: string | null = null;
    let matchedOn: RuleHit['matchedOn'] = 'Title / Metadata';

    if (rule.matchType === 'domain') {
      for (const tok of tokens) {
        if (host === tok || host.endsWith(`.${tok}`) || urlLower.includes(tok)) {
          matchedToken = tok;
          matchedOn = 'URL / Domain';
          break;
        }
      }
    } else {
      for (const tok of tokens) {
        if (urlLower.includes(tok)) {
          matchedToken = tok;
          matchedOn = 'URL / Domain';
          break;
        }
        if (titleLower.includes(tok)) {
          matchedToken = tok;
          matchedOn = 'Title / Metadata';
          break;
        }
      }
    }

    if (matchedToken) {
      // If the user explicitly verified a written license on a warning-tier music/podcast match, downgrade to cleared info
      const waivedByWrittenLicense =
        rule.severity === 'warning' &&
        input.rightsStatus === 'licensed' &&
        (rule.category === 'Copyrighted Music / Master' || rule.category === 'Third-Party Creator / Podcast');

      if (!waivedByWrittenLicense) {
        hits.push({
          ruleId: rule.id,
          label: rule.label,
          category: rule.category,
          severity: rule.severity,
          matchedOn,
          detail: `Matched "${matchedToken}" — ${rule.rationale}`,
        });
      }
    }
  }

  // 4. Rights policy checks
  if (
    input.rightsStatus === 'public-youtube' ||
    (/youtube\.com|youtu\.be/i.test(urlLower) &&
      input.rightsStatus !== 'original' &&
      input.rightsStatus !== 'licensed')
  ) {
    const isTearsOwnChannel =
      combined.includes('@t.e.a.r.s.channel') ||
      combined.includes('jeanell land') ||
      combined.includes('t.e.a.r.s.');
    if (!isTearsOwnChannel) {
      hits.push({
        ruleId: 'sys-public-yt',
        label: 'Public YouTube Embed Rights Restriction',
        category: 'Transport & OTT Clearance',
        severity: input.isScheduledLive ? 'critical' : 'warning',
        matchedOn: 'Rights Policy',
        detail: input.isScheduledLive
          ? 'Public third-party YouTube asset is scheduled in the 24h linear broadcast grid. Remove from OTT/Roku playout and keep as official YouTube embed only.'
          : 'Restricted to official YouTube embed only — excluded from direct Roku/OTT exports and VAST ad monetization.',
      });
    }
  }

  const hasCritical = hits.some((h) => h.severity === 'critical');
  const hasWarning = hits.some((h) => h.severity === 'warning');
  const riskLevel: 'critical' | 'warning' | 'cleared' = hasCritical
    ? 'critical'
    : hasWarning
    ? 'warning'
    : 'cleared';

  const criticalCount = hits.filter((h) => h.severity === 'critical').length;
  const warningCount = hits.filter((h) => h.severity === 'warning').length;
  const itemScore = Math.max(0, 100 - criticalCount * 55 - warningCount * 22);

  return { hits, riskLevel, itemScore };
}
