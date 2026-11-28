import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Gavel,
  Trophy,
  X,
  ArrowRight,
  Volume2,
  VolumeX,
  CheckCheck,
  Sparkles,
} from 'lucide-react';
import {
  SuperBowlBidAlertPayload,
  loadSuperBowlAuctionState,
  placeSuperBowl2028Bid,
  playBidAlertChime,
} from '../utils/adSplashConfig';
import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from '../utils/brandMedia';

export interface ActiveBidToast {
  id: string;
  payload: SuperBowlBidAlertPayload;
  receivedAt: string;
  read: boolean;
}

const DEMO_ADVERTISERS = [
  { company: 'Great Lakes Mobility Group', email: 'media@glmobility.example', note: 'Super Bowl 2028 regional EV launch spot' },
  { company: 'Renaissance Financial Detroit', email: 'sponsors@renfin.example', note: 'Live pre-game & halftime commercial buy' },
  { company: 'Midwest Aero & Freight Logistics', email: 'ads@midwestaero.example', note: 'Nationwide driver fleet safety campaign' },
  { company: 'Woodward Prime Properties', email: 'marketing@woodwardprime.example', note: 'Commercial real estate Super Bowl spotlight' },
  { company: 'Motor City Solar & Grid', email: 'brand@mcsolar.example', note: 'Stream-start branded splash takeover' },
];

export function triggerSimulatedSuperBowl2028Bid(): { ok: boolean; error?: string } {
  const auction = loadSuperBowlAuctionState();
  if (!auction.slots.length) {
    return { ok: false, error: 'No Super Bowl 2028 slots available.' };
  }
  const slot = auction.slots[Math.floor(Math.random() * auction.slots.length)];
  const advertiser = DEMO_ADVERTISERS[Math.floor(Math.random() * DEMO_ADVERTISERS.length)];
  const multiplier = Math.random() > 0.65 ? 2 : 1;
  const nextAmount = slot.currentBid + slot.minIncrement * multiplier;

  const result = placeSuperBowl2028Bid({
    slotId: slot.id,
    bidderCompany: advertiser.company,
    contactEmail: advertiser.email,
    amount: nextAmount,
    adClipTitle: slot.isSplashEligible
      ? 'T.E.A.R.S. Channel Official Startup Splash & Station ID'
      : 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
    adClipUrl: slot.isSplashEligible ? TEARS_SPLASH_VIDEO_URL : STEARSAFE_AD_VIDEO_URL,
    note: advertiser.note,
    origin: 'simulated',
  });

  return { ok: result.ok, error: result.error };
}

interface SingleBidToastCardProps {
  toast: ActiveBidToast;
  durationMs: number;
  onDismiss: (id: string) => void;
  onInspectAuction: (id: string) => void;
}

const SingleBidToastCard: React.FC<SingleBidToastCardProps> = ({
  toast,
  durationMs,
  onDismiss,
  onInspectAuction,
}) => {
  const [isPaused, setIsPaused] = useState(false);
  const [remainingMs, setRemainingMs] = useState(durationMs);
  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    lastTickRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      if (!isPaused) {
        setRemainingMs((prev) => {
          const next = prev - delta;
          if (next <= 0) {
            window.clearInterval(timer);
            onDismiss(toast.id);
            return 0;
          }
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPaused, onDismiss, toast.id]);

  const { bid, previousBid, previousLeader, origin } = toast.payload;
  const deltaAmount = Math.max(0, bid.amount - previousBid);
  const pctRemaining = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));
  const timeLabel = new Date(bid.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="w-full sm:w-[390px] rounded-2xl bg-[#0b1324]/98 border border-amber-400/55 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-md overflow-hidden splash-anim-slide-reveal"
    >
      <div className="p-4 space-y-3">
        {/* Top Row: Event Label & Close */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold truncate">
                Super Bowl 2028 · New Bid Alert
              </div>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                {timeLabel} · {origin === 'cross-tab' ? 'Cross-Tab Live Sync' : 'Live Auction Desk'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss bid alert"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Core Bid Summary */}
        <div className="flex items-baseline justify-between gap-3 pt-1">
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">{bid.bidderCompany}</div>
            <div className="text-xs text-slate-300 truncate mt-0.5">{bid.slotTitle}</div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-lg font-black font-mono tabular-nums text-amber-400">
              ${bid.amount.toLocaleString()}
            </div>
            {deltaAmount > 0 && (
              <div className="text-[11px] font-mono tabular-nums text-emerald-400">
                +${deltaAmount.toLocaleString()} lead
              </div>
            )}
          </div>
        </div>

        {/* Secondary Metadata (Unboxed) */}
        <div className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/90 pt-2">
          <span className="text-slate-300">Outbid:</span> {previousLeader} (${previousBid.toLocaleString()})
          <span className="mx-1.5 text-slate-600">·</span>
          <span className="text-slate-300">Spot:</span> {bid.adClipTitle}
        </div>

        {/* Action Row */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onInspectAuction(toast.id)}
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Gavel className="w-3.5 h-3.5" />
            <span>View Bid Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      </div>

      {/* Auto-Dismiss Countdown Bar */}
      <div className="h-1 w-full bg-slate-900">
        <div
          className="h-full bg-amber-400 transition-all duration-100"
          style={{ width: `${pctRemaining}%` }}
        />
      </div>
    </div>
  );
};

interface SuperBowlBidToastStackProps {
  toasts: ActiveBidToast[];
  onDismiss: (id: string) => void;
  onInspectAuction: (id: string) => void;
}

export const SuperBowlBidToastStack: React.FC<SuperBowlBidToastStackProps> = ({
  toasts,
  onDismiss,
  onInspectAuction,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-20 right-4 sm:right-6 z-[70] flex flex-col gap-3 max-w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.slice(0, 4).map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <SingleBidToastCard
            toast={toast}
            durationMs={9000}
            onDismiss={onDismiss}
            onInspectAuction={onInspectAuction}
          />
        </div>
      ))}
    </div>
  );
};

