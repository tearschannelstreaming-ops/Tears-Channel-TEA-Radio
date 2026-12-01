import highwaySafetyImg from '../assets/images/stearsafe_highway_safety_1795868756838.jpg';
import realEstateEscrowImg from '../assets/images/stearsafe_realestate_escrow_1795868757270.jpg';
import fleetAssetsImg from '../assets/images/stearsafe_fleet_assets_1795868757725.jpg';
import homePerimeterImg from '../assets/images/stearsafe_home_perimeter_1795868758264.jpg';
import estateVaultImg from '../assets/images/stearsafe_estate_vault_1795868761136.jpg';

export type StearSafeAccentKey = 'amber' | 'emerald' | 'sky' | 'gold' | 'slate';

export interface StearSafeAdSpot {
  id: string;
  spotNumber: string;
  slug: string;
  title: string;
  pillar: string;
  targetAudience: string;
  durationSeconds: number;
  imageUrl: string;
  accentHex: string;
  secondaryHex: string;
  audioKeyFreqs: [number, number, number, number];
  motionPreset: 'push-in' | 'pan-right' | 'pan-left' | 'zoom-out' | 'drift-up';
  scene1Kicker: string;
  scene1Headline: string;
  scene1Subline: string;
  scene2Kicker: string;
  scene2Headline: string;
  scene2Points: [string, string, string];
  scene3Headline: string;
  scene3Cta: string;
  scene3Url: string;
  voiceoverScript: string;
}

export const STEARSAFE_SPOTS_STORAGE_KEY = 'tears_stearsafe_5_spots_v1';

