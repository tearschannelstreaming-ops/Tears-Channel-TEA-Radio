import React, { useEffect, useState } from 'react';
import { AD_PACKAGES } from '../data/mockData';
import { AdPackage } from '../types';
import { Megaphone, CheckCircle2, ArrowRight, ShieldCheck, Film, Trophy, Gavel } from 'lucide-react';
import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from '../utils/brandMedia';
import {
  SUPERBOWL_2028_BIDS_STORAGE_KEY,
  SUPERBOWL_2028_BIDS_UPDATED_EVENT,
  SuperBowlAuctionState,
  loadSuperBowlAuctionState,
} from '../utils/adSplashConfig';

import { DEFAULT_STEARSAFE_AD_SPOTS } from '../data/stearsafeCampaignSpots';

interface AdvertisePortalProps {
  onOpenSuperBowlBidding?: () => void;
  onOpenStearSafeAds?: () => void;
}

export const AdvertisePortal: React.FC<AdvertisePortalProps> = ({
  onOpenSuperBowlBidding,
  onOpenStearSafeAds,
}) => {
  const [selectedPackage, setSelectedPackage] = useState<AdPackage>(AD_PACKAGES[1]);
  const [submitted, setSubmitted] = useState(false);
  const [auction, setAuction] = useState<SuperBowlAuctionState>(() => loadSuperBowlAuctionState());

  useEffect(() => {
    const sync = () => setAuction(loadSuperBowlAuctionState());
    const syncFromStorage = (e: StorageEvent) => {
      if (e.key === SUPERBOWL_2028_BIDS_STORAGE_KEY) sync();
    };
    window.addEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, sync);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const totalCommitted = auction.slots.reduce((sum, s) => sum + s.currentBid, 0);
  const totalBids = auction.slots.reduce((sum, s) => sum + s.bidCount, 0);
  const [formData, setFormData] = useState({
    businessName: '',
    contactName: '',
    email: '',
    phone: '',
    industry: 'Automotive & Logistics',
    adLength: '30 Seconds',
    notes: ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setTimeout(() => {
      setSubmitted(false);
      setFormData({
        businessName: '',
        contactName: '',
        email: '',
        phone: '',
        industry: 'Automotive & Logistics',
        adLength: '30 Seconds',
        notes: ''
      });
    }, 4000);
  };

  return (
    <div className="space-y-8">
      
      {/* Editorial Header */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-slate-900 via-[#1e1529] to-slate-900 border border-slate-800 shadow-xl">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-amber-400">
            <Megaphone className="w-4 h-4 text-amber-400" />
            <span>NATIONWIDE TELEVISION &amp; RADIO COMMERCIAL AIRTIME</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Broadcast Your Business on T.E.A.R.S. Channel &amp; Roku TV
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            Reach engaged viewers across smart TV streaming, mobile apps, and drivers tuning into T.E.A.R.adio across Detroit and nationwide. High-impact exposure for local businesses, commercial land developers, and innovative enterprises.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <span>Roku TV Verified Channel</span>
            <span>·</span>
            <span>T.E.A.R.adio Drive-Time Drops</span>
            <span>·</span>
            <span>Ad Desk: <a href="mailto:support@tearschannel.online" className="text-amber-400 hover:underline">support@tearschannel.online</a></span>
          </div>
        </div>
      </div>

      {/* Super Bowl 2028 Official Coverage — Live Ad Space Bidding Showcase */}
      <div className="p-6 sm:p-7 rounded-2xl bg-gradient-to-br from-slate-950 via-[#1b160c] to-slate-950 border border-amber-500/40 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-400 font-semibold">
              <Trophy className="w-4 h-4 shrink-0" />
              <span>T.E.A.R.S. Channel Official Super Bowl 2028 Coverage · Live Ad Auction</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Bid Now for Super Bowl 2028 Stream Splash &amp; Broadcast Ad Space
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Reserve prime commercial inventory for T.E.A.R.S. Channel&apos;s nationwide Super Bowl 2028 (LXII) coverage — including Stream Initialization Splash Takeovers, Halftime 60s Headline spots, and TEARSAFE Group-Watch QR placements.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 shrink-0">
            <div className="text-left sm:text-right">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Live Committed Pool</div>
              <div className="text-2xl font-black font-mono tabular-nums text-amber-400">
                ${totalCommitted.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                {auction.slots.length} Packages · {totalBids} Active Bids
              </div>
            </div>

            {onOpenSuperBowlBidding && (
              <button
                type="button"
                onClick={onOpenSuperBowlBidding}
                className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 shadow-lg cursor-pointer"
              >
                <Gavel className="w-4 h-4" />
                <span>Enter Live Bid Floor</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-amber-500/20">
          {auction.slots.slice(0, 3).map((slot) => (
            <div
              key={slot.id}
              className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="text-xs font-bold text-white leading-snug">{slot.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{slot.format}</div>
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-800/80">
                <span className="text-[11px] text-slate-400 truncate">
                  Leader: <strong className="text-slate-200">{slot.leadingBidder}</strong>
                </span>
                <span className="text-sm font-black font-mono tabular-nums text-amber-400 shrink-0">
                  ${slot.currentBid.toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Featured Official Commercial & Channel Splash Video Reels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col">
          <div className="aspect-video w-full bg-black">
            <video
              src={STEARSAFE_AD_VIDEO_URL}
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain bg-black"
            />
          </div>
          <div className="p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-amber-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Official Commercial Spot · S.T.E.A.R.Safe</span>
              </span>
              <span className="font-mono tabular-nums text-slate-400">01:47 · HD MP4</span>
            </div>
            <h3 className="text-base font-bold text-white">
              S.T.E.A.R.Safe — The Standard of Transaction Certainty
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Dual-beneficiary biometric verification, ATM &amp; merchant liability protection, medical courier chain-of-custody, and global fleet synchronization powered by <span className="text-cyan-300 font-mono">stearsafe.com</span>.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col">
          <div className="aspect-video w-full bg-white">
            <video
              src={TEARS_SPLASH_VIDEO_URL}
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain bg-white"
            />
          </div>
          <div className="p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5" />
                <span>Official Network Splash &amp; Station ID</span>
              </span>
              <span className="font-mono tabular-nums text-slate-400">00:10 · HD MP4</span>
            </div>
            <h3 className="text-base font-bold text-white">
              T.E.A.R.S. Channel — Welcome to the Experience
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Startup broadcast opener and linear station bumper airing across Roku TV, web PWA, and mobile apps at <span className="text-amber-300 font-mono">tearschannel.online</span>.
            </p>
          </div>
        </div>
      </div>

      {/* S.T.E.A.R.Safe 5-Spot Commercial Series: 5 Ways to Secure Your Life & Assets */}
      <div className="p-6 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs font-mono text-amber-400">
              S.T.E.A.R.Safe Broadcast Commercial Series · 5 HD Video Spots
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              Five Ways to Secure Your Life and Assets
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Play, customize scripts, download HD WebM video files, and deploy all five 15-second S.T.E.A.R.Safe commercials directly into T.E.A.R.S. Channel broadcast rotation and Ad Splash overlays.
            </p>
          </div>
          {onOpenStearSafeAds && (
            <button
              type="button"
              onClick={onOpenStearSafeAds}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>Open 5-Video Ad Studio</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {DEFAULT_STEARSAFE_AD_SPOTS.map((spot) => (
            <button
              key={spot.id}
              type="button"
              onClick={() => onOpenStearSafeAds?.()}
              className="text-left rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-400/60 overflow-hidden transition-colors group flex flex-col"
            >
              <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                <img
                  src={spot.imageUrl}
                  alt={spot.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-white">
                  <span className="text-amber-300 font-bold">Spot {spot.spotNumber}</span>
                  <span>0:15 HD</span>
                </div>
              </div>
              <div className="p-3 space-y-1 flex-1">
                <div className="text-xs font-bold text-white leading-snug group-hover:text-amber-300 transition-colors">
                  {spot.title}
                </div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  {spot.pillar}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Package Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {AD_PACKAGES.map(pkg => {
          const isSelected = selectedPackage.id === pkg.id;
          return (
            <div
              key={pkg.id}
              onClick={() => setSelectedPackage(pkg)}
              className={`p-6 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between relative ${
                isSelected
                  ? 'bg-gradient-to-b from-slate-900 via-slate-900/90 to-amber-950/20 border-amber-400 shadow-xl ring-1 ring-amber-400/40'
                  : 'bg-slate-900/50 border-slate-800 hover:border-slate-700 hover:bg-slate-900/70'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-amber-400 font-semibold">{pkg.duration}</span>
                  {isSelected && (
                    <span className="text-[10px] font-mono uppercase bg-amber-400 text-black px-2 py-0.5 rounded font-bold">
                      Selected
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-bold text-white tracking-tight">{pkg.name}</h3>
                
                <div className="text-2xl font-black text-amber-400 font-mono">
                  {pkg.priceEst}
                </div>

                <p className="text-slate-300 text-xs leading-relaxed">{pkg.description}</p>

                <div className="pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">Included Distribution:</div>
                  {pkg.platforms.map((plt, idx) => (
                    <div key={idx} className="text-xs text-slate-300 flex items-center gap-2">
                      <span className="text-amber-400 text-xs">✓</span>
                      <span>{plt}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800/80 text-[11px] text-slate-400">
                <span className="text-slate-500">Best for: </span>
                <span className="text-slate-300 font-medium">{pkg.bestFor}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Booking / Inquiry Form */}
      <div className="p-6 sm:p-8 rounded-2xl bg-slate-900/70 border border-slate-800 shadow-xl">
        <div className="max-w-2xl mb-6">
          <h3 className="text-xl font-bold text-white">Book Airtime / Schedule Rate Consultation</h3>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Currently configuring: <strong className="text-amber-400">{selectedPackage.name}</strong> ({selectedPackage.duration} · {selectedPackage.priceEst})
          </p>
        </div>

        {submitted ? (
          <div className="py-8 text-center space-y-3 bg-amber-400/5 rounded-xl border border-amber-400/20 p-6">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h4 className="text-lg font-bold text-white">Commercial Request Received</h4>
            <p className="text-slate-300 text-sm max-w-md mx-auto">
              Our broadcast advertising department will review your campaign details and contact you within 24 business hours to confirm airtime slots and video asset specs.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Business / Organization Name *
                </label>
                <input
                  required
                  type="text"
                  value={formData.businessName}
                  onChange={e => setFormData({ ...formData, businessName: e.target.value })}
                  placeholder="e.g. Motor City Logistics Inc."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Contact Person *
                </label>
                <input
                  required
                  type="text"
                  value={formData.contactName}
                  onChange={e => setFormData({ ...formData, contactName: e.target.value })}
                  placeholder="e.g. Jeanell Land"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Email Address *
                </label>
                <input
                  required
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  placeholder="marketing@company.com"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Phone Number *
                </label>
                <input
                  required
                  type="tel"
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="(313) 555-0144"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Industry / Category
                </label>
                <select
                  value={formData.industry}
                  onChange={e => setFormData({ ...formData, industry: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option>Automotive &amp; Logistics</option>
                  <option>Real Estate &amp; Land Development</option>
                  <option>Legal &amp; Professional Practice</option>
                  <option>Restaurant &amp; Hospitality</option>
                  <option>Health &amp; Medical Clinic</option>
                  <option>Entertainment &amp; Media</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Spot Length Preference
                </label>
                <select
                  value={formData.adLength}
                  onChange={e => setFormData({ ...formData, adLength: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option>15 Seconds (Quick Billboard)</option>
                  <option>30 Seconds (Standard TV Commercial)</option>
                  <option>60 Seconds (Full Feature Spot)</option>
                  <option>Dedicated Video Interview Feature</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Campaign Goals &amp; Airtime Window (Optional)
              </label>
              <textarea
                rows={2}
                value={formData.notes}
                onChange={e => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Target launch date, audience goals, or existing video asset links..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="pt-2 flex items-center justify-end">
              <button
                type="submit"
                className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs rounded-lg transition-colors flex items-center gap-2 shadow-md shadow-amber-400/20"
              >
                <span>Request Airtime Schedule</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>

    </div>
  );
};
