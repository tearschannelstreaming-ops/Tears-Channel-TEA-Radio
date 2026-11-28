import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Circle,
  FileText,
  Scale,
  Globe,
  Tv,
  Copy,
  Check,
  RotateCcw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export type ComplianceOriginType =
  | 'original'
  | 'public-youtube'
  | 'public-domain'
  | 'licensed';

interface ChecklistStep {
  id: string;
  section: 'metadata' | 'attribution' | 'public-domain' | 'distribution';
  title: string;
  guidance: string;
  requiredFor: ComplianceOriginType[];
}

const COMPLIANCE_STORAGE_KEY = 'tears_upload_compliance_checklist_v1';

const ORIGIN_META: Record<
  ComplianceOriginType,
  {
    label: string;
    ottAllowed: string;
    adRule: string;
    tone: 'emerald' | 'amber' | 'cyan';
  }
> = {
  original: {
    label: 'T.E.A.R.S. Original (100% Owned)',
    ottAllowed: 'Cleared for HLS, Roku, Apple, Google Play & Fire TV',
    adRule: '100% VAST & Direct Commercial Ads Allowed',
    tone: 'emerald',
  },
  'public-youtube': {
    label: 'Public YouTube Upload (Third-Party)',
    ottAllowed: 'Official YouTube Embed / Playlist Link Only (No Raw Re-Upload)',
    adRule: 'No Third-Party VAST Overlay — Creator Retains Monetization',
    tone: 'amber',
  },
  'public-domain': {
    label: 'Public Domain / Creative Commons (CC-BY)',
    ottAllowed: 'Cleared for Free Upload & 24/7 Broadcast (Credit Required for CC-BY)',
    adRule: 'Cleared for Direct Commercials & VAST Ads',
    tone: 'cyan',
  },
  licensed: {
    label: 'Written Creator License / Release',
    ottAllowed: 'Cleared per Signed Non-Exclusive Distribution Agreement',
    adRule: 'Cleared for Revenue Share / VAST per Written Terms',
    tone: 'emerald',
  },
};

const CHECKLIST_STEPS: ChecklistStep[] = [
  {
    id: 'meta-clean-title',
    section: 'metadata',
    title: 'Verify Clean Broadcast Title (No Raw Filenames)',
    guidance:
      'Remove file extensions (.mp4, .mov), snake_case strings, and duplicate suffixes like "(1)" or "FINAL_v2" before publishing.',
    requiredFor: ['original', 'public-youtube', 'public-domain', 'licensed'],
  },
  {
    id: 'meta-genre-rating',
    section: 'metadata',
    title: 'Confirm Genre, Duration, Year & TV Content Rating',
    guidance:
      'Populate Genre, exact HH:MM:SS runtime, release year, and FCC/OTT rating (TV-G, TV-PG, or TV-14) so Roku and Smart TV guides index accurately.',
    requiredFor: ['original', 'public-youtube', 'public-domain', 'licensed'],
  },
  {
    id: 'meta-dedup',
    section: 'metadata',
    title: 'Pass Duplicate & Thumbnail Quality Check',
    guidance:
      'Confirm no duplicate entry exists in the Media Correction Center or Roku JSON feed, and attach a clean 16:9 thumbnail without third-party watermarks.',
    requiredFor: ['original', 'public-youtube', 'public-domain', 'licensed'],
  },
  {
    id: 'attr-creator-credit',
    section: 'attribution',
    title: 'Apply Accurate Copyright & Creator Attribution Label',
    guidance:
      'Credit the original creator, host, or studio in the title and description. Mark third-party YouTube shows clearly as "[Public YouTube]" with original channel links.',
    requiredFor: ['original', 'public-youtube', 'public-domain', 'licensed'],
  },
  {
    id: 'attr-youtube-embed',
    section: 'attribution',
    title: 'Keep Public YouTube Videos as Official Embeds Only',
    guidance:
      'Never rip or re-host another creator\'s YouTube video as an MP4/HLS file. Use official YouTube links/embeds so the rights holder keeps full control and credit.',
    requiredFor: ['public-youtube'],
  },
  {
    id: 'attr-audio-rights',
    section: 'attribution',
    title: 'Verify Background Music Is Royalty-Free or Cleared',
    guidance:
      'Confirm all music tracks come from YouTube Audio Library, Pixabay, FreePD, original studio compositions, or signed Detroit artists — zero uncleared commercial mixes.',
    requiredFor: ['original', 'public-domain', 'licensed'],
  },
  {
    id: 'pd-status-check',
    section: 'public-domain',
    title: 'Validate Public-Domain or Creative Commons (CC-BY) Status',
    guidance:
      'Verify the work is genuinely Public Domain (pre-1929 U.S. publication, U.S. federal government work, or Archive.org CC0/PD) or carries an explicit CC-BY license (avoid CC-NC if running ads).',
    requiredFor: ['public-domain'],
  },
  {
    id: 'pd-written-release',
    section: 'public-domain',
    title: 'Archive Written Creator Permission / Release Email',
    guidance:
      'Save a signed release or written email from the creator granting T.E.A.R.S. Channel non-exclusive rights to stream and monetize across web, mobile, and CTV.',
    requiredFor: ['licensed'],
  },
  {
    id: 'dist-store-monetization',
    section: 'distribution',
    title: 'Confirm App Store & VAST Ad Monetization Eligibility',
    guidance:
      'Ensure VAST ad tags and Roku/Apple/Google Play direct feeds only include T.E.A.R.S. Original, Licensed, or Public Domain/CC-BY assets backed by your tearschannel.online/app-ads.txt.',
    requiredFor: ['original', 'public-youtube', 'public-domain', 'licensed'],
  },
];