export const DEFAULT_STEARSAFE_AD_SPOTS: StearSafeAdSpot[] = [
  {
    id: 'stearsafe-ai-spot-01',
    spotNumber: '01',
    slug: 'highway-driver-safety',
    title: 'Highway & Personal Driver Shield',
    pillar: 'Personal & Commuter Safety',
    targetAudience: 'Daily Commuters, Families & Rideshare Drivers',
    durationSeconds: 15,
    imageUrl: highwaySafetyImg,
    accentHex: '#f59e0b',
    secondaryHex: '#fbbf24',
    audioKeyFreqs: [146.83, 220.0, 293.66, 369.99],
    motionPreset: 'push-in',
    scene1Kicker: 'Personal Mobility Protection',
    scene1Headline: 'Every Mile Leaves Zero Room for Guesswork.',
    scene1Subline: 'Wet lanes, blind spots, and sudden stops demand instant awareness.',
    scene2Kicker: 'How S.T.E.A.R.Safe Protects Your Life',
    scene2Headline: 'Real-Time Driver Shield & Rapid Dispatch',
    scene2Points: [
      'Instant roadside hazard & wet-pavement alerts',
      'Automated emergency response coordination',
      'Live T.E.A.R.adio corridor safety briefings',
    ],
    scene3Headline: 'Drive Certain. Arrive Safe.',
    scene3Cta: 'Activate Driver Protection Today',
    scene3Url: 'stearsafe.com',
    voiceoverScript:
      'Rain-slicked highways leave zero room for guesswork. S.T.E.A.R.Safe delivers real-time hazard warnings, roadside protection, and instant emergency dispatch on every commute. Drive certain and arrive safe at stearsafe.com.',
  },
  {
    id: 'stearsafe-ai-spot-02',
    spotNumber: '02',
    slug: 'real-estate-transaction-certainty',
    title: 'Real Estate & Land Transaction Certainty',
    pillar: 'Property & Escrow Security',
    targetAudience: 'Commercial Land Buyers, Sellers & Brokers',
    durationSeconds: 15,
    imageUrl: realEstateEscrowImg,
    accentHex: '#10b981',
    secondaryHex: '#34d399',
    audioKeyFreqs: [164.81, 246.94, 329.63, 415.3],
    motionPreset: 'pan-right',
    scene1Kicker: 'Commercial & Residential Closings',
    scene1Headline: 'High-Value Property Deals Demand Zero Doubt.',
    scene1Subline: 'Wire fraud, deed disputes, and unverified parties put millions at risk.',
    scene2Kicker: 'How S.T.E.A.R.Safe Secures Your Property',
    scene2Headline: 'Verified Escrow, Title & Identity Certainty',
    scene2Points: [
      'Biometric buyer & seller closing verification',
      'Tamper-proof title, deed & escrow milestones',
      'MLS Sync powered by All Your Needs Reality LLC',
    ],
    scene3Headline: 'Close Every Acre With Confidence.',
    scene3Cta: 'Verify Your Next Closing',
    scene3Url: 'stearsafe.com · MLS AC8E6C053',
    voiceoverScript:
      'High-value land and property deals leave no margin for error. S.T.E.A.R.Safe locks down escrow milestones, verifies every party biometrically, and protects commercial closings from wire fraud. Close with certainty at stearsafe.com.',
  },
  {
    id: 'stearsafe-ai-spot-03',
    spotNumber: '03',
    slug: 'fleet-cargo-asset-protection',
    title: 'Fleet, Vehicle & Commercial Cargo Shield',
    pillar: 'Commercial Asset Protection',
    targetAudience: 'Logistics Operators, Couriers & Business Owners',
    durationSeconds: 15,
    imageUrl: fleetAssetsImg,
    accentHex: '#38bdf8',
    secondaryHex: '#7dd3fc',
    audioKeyFreqs: [130.81, 196.0, 261.63, 329.63],
    motionPreset: 'pan-left',
    scene1Kicker: 'Enterprise Fleet Defense',
    scene1Headline: 'Your Fleet Is Your Business in Motion.',
    scene1Subline: 'One stolen vehicle or unmonitored cargo load halts revenue overnight.',
    scene2Kicker: 'How S.T.E.A.R.Safe Guards Business Assets',
    scene2Headline: '24/7 GPS Telemetry & Theft Lockdown',
    scene2Points: [
      'Live geofencing & unauthorized-movement alerts',
      'Verified cargo chain-of-custody checkpoints',
      'Driver safety scoring & instant recovery dispatch',
    ],
    scene3Headline: 'Protect Every Vehicle, Load & Margin.',
    scene3Cta: 'Enroll Your Commercial Fleet',
    scene3Url: 'stearsafe.com',
    voiceoverScript:
      'Your commercial fleet is your livelihood in motion. S.T.E.A.R.Safe guards every van and cargo load with 24/7 GPS geofencing, tamper alerts, and verified chain-of-custody tracking. Protect every mile at stearsafe.com.',
  },
  {
    id: 'stearsafe-ai-spot-04',
    spotNumber: '04',
    slug: 'home-perimeter-family-network',
    title: 'Home Perimeter & Family Safety Network',
    pillar: 'Residential & Family Shield',
    targetAudience: 'Homeowners, Parents & Neighborhood Communities',
    durationSeconds: 15,
    imageUrl: homePerimeterImg,
    accentHex: '#f59e0b',
    secondaryHex: '#fcd34d',
    audioKeyFreqs: [174.61, 261.63, 349.23, 440.0],
    motionPreset: 'zoom-out',
    scene1Kicker: 'Residential Peace of Mind',
    scene1Headline: 'True Security Begins at Your Front Door.',
    scene1Subline: 'Keep every entryway, driveway, and loved one accounted for day and night.',
    scene2Kicker: 'Ring Appstore + S.T.E.A.R.Safe Shield',
    scene2Headline: 'Live Ring Camera Alerts & Family Safe-Arrival',
    scene2Points: [
      'Real-time Ring doorbell & camera alerts inside S.T.E.A.R.Safe',
      'Instant person, vehicle & tamper escalation',
      'Connected TEARSAFE neighborhood group-watch',
    ],
    scene3Headline: 'Guard the People Who Matter Most.',
    scene3Cta: 'Add S.T.E.A.R.Safe on the Ring Appstore',
    scene3Url: 'stearsafe.com · Ring Appstore',
    voiceoverScript:
      'True peace of mind begins at your front door. Connect S.T.E.A.R.Safe through the Ring Appstore for instant doorbell, person, and tamper notifications synced straight to your family safety network at stearsafe.com.',
  },
  {
    id: 'stearsafe-ai-spot-05',
    spotNumber: '05',
    slug: 'digital-estate-vault-legacy',
    title: 'Digital Estate Vault & Legacy Protection',
    pillar: 'Identity, Deeds & Generational Wealth',
    targetAudience: 'Property Owners, Executives & Families Planning Estates',
    durationSeconds: 15,
    imageUrl: estateVaultImg,
    accentHex: '#eab308',
    secondaryHex: '#fde047',
    audioKeyFreqs: [196.0, 293.66, 392.0, 493.88],
    motionPreset: 'drift-up',
    scene1Kicker: 'Generational Asset Continuity',
    scene1Headline: 'A Lifetime of Work Deserves Permanent Armor.',
    scene1Subline: 'Protect property deeds, identity records, and estates from theft or loss.',
    scene2Kicker: 'How S.T.E.A.R.Safe Locks In Your Legacy',
    scene2Headline: 'Encrypted Deed Vault & Identity Defense',
    scene2Points: [
      'Tamper-evident storage for deeds, titles & policies',
      'Early alerts on unauthorized title or credit filings',
      'Verified multi-generational heir continuity access',
    ],
    scene3Headline: 'Safeguard Everything You Built.',
    scene3Cta: 'Open Your S.T.E.A.R.Safe Vault',
    scene3Url: 'stearsafe.com',
    voiceoverScript:
      'A lifetime of hard work deserves permanent protection. S.T.E.A.R.Safe secures your property deeds, insurance policies, and family identity records inside an encrypted continuity vault with real-time title monitoring. Safeguard your legacy at stearsafe.com.',
  },
];

export function loadStearSafeAdSpots(): StearSafeAdSpot[] {
  try {
    const raw = localStorage.getItem(STEARSAFE_SPOTS_STORAGE_KEY);
    if (!raw) return DEFAULT_STEARSAFE_AD_SPOTS;
    const saved = JSON.parse(raw) as Partial<StearSafeAdSpot>[];
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_STEARSAFE_AD_SPOTS;

    return DEFAULT_STEARSAFE_AD_SPOTS.map((defaultSpot) => {
      const override = saved.find((s) => s.id === defaultSpot.id);
      if (!override) return defaultSpot;
      return {
        ...defaultSpot,
        ...override,
        // Always keep current Vite-resolved image asset URL fresh
        imageUrl: defaultSpot.imageUrl,
        scene2Points:
          Array.isArray(override.scene2Points) && override.scene2Points.length === 3
            ? (override.scene2Points as [string, string, string])
            : defaultSpot.scene2Points,
      };
    });
  } catch {
    return DEFAULT_STEARSAFE_AD_SPOTS;
  }
}

export function saveStearSafeAdSpots(spots: StearSafeAdSpot[]): void {
  try {
    localStorage.setItem(STEARSAFE_SPOTS_STORAGE_KEY, JSON.stringify(spots));
  } catch {
    // ignore storage quota errors
  }
}
