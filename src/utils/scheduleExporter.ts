import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  BroadcastDay,
  HOURS,
  PLAYLIST_SCHEDULER_STORAGE_KEY,
  ScheduledSlotItem,
  WeeklyScheduleMap,
  analyzeDayScheduleConflicts,
  formatHourLabel,
  formatTotalRuntime,
} from '../components/PlaylistScheduler';
import {
  BUILTIN_COMPLIANCE_RULES,
  evaluateAssetCompliance,
  loadCustomComplianceRules,
} from './complianceEvaluator';

export interface ScheduleExportOptions {
  day: BroadcastDay;
  status: string;
  slots: Record<number, ScheduledSlotItem[]>;
  includeTearSafeGroupWatch: boolean;
  groupWatchRoomCode: string;
  groupWatchTitle: string;
  clearedOnlyExport: boolean;
}

export interface EvaluatedSlotEntry {
  hour: number;
  startClock: string;
  endClock: string;
  item: ScheduledSlotItem;
  complianceScore: number;
  riskLevel: 'critical' | 'warning' | 'cleared';
}

export function loadPersistedWeeklySchedule(): WeeklyScheduleMap | null {
  try {
    const raw = localStorage.getItem(PLAYLIST_SCHEDULER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WeeklyScheduleMap;
      if (parsed && parsed.Monday) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function formatClockOffset(baseHour: number, offsetSeconds: number): string {
  const totalSec = baseHour * 3600 + offsetSeconds;
  const normalized = ((totalSec % 86400) + 86400) % 86400;
  const h24 = Math.floor(normalized / 3600);
  const m = Math.floor((normalized % 3600) / 60);
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function buildVerificationFingerprint(
  day: BroadcastDay,
  slots: Record<number, ScheduledSlotItem[]>,
  isoTimestamp: string
): string {
  const datePart = isoTimestamp.slice(0, 10).replace(/-/g, '');
  const seed = `${day}|${HOURS.map((hr) =>
    (slots[hr] || []).map((i) => `${hr}:${i.assetId}:${i.durationSeconds}`).join(',')
  ).join(';')}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `TEARS-24H-${datePart}-${hex.slice(0, 6)}`;
}

export function buildDefaultRoomCode(day: BroadcastDay): string {
  return `TEARSAFE-${day.slice(0, 3).toUpperCase()}-LIVE`;
}

export function evaluateDayScheduleForExport(options: ScheduleExportOptions) {
  const allRules = [...loadCustomComplianceRules(), ...BUILTIN_COMPLIANCE_RULES];
  const conflicts = analyzeDayScheduleConflicts(options.slots);
  const entries: EvaluatedSlotEntry[] = [];

  let filledHours = 0;
  let totalSeconds = 0;
  let totalAdBreaks = 0;
  let scoreSum = 0;
  let clearedCount = 0;
  let warningCount = 0;
  let criticalCount = 0;

  for (const hr of HOURS) {
    const rawItems = options.slots[hr] || [];
    const items = options.clearedOnlyExport
      ? rawItems.filter((item) => item.rightsStatus !== 'public-youtube')
      : rawItems;

    if (items.length > 0) filledHours++;

    let offset = 0;
    for (const item of items) {
      const startClock = formatClockOffset(hr, offset);
      const durWithAd = item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0);
      offset += durWithAd;
      const endClock = formatClockOffset(hr, offset);

      const evaluation = evaluateAssetCompliance(
        {
          title: item.title,
          url: item.sourceUrl || '',
          rightsStatus: item.rightsStatus,
          isScheduledLive: true,
        },
        allRules
      );

      totalSeconds += durWithAd;
      if (item.includeStearSafeAdBreak || item.category === 'Commercial') totalAdBreaks++;
      scoreSum += evaluation.itemScore;
      if (evaluation.riskLevel === 'cleared') clearedCount++;
      else if (evaluation.riskLevel === 'warning') warningCount++;
      else criticalCount++;

      entries.push({
        hour: hr,
        startClock,
        endClock,
        item,
        complianceScore: evaluation.itemScore,
        riskLevel: evaluation.riskLevel,
      });
    }
  }

  const avgComplianceScore = entries.length > 0 ? Math.round(scoreSum / entries.length) : 100;

  return {
    entries,
    conflicts,
    filledHours,
    totalSeconds,
    totalAdBreaks,
    avgComplianceScore,
    clearedCount,
    warningCount,
    criticalCount,
  };
}

export function buildGroupWatchJoinUrl(day: BroadcastDay, roomCode: string): string {
  const cleanRoom = encodeURIComponent((roomCode || buildDefaultRoomCode(day)).trim());
  return `https://tearschannel.online/?watchparty=${cleanRoom}&day=${day.toLowerCase()}&community=tearsafe`;
}

export function buildScheduleExportPayload(options: ScheduleExportOptions) {
  const exportedAt = new Date().toISOString();
  const verificationId = buildVerificationFingerprint(options.day, options.slots, exportedAt);
  const summary = evaluateDayScheduleForExport(options);
  const joinUrl = buildGroupWatchJoinUrl(options.day, options.groupWatchRoomCode);

  const featuredWatchSlots = summary.entries
    .filter((e) => e.hour >= 17 || e.hour === 12 || e.hour === 8)
    .slice(0, 6)
    .map((e) => ({
      timeET: `${e.startClock} – ${e.endClock}`,
      title: e.item.title,
      category: e.item.category,
      duration: e.item.duration,
    }));

  return {
    schemaVersion: 'tears-broadcast-schedule/v2',
    verificationRecord: {
      verificationId,
      exportedAt,
      network: 'T.E.A.R.S. Channel (Sovereign Independent)',
      owner: 'Jeanell Land — All Your Needs Reality LLC / S.T.E.A.R.Safe Technologies Inc.',
      domain: 'https://tearschannel.online',
      rokuChannelId: 'TEARS-CHANNEL-DETROIT',
      mlsClientCode: 'AC8E6C053',
      broadcastDay: options.day,
      playlistStatus: options.status,
      exportMode: options.clearedOnlyExport ? 'Rights-Cleared Broadcast Only' : 'Full Studio Audit Record',
      coverageHours: `${summary.filledHours}/24`,
      totalRuntime: formatTotalRuntime(summary.totalSeconds),
      totalPrograms: summary.entries.length,
      stearSafeAdBreaks: summary.totalAdBreaks,
      complianceSummary: {
        averageScore: summary.avgComplianceScore,
        clearedCount: summary.clearedCount,
        reviewCount: summary.warningCount,
        flaggedCount: summary.criticalCount,
      },
      conflictValidation: {
        within24HourCycle: !summary.conflicts.exceeds24hTotal && summary.conflicts.overflowSlotCount === 0,
        overlapSlotCount: summary.conflicts.overlapSlotCount,
        flaggedConflictHours: summary.conflicts.conflictHours.map(formatHourLabel),
      },
    },
    tearsafeSocialGroupWatch: options.includeTearSafeGroupWatch
      ? {
          enabled: true,
          community: 'S.T.E.A.R.Safe Social Group Watch',
          portalUrl: 'https://stearsafe.com',
          partyTitle: options.groupWatchTitle.trim() || `T.E.A.R.S. Channel ${options.day} Group Watch`,
          roomCode: options.groupWatchRoomCode.trim() || buildDefaultRoomCode(options.day),
          synchronizedJoinUrl: joinUrl,
          timezone: 'America/Detroit (ET)',
          hashtags: ['#TEARSAFE', '#TEARSChannel', '#GroupWatch', '#DetroitTV'],
          featuredWatchSlots:
            featuredWatchSlots.length > 0
              ? featuredWatchSlots
              : summary.entries.slice(0, 6).map((e) => ({
                  timeET: `${e.startClock} – ${e.endClock}`,
                  title: e.item.title,
                  category: e.item.category,
                  duration: e.item.duration,
                })),
        }
      : { enabled: false },
    hourlyBroadcastCycle: HOURS.map((hr) => {
      const hourEntries = summary.entries.filter((e) => e.hour === hr);
      return {
        hour24: `${String(hr).padStart(2, '0')}:00`,
        displaySlotET: formatHourLabel(hr),
        slotConflict: Boolean(summary.conflicts.perHour[hr]?.hasConflict),
        programs: hourEntries.map((e) => ({
          title: e.item.title,
          startET: e.startClock,
          endET: e.endClock,
          duration: e.item.duration,
          durationSeconds: e.item.durationSeconds,
          category: e.item.category,
          rightsStatus: e.item.rightsStatus,
          complianceScore: e.complianceScore,
          complianceStatus: e.riskLevel,
          streamUrl: e.item.sourceUrl || null,
          stearSafe30sAdBreak: e.item.includeStearSafeAdBreak,
        })),
      };
    }),
  };
}

export function downloadScheduleJson(options: ScheduleExportOptions): {
  filename: string;
  verificationId: string;
} {
  const payload = buildScheduleExportPayload(options);
  const filename = `tears-channel-${options.day.toLowerCase()}-24h-schedule${
    options.includeTearSafeGroupWatch ? '-tearsafe-watch' : ''
  }.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename, verificationId: payload.verificationRecord.verificationId };
}

export function buildTearSafeSocialPostText(options: ScheduleExportOptions): string {
  const summary = evaluateDayScheduleForExport(options);
  const roomCode = options.groupWatchRoomCode.trim() || buildDefaultRoomCode(options.day);
  const partyTitle = options.groupWatchTitle.trim() || `T.E.A.R.S. Channel ${options.day} Group Watch`;
  const joinUrl = buildGroupWatchJoinUrl(options.day, roomCode);

  const highlightLines = summary.entries.slice(0, 8).map(
    (e) => `• ${e.startClock} ET — ${e.item.title} (${e.item.duration} | ${e.item.category})`
  );

  return [
    `${partyTitle} — S.T.E.A.R.Safe Group Watch Lineup`,
    `Day: ${options.day} (${summary.filledHours}/24 Hours Scheduled · ${formatTotalRuntime(summary.totalSeconds)})`,
    `Room Code: ${roomCode}`,
    `Join Live Together: ${joinUrl}`,
    `Community Hub: https://stearsafe.com`,
    '',
    'Featured Broadcast Slots (ET):',
    ...(highlightLines.length > 0 ? highlightLines : ['• Continuous 24-Hour Sovereign Stream Live Now']),
    '',
    '#TEARSAFE #TEARSChannel #GroupWatch #SovereignOTT',
  ].join('\n');
}

export async function downloadSchedulePdf(options: ScheduleExportOptions): Promise<{
  filename: string;
  verificationId: string;
}> {
  const exportedAt = new Date().toISOString();
  const exportedReadable = new Date(exportedAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const verificationId = buildVerificationFingerprint(options.day, options.slots, exportedAt);
  const summary = evaluateDayScheduleForExport(options);
  const roomCode = options.groupWatchRoomCode.trim() || buildDefaultRoomCode(options.day);
  const partyTitle = options.groupWatchTitle.trim() || `T.E.A.R.S. Channel ${options.day} Group Watch`;
  const joinUrl = buildGroupWatchJoinUrl(options.day, roomCode);

  let qrDataUrl: string | null = null;
  if (options.includeTearSafeGroupWatch) {
    try {
      qrDataUrl = await QRCode.toDataURL(joinUrl, {
        width: 180,
        margin: 1,
        color: { dark: '#0a1222', light: '#ffffff' },
      });
    } catch {
      qrDataUrl = null;
    }
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  const drawHeaderBanner = (isContinuation: boolean) => {
    doc.setFillColor(10, 18, 34); // #0a1222
    doc.rect(0, 0, pageWidth, isContinuation ? 54 : 84, 'F');
    doc.setFillColor(251, 191, 36); // amber-400
    doc.rect(0, isContinuation ? 54 : 84, pageWidth, 2.5, 'F');

    doc.setTextColor(251, 191, 36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('T.E.A.R.S. CHANNEL · SOVEREIGN LINEAR OTT BROADCAST VERIFICATION', margin, 22);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(isContinuation ? 12 : 15);
    doc.text(
      isContinuation
        ? `${options.day} 24-Hour Broadcast Schedule (Continued)`
        : `${options.day} 24-Hour Broadcast Playlist Schedule`,
      margin,
      isContinuation ? 40 : 44
    );

    if (!isContinuation) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(203, 213, 225);
      doc.text(
        `Broadcaster: tearschannel.online  |  Roku ID: TEARS-CHANNEL-DETROIT  |  MLS: AC8E6C053  |  Status: ${options.status}`,
        margin,
        62
      );
      doc.text(
        `Verification ID: ${verificationId}  |  Generated: ${exportedReadable}  |  Owner: Jeanell Land (All Your Needs Reality LLC)`,
        margin,
        75
      );
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(203, 213, 225);
      doc.text(`Verification ID: ${verificationId}`, pageWidth - margin, 40, { align: 'right' });
    }
  };

  drawHeaderBanner(false);
  let y = 102;

  // Verification KPI Summary Strip
  const kpiBoxHeight = 46;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, kpiBoxHeight, 4, 4, 'FD');

  const kpis = [
    { label: '24H COVERAGE', value: `${summary.filledHours}/24 Hours` },
    { label: 'TOTAL RUNTIME', value: `${formatTotalRuntime(summary.totalSeconds)}` },
    { label: 'PROGRAMS / ADS', value: `${summary.entries.length} Shows · ${summary.totalAdBreaks} Ads` },
    { label: 'COMPLIANCE AVG', value: `${summary.avgComplianceScore}/100` },
    {
      label: 'CYCLE VALIDATION',
      value:
        summary.conflicts.conflictHours.length === 0 && !summary.conflicts.exceeds24hTotal
          ? '0 Overlaps (Valid)'
          : `${summary.conflicts.conflictHours.length} Slot Warnings`,
    },
  ];

  const colW = contentWidth / kpis.length;
  kpis.forEach((kpi, idx) => {
    const x = margin + idx * colW + 8;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(margin + idx * colW, y + 8, margin + idx * colW, y + kpiBoxHeight - 8);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x, y + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x, y + 33);
  });

  y += kpiBoxHeight + 12;

  // Optional S.T.E.A.R.Safe Social Media Group-Watch Companion Card
  if (options.includeTearSafeGroupWatch) {
    const cardHeight = 76;
    doc.setFillColor(239, 246, 255); // subtle light blue tint
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 5, 5, 'FD');

    const textMaxW = qrDataUrl ? contentWidth - 96 : contentWidth - 20;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(29, 78, 216);
    doc.text('S.T.E.A.R.SAFE SOCIAL MEDIA GROUP WATCH COMPANION', margin + 12, y + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(doc.splitTextToSize(partyTitle, textMaxW)[0], margin + 12, y + 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(`Watch Party Room Code: ${roomCode}   |   Timezone: America/Detroit (ET)   |   Community: stearsafe.com`, margin + 12, y + 45);
    doc.text(
      doc.splitTextToSize(`Sync Join Link: ${joinUrl}`, textMaxW)[0],
      margin + 12,
      y + 58
    );
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Share this PDF or scan the QR code in TEARSAFE social groups to sync live channel & VOD watch parties.',
      margin + 12,
      y + 69
    );

    if (qrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin + contentWidth - 74, y + 6, 64, 64, 3, 3, 'F');
      doc.addImage(qrDataUrl, 'PNG', margin + contentWidth - 71, y + 9, 58, 58);
    }

    y += cardHeight + 14;
  }

  // Table Column Definitions
  const cols = {
    slot: margin,
    title: margin + 88,
    category: margin + 322,
    duration: margin + 402,
    rights: margin + 448,
    ad: margin + 516,
  };

  const drawTableHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('TIME (ET)', cols.slot + 4, y + 13);
    doc.text('PROGRAM / VOD TITLE', cols.title + 4, y + 13);
    doc.text('CATEGORY', cols.category + 4, y + 13);
    doc.text('DUR.', cols.duration + 4, y + 13);
    doc.text('RIGHTS / SCORE', cols.rights + 4, y + 13);
    doc.text('AD', cols.ad + 2, y + 13);
    y += 20;
  };

  drawTableHeader();

  let rowIndex = 0;

  for (const hr of HOURS) {
    const hourEntries = summary.entries.filter((e) => e.hour === hr);
    const hasConflict = Boolean(summary.conflicts.perHour[hr]?.hasConflict);

    if (hourEntries.length === 0) {
      if (y + 18 > pageHeight - 44) {
        doc.addPage();
        drawHeaderBanner(true);
        y = 70;
        drawTableHeader();
      }
      if (rowIndex % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, 16, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(formatHourLabel(hr), cols.slot + 4, y + 11);

      doc.setFont('helvetica', 'italic');
      doc.setTextColor(148, 163, 184);
      doc.text('Open Broadcast Hour — Available for Scheduling / Smart Fill', cols.title + 4, y + 11);

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 16, margin + contentWidth, y + 16);
      y += 16;
      rowIndex++;
      continue;
    }

    for (const entry of hourEntries) {
      const wrappedTitle = doc.splitTextToSize(entry.item.title, 226) as string[];
      const lineCount = Math.min(2, wrappedTitle.length);
      const rowHeight = lineCount === 2 ? 26 : 18;

      if (y + rowHeight > pageHeight - 44) {
        doc.addPage();
        drawHeaderBanner(true);
        y = 70;
        drawTableHeader();
      }

      if (hasConflict) {
        doc.setFillColor(254, 242, 242);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      } else if (rowIndex % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      if (hasConflict) doc.setTextColor(185, 28, 28);
      else doc.setTextColor(15, 23, 42);
      doc.text(`${entry.startClock}`, cols.slot + 4, y + 11);
      if (lineCount === 2) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text(`to ${entry.endClock}`, cols.slot + 4, y + 20);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(wrappedTitle.slice(0, 2), cols.title + 4, y + 11);

      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);
      doc.text(entry.item.category, cols.category + 4, y + 11);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(entry.item.duration, cols.duration + 4, y + 11);

      const rightsShort =
        entry.item.rightsStatus === 'public-domain'
          ? 'Public Dom.'
          : entry.item.rightsStatus === 'licensed'
          ? 'Licensed'
          : entry.item.rightsStatus === 'public-youtube'
          ? 'YT Embed'
          : 'Original';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      if (entry.riskLevel === 'critical') doc.setTextColor(185, 28, 28);
      else if (entry.riskLevel === 'warning') doc.setTextColor(180, 83, 9);
      else doc.setTextColor(4, 120, 87);
      doc.text(`${rightsShort} · ${entry.complianceScore}`, cols.rights + 4, y + 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(entry.item.includeStearSafeAdBreak ? '30s' : '—', cols.ad + 2, y + 11);

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);
      y += rowHeight;
      rowIndex++;
    }
  }

  // Page footers across all generated pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 30, pageWidth - margin, pageHeight - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `T.E.A.R.S. Channel Broadcast Record · tearschannel.online · S.T.E.A.R.Safe Group Watch (stearsafe.com) · ID: ${verificationId}`,
      margin,
      pageHeight - 17
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 17, { align: 'right' });
  }

  const filename = `tears-channel-${options.day.toLowerCase()}-24h-schedule${
    options.includeTearSafeGroupWatch ? '-tearsafe-watch' : ''
  }.pdf`;
  doc.save(filename);
  return { filename, verificationId };
}