const SECTION_LABELS: Record<
  ChecklistStep['section'],
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  metadata: {
    label: '1. Metadata Verification',
    icon: FileText,
    color: 'text-amber-400',
  },
  attribution: {
    label: '2. Copyright Attribution Labeling',
    icon: Scale,
    color: 'text-cyan-400',
  },
  'public-domain': {
    label: '3. Public-Domain & License Validation',
    icon: Globe,
    color: 'text-emerald-400',
  },
  distribution: {
    label: '4. Store & Monetization Gate',
    icon: Tv,
    color: 'text-purple-400',
  },
};

interface UploadComplianceChecklistProps {
  initialTitle?: string;
  onNotify?: (msg: string) => void;
}

export const UploadComplianceChecklist: React.FC<UploadComplianceChecklistProps> = ({
  initialTitle = '',
  onNotify,
}) => {
  const [assetTitle, setAssetTitle] = useState<string>(initialTitle);
  const [creatorName, setCreatorName] = useState<string>('T.E.A.R.S. Channel · Jeanell Land');
  const [originType, setOriginType] = useState<ComplianceOriginType>('original');
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(COMPLIANCE_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  useEffect(() => {
    if (initialTitle) {
      setAssetTitle(initialTitle);
      setIsExpanded(true);
    }
  }, [initialTitle]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPLIANCE_STORAGE_KEY, JSON.stringify(checkedMap));
    } catch {
      // Ignore storage write errors
    }
  }, [checkedMap]);

  const activeSteps = useMemo(
    () => CHECKLIST_STEPS.filter((step) => step.requiredFor.includes(originType)),
    [originType]
  );

  const completedCount = useMemo(
    () => activeSteps.filter((step) => Boolean(checkedMap[step.id])).length,
    [activeSteps, checkedMap]
  );

  const progressPct =
    activeSteps.length > 0 ? Math.round((completedCount / activeSteps.length) * 100) : 0;
  const isClearedToPublish = activeSteps.length > 0 && completedCount === activeSteps.length;

  const groupedSections = useMemo(() => {
    const order: ChecklistStep['section'][] = [
      'metadata',
      'attribution',
      'public-domain',
      'distribution',
    ];
    return order
      .map((sectionKey) => ({
        key: sectionKey,
        meta: SECTION_LABELS[sectionKey],
        steps: activeSteps.filter((s) => s.section === sectionKey),
      }))
      .filter((group) => group.steps.length > 0);
  }, [activeSteps]);

  const toggleStep = (id: string) => {
    setCheckedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleMarkAllActive = () => {
    setCheckedMap((prev) => {
      const next = { ...prev };
      activeSteps.forEach((step) => {
        next[step.id] = true;
      });
      return next;
    });
    onNotify?.('All pre-publish compliance checks marked verified.');
  };

  const handleResetChecklist = () => {
    setCheckedMap({});
    onNotify?.('Upload Compliance Checklist reset for a new asset.');
  };

  const handleCopyAuditSummary = () => {
    const origin = ORIGIN_META[originType];
    const lines = [
      'T.E.A.R.S. CHANNEL — UPLOAD COMPLIANCE AUDIT RECORD',
      `Timestamp: ${new Date().toISOString()}`,
      `Asset Title: ${assetTitle.trim() || 'Untitled Broadcast Asset'}`,
      `Rights Holder / Attribution: ${creatorName.trim() || 'Unspecified'}`,
      `Content Origin: ${origin.label}`,
      `Distribution Rule: ${origin.ottAllowed}`,
      `Monetization Rule: ${origin.adRule}`,
      `Compliance Status: ${isClearedToPublish ? 'CLEARED TO PUBLISH' : `PENDING (${completedCount}/${activeSteps.length} verified)`}`,
      '',
      'Checklist Verification:',
      ...activeSteps.map(
        (step) => `[${checkedMap[step.id] ? 'x' : ' '}] ${step.title}`
      ),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedSummary(true);
    onNotify?.('Copied compliance verification record to clipboard.');
    setTimeout(() => setCopiedSummary(false), 2400);
  };

  const originInfo = ORIGIN_META[originType];

  return (
    <section
      aria-label="Upload Compliance Checklist"
      className="rounded-2xl bg-slate-900 border border-slate-800 shadow-xl overflow-hidden"
    >
      {/* Header Bar */}
      <div className="p-5 sm:p-6 border-b border-slate-800 bg-slate-950/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>PRE-PUBLISH GATE · METADATA, ATTRIBUTION &amp; PUBLIC-DOMAIN VALIDATION</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            Upload Compliance Checklist
          </h3>
          <p className="text-xs text-slate-400 max-w-2xl">
            Verify metadata, copyright attribution labels, and public-domain or license status before publishing to T.E.A.R.S. Channel, YouTube, Roku, Apple, Google Play, or Fire TV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-right font-mono">
            <div
              className={`text-xs font-bold ${
                isClearedToPublish ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {isClearedToPublish ? 'CLEARED TO PUBLISH' : 'IN COMPLIANCE REVIEW'}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              {completedCount} of {activeSteps.length} checks verified ({progressPct}%)
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span>{isExpanded ? 'Collapse' : 'Open Checklist'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-950">
        <div
          className={`h-full transition-all duration-300 ${
            isClearedToPublish ? 'bg-emerald-400' : 'bg-amber-400'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {isExpanded && (
        <div className="p-5 sm:p-6 space-y-6">
          {/* Asset Context & Origin Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 rounded-xl bg-slate-950 border border-slate-800">
            <div className="lg:col-span-4 space-y-1">
              <label
                htmlFor="compliance-asset-title"
                className="block text-[11px] font-mono text-slate-400"
              >
                Video / Broadcast Title Being Audited
              </label>
              <input
                id="compliance-asset-title"
                type="text"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                placeholder="e.g. Woodward Commercial Corridor Tour"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="lg:col-span-4 space-y-1">
              <label
                htmlFor="compliance-creator"
                className="block text-[11px] font-mono text-slate-400"
              >
                Copyright Holder / Attribution Label
              </label>
              <input
                id="compliance-creator"
                type="text"
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder="e.g. T.E.A.R.S. Channel or Original Creator"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="lg:col-span-4 space-y-1">
              <label
                htmlFor="compliance-origin"
                className="block text-[11px] font-mono text-slate-400"
              >
                Content Rights Classification
              </label>
              <select
                id="compliance-origin"
                value={originType}
                onChange={(e) => setOriginType(e.target.value as ComplianceOriginType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="original">T.E.A.R.S. Original (100% Owned)</option>
                <option value="public-youtube">Public YouTube Upload (Third-Party)</option>
                <option value="public-domain">Public Domain / Creative Commons (CC-BY)</option>
                <option value="licensed">Written Creator License / Release</option>
              </select>
            </div>

            {/* Active Distribution Policy Readout */}
            <div className="lg:col-span-12 pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-start sm:items-center gap-2">
                {originType === 'public-youtube' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                )}
                <span className="text-slate-200">
                  <strong className="text-white">Distribution Policy:</strong> {originInfo.ottAllowed}
                </span>
              </div>
              <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                {originInfo.adRule}
              </span>
            </div>
          </div>

          {/* Grouped Compliance Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {groupedSections.map((group) => {
              const SectionIcon = group.meta.icon;
              const groupDone = group.steps.filter((s) => checkedMap[s.id]).length;
              return (
                <div
                  key={group.key}
                  className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <SectionIcon className={`w-4 h-4 ${group.meta.color} shrink-0`} />
                      <h4 className="text-xs font-mono font-bold text-white uppercase tracking-wide">
                        {group.meta.label}
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {groupDone}/{group.steps.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {group.steps.map((step) => {
                      const checked = Boolean(checkedMap[step.id]);
                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => toggleStep(step.id)}
                          aria-pressed={checked}
                          className={`w-full text-left p-3 rounded-lg border transition-colors flex items-start gap-3 ${
                            checked
                              ? 'bg-emerald-950/25 border-emerald-500/40'
                              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          {checked ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-1 min-w-0">
                            <div
                              className={`text-xs font-bold leading-snug ${
                                checked ? 'text-emerald-200' : 'text-white'
                              }`}
                            >
                              {step.title}
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {step.guidance}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="text-xs text-slate-400">
              {isClearedToPublish ? (
                <span className="text-emerald-400 font-semibold">
                  All required checks passed. This asset is cleared for compliant publishing.
                </span>
              ) : (
                <span>
                  Complete all <strong className="text-white">{activeSteps.length}</strong> required steps for{' '}
                  <strong className="text-amber-300">{originInfo.label}</strong> before publishing.
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyAuditSummary}
                className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSummary ? 'Audit Record Copied' : 'Copy Sign-Off Record'}</span>
              </button>

              {!isClearedToPublish && (
                <button
                  type="button"
                  onClick={handleMarkAllActive}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors"
                >
                  Mark All Verified
                </button>
              )}

              <button
                type="button"
                onClick={handleResetChecklist}
                className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white text-xs inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
