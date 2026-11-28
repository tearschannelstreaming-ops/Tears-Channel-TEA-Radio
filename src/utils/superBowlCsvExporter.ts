import { SuperBowlAdSlot, SuperBowlBidEntry } from './adSplashConfig';

export interface CsvSlotRowInput {
  slot: SuperBowlAdSlot;
  shortName: string;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  liveDeltaImp: number;
}

export interface CsvTimeSeriesInput {
  label: string;
  impressions: number;
  clicks: number;
  ctr: number;
  estSponsorValue: number;
}

export interface CsvSegmentRevenueInput {
  segment: string;
  impressions: number;
  cpmRevenue: number;
  directAuction: number;
  total: number;
}

export interface SuperBowlCsvExportSections {
  includeExecutiveSummary: boolean;
  includeSlotPerformance: boolean;
  includeTimeSeries: boolean;
  includeSegmentRevenue: boolean;
  includeBidLedger: boolean;
}

export interface SuperBowlCsvExportPayload {
  timeframeLabel: string;
  scopeLabel: string;
  baseCpm: number;
  sbPremiumMultiplier: number;
  effectiveCpm: number;
  fillRatePct: number;
  audienceScalePct: number;
  includeAuctionBids: boolean;
  totals: {
    impressions: number;
    clicks: number;
    ctr: number;
    committedBids: number;
    ecpm: number;
  };
  revenueProjection: {
    billableImpressions: number;
    projectedCpmEarnings: number;
    auctionGuarantee: number;
    totalProjectedRevenue: number;
    blendedEcpm: number;
    segmentRevenueData: CsvSegmentRevenueInput[];
  };
  slots: CsvSlotRowInput[];
  timeSeries: CsvTimeSeriesInput[];
  bidLedger: SuperBowlBidEntry[];
  sections: SuperBowlCsvExportSections;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(cells: Array<string | number | boolean | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

function parseSlotReachNumber(text: string): number {
  const match = text.replace(/,/g, '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 75000;
}

export function buildSuperBowlAnalyticsCsv(payload: SuperBowlCsvExportPayload): {
  csvContent: string;
  filename: string;
  rowCount: number;
  byteSize: number;
} {
  const lines: string[] = [];
  const generatedAt = new Date().toISOString();
  const dateStamp = generatedAt.slice(0, 10);

  // Report Header Metadata
  lines.push(toCsvRow(['T.E.A.R.S. CHANNEL — SUPER BOWL 2028 (LXII) AD PERFORMANCE & REVENUE REPORT']));
  lines.push(toCsvRow(['Broadcaster', 'T.E.A.R.S. Channel (tearschannel.online) · Owner: Jeanell Land']));
  lines.push(toCsvRow(['Generated (ISO)', generatedAt]));
  lines.push(toCsvRow(['Selected Scope', payload.scopeLabel]));
  lines.push(toCsvRow(['Active Timeframe', payload.timeframeLabel]));
  lines.push('');

  // Section 1: Executive Summary KPIs
  if (payload.sections.includeExecutiveSummary) {
    lines.push(toCsvRow(['SECTION 1: EXECUTIVE SUMMARY & REVENUE PROJECTION PARAMETERS']));
    lines.push(toCsvRow(['Metric', 'Value', 'Notes']));
    lines.push(toCsvRow(['Total Ad Impressions', payload.totals.impressions, 'Live tracker + Super Bowl 2028 campaign telemetry']));
    lines.push(toCsvRow(['Verified Ad Clicks', payload.totals.clicks, 'Splash CTAs, QR scans & Live Player clicks']));
    lines.push(toCsvRow(['Portfolio CTR (%)', `${payload.totals.ctr.toFixed(2)}%`, 'Weighted clicks / impressions']));
    lines.push(toCsvRow(['Committed Auction Bids (USD)', payload.totals.committedBids, 'Sum of active leading bids']));
    lines.push(toCsvRow(['Studio Base CPM (USD)', payload.baseCpm.toFixed(2), 'Synced with Studio Revenue Calculator']));
    lines.push(toCsvRow(['Super Bowl 2028 Event Multiplier', `${payload.sbPremiumMultiplier.toFixed(1)}x`, 'Live CTV championship event premium']));
    lines.push(toCsvRow(['Effective Super Bowl 2028 CPM (USD)', payload.effectiveCpm.toFixed(2), 'Base CPM x Event Multiplier']));
    lines.push(toCsvRow(['Ad Inventory Fill Rate (%)', `${payload.fillRatePct}%`, 'Sell-through assumption']));
    lines.push(toCsvRow(['Broadcast Audience Scale (%)', `${payload.audienceScalePct}%`, 'Impressions scaling factor']));
    lines.push(toCsvRow(['Projected Billable Impressions', payload.revenueProjection.billableImpressions, 'Reach x Scale x Fill Rate']));
    lines.push(toCsvRow(['Projected CPM Ad Earnings (USD)', payload.revenueProjection.projectedCpmEarnings, '(Billable Imp / 1000) x Effective CPM']));
    lines.push(
      toCsvRow([
        'Direct Auction Bid Guarantee (USD)',
        payload.revenueProjection.auctionGuarantee,
        payload.includeAuctionBids ? 'Included in total projection' : 'Excluded by configuration',
      ])
    );
    lines.push(toCsvRow(['Total Projected Super Bowl 2028 Revenue (USD)', payload.revenueProjection.totalProjectedRevenue, 'Combined projected broadcast ad earnings']));
    lines.push(toCsvRow(['Blended Effective eCPM (USD)', payload.revenueProjection.blendedEcpm.toFixed(2), 'Total projected earnings per 1,000 billable impressions']));
    lines.push('');
  }

  // Section 2: Package Performance + Per-Slot Revenue Projections
  if (payload.sections.includeSlotPerformance) {
    lines.push(toCsvRow(['SECTION 2: SUPER BOWL 2028 AD PACKAGE PERFORMANCE & SLOT REVENUE PROJECTIONS']));
    lines.push(
      toCsvRow([
        'Slot ID',
        'Super Bowl 2028 Ad Package',
        'Broadcast Placement',
        'Leading Bidder',
        'Active Bids',
        'Reserve Price (USD)',
        'Current Bid (USD)',
        'Logged Impressions',
        'Verified Clicks',
        'CTR (%)',
        'Est. CPC (USD)',
        'Projected Billable Impressions',
        'Projected CPM Earnings (USD)',
        'Total Projected Slot Revenue (USD)',
      ])
    );

    payload.slots.forEach((row) => {
      const estReach = parseSlotReachNumber(row.slot.estimatedReach) + row.liveDeltaImp * 12;
      const slotBillableImp = Math.round(
        estReach * (payload.audienceScalePct / 100) * (payload.fillRatePct / 100)
      );
      const slotCpmRev = Math.round((slotBillableImp / 1000) * payload.effectiveCpm);
      const slotAuctionRev = payload.includeAuctionBids ? row.slot.currentBid : 0;
      const slotTotalProj = slotCpmRev + slotAuctionRev;

      lines.push(
        toCsvRow([
          row.slot.id,
          row.slot.title,
          row.slot.placement,
          row.slot.leadingBidder,
          row.slot.bidCount,
          row.slot.reservePrice,
          row.slot.currentBid,
          row.impressions,
          row.clicks,
          row.ctr.toFixed(2),
          row.cpc.toFixed(2),
          slotBillableImp,
          slotCpmRev,
          slotTotalProj,
        ])
      );
    });
    lines.push('');
  }

  // Section 3: Time-Series Impressions & CTR Over Time
  if (payload.sections.includeTimeSeries) {
    lines.push(toCsvRow([`SECTION 3: IMPRESSIONS & CTR OVER TIME (${payload.timeframeLabel.toUpperCase()})`]));
    lines.push(
      toCsvRow([
        'Time Period / Broadcast Window',
        'Impressions',
        'Verified Clicks',
        'CTR (%)',
        'Estimated Sponsor Value (USD)',
      ])
    );
    payload.timeSeries.forEach((pt) => {
      lines.push(
        toCsvRow([
          pt.label,
          pt.impressions,
          pt.clicks,
          pt.ctr.toFixed(2),
          pt.estSponsorValue,
        ])
      );
    });
    lines.push('');
  }

  // Section 4: Broadcast Segment Revenue Projection Breakdown
  if (payload.sections.includeSegmentRevenue) {
    lines.push(toCsvRow(['SECTION 4: SUPER BOWL 2028 BROADCAST SEGMENT REVENUE PROJECTIONS']));
    lines.push(
      toCsvRow([
        'Broadcast Segment',
        'Projected Billable Impressions',
        'Effective CPM (USD)',
        'CPM Ad Earnings (USD)',
        'Direct Auction Allocation (USD)',
        'Total Projected Segment Earnings (USD)',
      ])
    );
    payload.revenueProjection.segmentRevenueData.forEach((seg) => {
      lines.push(
        toCsvRow([
          seg.segment,
          seg.impressions,
          payload.effectiveCpm.toFixed(2),
          seg.cpmRevenue,
          seg.directAuction,
          seg.total,
        ])
      );
    });
    lines.push(
      toCsvRow([
        'TOTAL SUPER BOWL 2028 BROADCAST',
        payload.revenueProjection.billableImpressions,
        payload.effectiveCpm.toFixed(2),
        payload.revenueProjection.projectedCpmEarnings,
        payload.revenueProjection.auctionGuarantee,
        payload.revenueProjection.totalProjectedRevenue,
      ])
    );
    lines.push('');
  }

  // Section 5: Optional Super Bowl 2028 Live Bid Ledger
  if (payload.sections.includeBidLedger && payload.bidLedger.length > 0) {
    lines.push(toCsvRow(['SECTION 5: SUPER BOWL 2028 AUCTION BID LEDGER']));
    lines.push(
      toCsvRow([
        'Timestamp (ISO)',
        'Slot Title',
        'Bidder Company',
        'Contact Email',
        'Bid Amount (USD)',
        'Attached Ad Creative',
        'Notes',
      ])
    );
    payload.bidLedger.forEach((bid) => {
      lines.push(
        toCsvRow([
          bid.timestamp,
          bid.slotTitle,
          bid.bidderCompany,
          bid.contactEmail,
          bid.amount,
          bid.adClipTitle,
          bid.note || '',
        ])
      );
    });
  }

  const csvContent = lines.join('\r\n');
  // UTF-8 BOM ensures Excel & Numbers open currency symbols and UTF-8 punctuation cleanly
  const blobBytes = new TextEncoder().encode(`\uFEFF${csvContent}`).length;
  const filename = `tears-superbowl-2028-ad-performance-report-${dateStamp}.csv`;

  return {
    csvContent,
    filename,
    rowCount: lines.filter((l) => l.trim().length > 0).length,
    byteSize: blobBytes,
  };
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