interface SuperBowlBidAlertCenterProps {
  history: ActiveBidToast[];
  unreadCount: number;
  isOpen: boolean;
  toastsEnabled: boolean;
  soundEnabled: boolean;
  onToggleOpen: () => void;
  onToggleToastsEnabled: () => void;
  onToggleSoundEnabled: () => void;
  onMarkAllRead: () => void;
  onInspectAuction: () => void;
  onSimulateBid: () => void;
}

export const SuperBowlBidAlertCenter: React.FC<SuperBowlBidAlertCenterProps> = ({
  history,
  unreadCount,
  isOpen,
  toastsEnabled,
  soundEnabled,
  onToggleOpen,
  onToggleToastsEnabled,
  onToggleSoundEnabled,
  onMarkAllRead,
  onInspectAuction,
  onSimulateBid,
}) => {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        className={`relative p-2 rounded-lg transition-colors flex items-center gap-1.5 ${
          isOpen
            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
            : 'text-slate-300 hover:text-white hover:bg-slate-800 border border-transparent'
        }`}
        title="Super Bowl 2028 Real-Time Bid Alerts"
        aria-label="Super Bowl 2028 Bid Alerts"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 font-mono font-black text-[10px] tabular-nums flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-12 z-50 w-80 sm:w-96 rounded-2xl bg-[#0d1526] border border-slate-700 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>Super Bowl 2028 Bid Alerts</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Real-time admin toasts across Studio &amp; browser tabs
              </div>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark read</span>
              </button>
            )}
          </div>

          {/* Controls Strip */}
          <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-2 text-xs bg-slate-900/50">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleToastsEnabled}
                className={`font-semibold transition-colors whitespace-nowrap ${
                  toastsEnabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                Toasts: {toastsEnabled ? 'ON' : 'OFF'}
              </button>
              <span className="text-slate-700">·</span>
              <button
                type="button"
                onClick={() => {
                  onToggleSoundEnabled();
                  if (!soundEnabled) playBidAlertChime();
                }}
                className={`flex items-center gap-1 font-semibold transition-colors whitespace-nowrap ${
                  soundEnabled ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Chime</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSimulateBid}
              className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 font-semibold text-[11px] transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              title="Trigger a live Super Bowl 2028 incoming bid toast alert"
            >
              <Sparkles className="w-3 h-3" />
              <span>Test Bid Alert</span>
            </button>
          </div>

          {/* Recent Alerts List */}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80">
            {history.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-slate-400">
                  No new Super Bowl 2028 bids received during this admin session yet.
                </p>
                <p className="text-[11px] text-slate-500">
                  Place a bid in the Auction tab or click &quot;Test Bid Alert&quot; above to preview the real-time toast.
                </p>
              </div>
            ) : (
              history.slice(0, 12).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={onInspectAuction}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-900/90 transition-colors flex items-start justify-between gap-3 ${
                    item.read ? 'opacity-80' : 'bg-amber-400/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {item.payload.bid.bidderCompany}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {item.payload.bid.slotTitle}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-1 tabular-nums">
                      {new Date(item.payload.bid.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                      {' · '}
                      Previous: ${item.payload.previousBid.toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black font-mono tabular-nums text-amber-400">
                      ${item.payload.bid.amount.toLocaleString()}
                    </div>
                    <div className="text-[10px] font-mono text-emerald-400 tabular-nums">
                      +${Math.max(0, item.payload.bid.amount - item.payload.previousBid).toLocaleString()}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer Action */}
          <div className="p-3 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {history.length} alert{history.length === 1 ? '' : 's'} logged
            </span>
            <button
              type="button"
              onClick={onInspectAuction}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5" />
              <span>Open SB 2028 Auction</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
