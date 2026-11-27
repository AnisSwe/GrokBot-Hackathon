import {
  AnalystDisposition,
  AuditLogEntry,
  EvaluatedTransaction,
  HourlyBucket,
  MerchantCategory,
  RawTransaction,
  RuleEngineConfig,
  SeverityLevel,
  SignalTrigger,
  SystemDecision,
} from '../types/fraud';

export const DEFAULT_RULE_CONFIG: RuleEngineConfig = {
  zScoreThreshold: 2.5,
  velocity1hLimit: 4,
  travelSpeedLimitKmh: 850,
  highValueCnpUsd: 2500,
  reviewCutoff: 40,
  criticalCutoff: 70,
  weights: {
    amountZScore: 30,
    velocityBurst: 22,
    geoImpossibleTravel: 28,
    deviceIdentityDrift: 18,
    highRiskRail: 14,
  },
};

const HIGH_RISK_CATEGORIES: Record<MerchantCategory, number> = {
  'Crypto Exchange': 1.0,
  'Wire Transfer': 0.85,
  'Digital Goods': 0.65,
  'Cross-Border ACH': 0.6,
  'Travel & Airline': 0.35,
  'Cloud Infrastructure': 0.25,
  'Retail POS': 0.1,
};

export function evaluateTransaction(
  raw: RawTransaction,
  config: RuleEngineConfig,
  existingDisposition?: AnalystDisposition,
  existingAuditTrail?: AuditLogEntry[]
): EvaluatedTransaction {
  const safeStd = Math.max(raw.baselineStdDev, 50);
  const zScore = Number(((raw.amount - raw.baselineMean) / safeStd).toFixed(2));
  const travelSpeedKmh =
    raw.timeDeltaHours > 0.05 && raw.distanceKm > 0
      ? Math.round(raw.distanceKm / raw.timeDeltaHours)
      : 0;

  const signals: SignalTrigger[] = [];

  // 1. Amount Z-Score Anomaly
  const zExcess = Math.max(0, zScore - config.zScoreThreshold);
  const zTriggered = zScore >= config.zScoreThreshold;
  const zPoints = zTriggered
    ? Math.min(config.weights.amountZScore, Math.round((0.45 + Math.min(zExcess, 3.5) / 3.5 * 0.55) * config.weights.amountZScore))
    : zScore > config.zScoreThreshold * 0.7
      ? Math.round(config.weights.amountZScore * 0.15)
      : 0;

  signals.push({
    key: 'amount_zscore',
    label: 'Amount Z-Score Deviation',
    triggered: zTriggered,
    points: zPoints,
    maxPoints: config.weights.amountZScore,
    metricValue: `${zScore >= 0 ? '+' : ''}${zScore.toFixed(2)}σ`,
    rationale: zTriggered
      ? `$${raw.amount.toLocaleString()} exceeds account mean ($${raw.baselineMean.toLocaleString()}) by ${zScore.toFixed(2)}σ (limit ${config.zScoreThreshold}σ).`
      : `Within normal spend envelope (${zScore.toFixed(2)}σ vs ${config.zScoreThreshold}σ threshold).`,
  });

  // 2. Velocity Burst
  const velTriggered = raw.velocity1h >= config.velocity1hLimit;
  const velExcess = Math.max(0, raw.velocity1h - config.velocity1hLimit);
  const velPoints = velTriggered
    ? Math.min(config.weights.velocityBurst, Math.round((0.55 + Math.min(velExcess, 5) / 5 * 0.45) * config.weights.velocityBurst))
    : raw.velocity1h === config.velocity1hLimit - 1
      ? Math.round(config.weights.velocityBurst * 0.2)
      : 0;

  signals.push({
    key: 'velocity_burst',
    label: '60-Min Velocity Burst',
    triggered: velTriggered,
    points: velPoints,
    maxPoints: config.weights.velocityBurst,
    metricValue: `${raw.velocity1h} txns/hr`,
    rationale: velTriggered
      ? `${raw.velocity1h} authorizations in 60 minutes breaches cap of ${config.velocity1hLimit}/hr.`
      : `Nominal cadence (${raw.velocity1h} txns/hr vs cap ${config.velocity1hLimit}/hr).`,
  });

  // 3. Geo-Impossible Travel / Cross-Border Jump
  const geoImpossible = travelSpeedKmh > config.travelSpeedLimitKmh && raw.distanceKm > 250;
  const countryMismatch = raw.country !== raw.expectedCountry && raw.binCountry !== raw.country;
  const geoTriggered = geoImpossible || (countryMismatch && raw.amount >= config.highValueCnpUsd * 0.6);
  const geoPoints = geoImpossible
    ? config.weights.geoImpossibleTravel
    : countryMismatch
      ? Math.round(config.weights.geoImpossibleTravel * 0.55)
      : 0;

  signals.push({
    key: 'geo_impossible_travel',
    label: 'Geo-Velocity & Corridor',
    triggered: geoTriggered,
    points: geoPoints,
    maxPoints: config.weights.geoImpossibleTravel,
    metricValue: geoImpossible
      ? `${travelSpeedKmh.toLocaleString()} km/h`
      : `${raw.country} (${raw.distanceKm.toLocaleString()} km)`,
    rationale: geoImpossible
      ? `${raw.distanceKm.toLocaleString()} km shift from ${raw.expectedCountry} to ${raw.country} in ${raw.timeDeltaHours.toFixed(1)}h (${travelSpeedKmh.toLocaleString()} km/h).`
      : countryMismatch
        ? `IP country (${raw.country}) diverges from home country (${raw.expectedCountry}) and card BIN (${raw.binCountry}).`
        : `Consistent geolocation within ${raw.country}.`,
  });

  // 4. Device & Identity Drift
  const deviceTriggered = !raw.isKnownDevice && (!raw.cardPresent || raw.amount >= config.highValueCnpUsd);
  const devicePoints = !raw.isKnownDevice
    ? !raw.cardPresent && raw.amount >= config.highValueCnpUsd
      ? config.weights.deviceIdentityDrift
      : Math.round(config.weights.deviceIdentityDrift * 0.6)
    : 0;

  signals.push({
    key: 'device_identity_drift',
    label: 'Device Fingerprint Drift',
    triggered: deviceTriggered,
    points: devicePoints,
    maxPoints: config.weights.deviceIdentityDrift,
    metricValue: raw.isKnownDevice ? 'Trusted Device' : 'Unseen Device',
    rationale: !raw.isKnownDevice
      ? `New fingerprint ${raw.deviceId} on ${raw.cardPresent ? 'POS' : 'card-not-present'} event ($${raw.amount.toLocaleString()}).`
      : `Verified fingerprint ${raw.deviceId}.`,
  });

  // 5. High-Risk Settlement Rail
  const railFactor = HIGH_RISK_CATEGORIES[raw.merchantCategory] ?? 0.2;
  const railTriggered = railFactor >= 0.6 && raw.amount >= config.highValueCnpUsd;
  const railPoints = railTriggered
    ? Math.round(config.weights.highRiskRail * railFactor)
    : railFactor >= 0.6
      ? Math.round(config.weights.highRiskRail * 0.35)
      : 0;

  signals.push({
    key: 'high_risk_rail',
    label: 'Settlement Rail Exposure',
    triggered: railTriggered,
    points: railPoints,
    maxPoints: config.weights.highRiskRail,
    metricValue: raw.merchantCategory,
    rationale: railTriggered
      ? `Irreversible/high-chargeback rail (${raw.merchantCategory}) with high CNP value.`
      : `Standard merchant category exposure (${raw.merchantCategory}).`,
  });

  const rawSum = signals.reduce((acc, s) => acc + s.points, 0);
  const riskScore = Math.max(1, Math.min(99, Math.round(rawSum)));

  let severity: SeverityLevel = 'nominal';
  let systemDecision: SystemDecision = 'cleared';

  if (riskScore >= config.criticalCutoff) {
    severity = 'critical';
    systemDecision = 'blocked';
  } else if (riskScore >= config.reviewCutoff) {
    severity = 'elevated';
    systemDecision = 'review';
  }

  const topSignal = [...signals].sort((a, b) => b.points - a.points)[0];
  const primaryTrigger =
    topSignal && topSignal.points > 0
      ? `${topSignal.label} (${topSignal.metricValue})`
      : 'Baseline nominal';

  let analystDisposition: AnalystDisposition = existingDisposition ?? 'pending';
  if (!existingDisposition) {
    analystDisposition = systemDecision === 'cleared' ? 'approved' : 'pending';
  }

  const auditTrail: AuditLogEntry[] = existingAuditTrail ?? [
    {
      id: `AUD-${raw.id}`,
      timestamp: raw.timestamp,
      actor: 'Sentinel Rule Engine',
      action:
        systemDecision === 'blocked'
          ? 'Auto-Blocked & Queued'
          : systemDecision === 'review'
            ? 'Flagged for Review'
            : 'Auto-Cleared',
      note: `Composite risk score ${riskScore}/100 · ${primaryTrigger}`,
    },
  ];

  return {
    ...raw,
    zScore,
    travelSpeedKmh,
    riskScore,
    severity,
    systemDecision,
    analystDisposition,
    signals,
    primaryTrigger,
    auditTrail,
  };
}

export function buildHourlyBuckets(transactions: EvaluatedTransaction[]): HourlyBucket[] {
  const now = Date.now();
  const buckets: HourlyBucket[] = [];

  for (let i = 23; i >= 0; i--) {
    const slotEnd = now - i * 3600_000;
    const slotStart = slotEnd - 3600_000;
    const d = new Date(slotEnd);
    const hourLabel = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

    const inSlot = transactions.filter((tx) => {
      const t = new Date(tx.timestamp).getTime();
      return t > slotStart && t <= slotEnd;
    });

    buckets.push({
      hourLabel,
      totalCount: inSlot.length,
      flaggedCount: inSlot.filter((t) => t.riskScore >= 40).length,
      criticalCount: inSlot.filter((t) => t.riskScore >= 70).length,
      totalVolumeUsd: inSlot.reduce((s, t) => s + t.amount, 0),
      maxRiskScore: inSlot.reduce((max, t) => Math.max(max, t.riskScore), 0),
    });
  }

  return buckets;
}

const ACCOUNTS = [
  { id: 'ACC-4409', name: 'Meridian Logistics Ltd', mean: 1180, std: 420, home: 'US', city: 'Chicago' },
  { id: 'ACC-7821', name: 'Clara Lindqvist', mean: 340, std: 140, home: 'SE', city: 'Stockholm' },
  { id: 'ACC-1953', name: 'Northstar BioLabs', mean: 2450, std: 890, home: 'DE', city: 'Munich' },
  { id: 'ACC-6204', name: 'David Kowalski', mean: 210, std: 95, home: 'GB', city: 'London' },
  { id: 'ACC-3318', name: 'Kestrel Maritime', mean: 3100, std: 1150, home: 'SG', city: 'Singapore' },
  { id: 'ACC-9045', name: 'Hannah Morales', mean: 490, std: 180, home: 'CA', city: 'Toronto' },
  { id: 'ACC-5180', name: 'Vanguard Retail Group', mean: 1650, std: 620, home: 'US', city: 'Austin' },
  { id: 'ACC-8412', name: 'Kenji Takahashi', mean: 560, std: 210, home: 'JP', city: 'Tokyo' },
];

const NORMAL_MERCHANTS: Array<{ name: string; cat: MerchantCategory }> = [
  { name: 'AWS EMEA SARL', cat: 'Cloud Infrastructure' },
  { name: 'Delta Air Lines', cat: 'Travel & Airline' },
  { name: 'Whole Foods Market', cat: 'Retail POS' },
  { name: 'Stripe Settlement', cat: 'Cross-Border ACH' },
  { name: 'Cloudflare Enterprise', cat: 'Cloud Infrastructure' },
  { name: 'Lufthansa Corporate', cat: 'Travel & Airline' },
  { name: 'Apple Store #214', cat: 'Retail POS' },
  { name: 'Adobe Creative Cloud', cat: 'Digital Goods' },
];

const ANOMALY_MERCHANTS: Array<{ name: string; cat: MerchantCategory; country: string; city: string; ip: string }> = [
  { name: 'BitVault OTC Desk', cat: 'Crypto Exchange', country: 'CY', city: 'Limassol', ip: '185.220.101.44' },
  { name: 'EuroClear Wire #88', cat: 'Wire Transfer', country: 'RO', city: 'Bucharest', ip: '91.214.124.78' },
  { name: 'Apex Digital Keys', cat: 'Digital Goods', country: 'RU', city: 'Moscow', ip: '45.155.205.91' },
  { name: 'SwiftBridge Offshore', cat: 'Wire Transfer', country: 'PA', city: 'Panama City', ip: '190.14.37.209' },
  { name: 'Nexus Coin Liquidity', cat: 'Crypto Exchange', country: 'HK', city: 'Hong Kong', ip: '103.84.222.17' },
];

function seededOffsetMinutes(idx: number): number {
  // Spread across 24h cleanly
  return Math.round((idx / 48) * 1400 + (idx % 3) * 7);
}

export function generateInitialTransactions(config: RuleEngineConfig = DEFAULT_RULE_CONFIG): EvaluatedTransaction[] {
  const now = Date.now();
  const raws: RawTransaction[] = [];

  // Shared fraud ring artifacts so entity correlation works visibly
  const RING_DEVICE = 'DEV-9F4A-X02';
  const RING_IP = '185.220.101.44';

  const scriptedCritical: RawTransaction[] = [
    {
      id: 'TXN-904821',
      timestamp: new Date(now - 9 * 60_000).toISOString(),
      accountId: 'ACC-3318',
      accountHolder: 'Kestrel Maritime',
      merchant: 'BitVault OTC Desk',
      merchantCategory: 'Crypto Exchange',
      amount: 19450,
      currency: 'USD',
      baselineMean: 3100,
      baselineStdDev: 1150,
      ipAddress: RING_IP,
      country: 'CY',
      city: 'Limassol',
      expectedCountry: 'SG',
      distanceKm: 8240,
      timeDeltaHours: 0.7,
      deviceId: RING_DEVICE,
      isKnownDevice: false,
      velocity1h: 7,
      cardPresent: false,
      binCountry: 'SG',
    },
    {
      id: 'TXN-904798',
      timestamp: new Date(now - 28 * 60_000).toISOString(),
      accountId: 'ACC-7821',
      accountHolder: 'Clara Lindqvist',
      merchant: 'EuroClear Wire #88',
      merchantCategory: 'Wire Transfer',
      amount: 4820,
      currency: 'USD',
      baselineMean: 340,
      baselineStdDev: 140,
      ipAddress: RING_IP,
      country: 'RO',
      city: 'Bucharest',
      expectedCountry: 'SE',
      distanceKm: 1745,
      timeDeltaHours: 0.4,
      deviceId: RING_DEVICE,
      isKnownDevice: false,
      velocity1h: 6,
      cardPresent: false,
      binCountry: 'SE',
    },
    {
      id: 'TXN-904765',
      timestamp: new Date(now - 74 * 60_000).toISOString(),
      accountId: 'ACC-4409',
      accountHolder: 'Meridian Logistics Ltd',
      merchant: 'SwiftBridge Offshore',
      merchantCategory: 'Wire Transfer',
      amount: 14820,
      currency: 'USD',
      baselineMean: 1180,
      baselineStdDev: 420,
      ipAddress: '190.14.37.209',
      country: 'PA',
      city: 'Panama City',
      expectedCountry: 'US',
      distanceKm: 3740,
      timeDeltaHours: 1.2,
      deviceId: 'DEV-3C11-M99',
      isKnownDevice: false,
      velocity1h: 5,
      cardPresent: false,
      binCountry: 'US',
    },
    {
      id: 'TXN-904712',
      timestamp: new Date(now - 142 * 60_000).toISOString(),
      accountId: 'ACC-6204',
      accountHolder: 'David Kowalski',
      merchant: 'Apex Digital Keys',
      merchantCategory: 'Digital Goods',
      amount: 2680,
      currency: 'USD',
      baselineMean: 210,
      baselineStdDev: 95,
      ipAddress: '45.155.205.91',
      country: 'RU',
      city: 'Moscow',
      expectedCountry: 'GB',
      distanceKm: 2500,
      timeDeltaHours: 0.9,
      deviceId: 'DEV-7B20-K12',
      isKnownDevice: false,
      velocity1h: 8,
      cardPresent: false,
      binCountry: 'GB',
    },
    {
      id: 'TXN-904640',
      timestamp: new Date(now - 230 * 60_000).toISOString(),
      accountId: 'ACC-9045',
      accountHolder: 'Hannah Morales',
      merchant: 'Nexus Coin Liquidity',
      merchantCategory: 'Crypto Exchange',
      amount: 3420,
      currency: 'USD',
      baselineMean: 490,
      baselineStdDev: 180,
      ipAddress: '103.84.222.17',
      country: 'HK',
      city: 'Hong Kong',
      expectedCountry: 'CA',
      distanceKm: 12550,
      timeDeltaHours: 1.8,
      deviceId: RING_DEVICE,
      isKnownDevice: false,
      velocity1h: 4,
      cardPresent: false,
      binCountry: 'CA',
    },
  ];

  const scriptedElevated: RawTransaction[] = [
    {
      id: 'TXN-904780',
      timestamp: new Date(now - 45 * 60_000).toISOString(),
      accountId: 'ACC-1953',
      accountHolder: 'Northstar BioLabs',
      merchant: 'AWS EMEA SARL',
      merchantCategory: 'Cloud Infrastructure',
      amount: 6490,
      currency: 'USD',
      baselineMean: 2450,
      baselineStdDev: 890,
      ipAddress: '84.19.44.102',
      country: 'DE',
      city: 'Munich',
      expectedCountry: 'DE',
      distanceKm: 12,
      timeDeltaHours: 4.5,
      deviceId: 'DEV-NB-011',
      isKnownDevice: false,
      velocity1h: 5,
      cardPresent: false,
      binCountry: 'DE',
    },
    {
      id: 'TXN-904733',
      timestamp: new Date(now - 115 * 60_000).toISOString(),
      accountId: 'ACC-5180',
      accountHolder: 'Vanguard Retail Group',
      merchant: 'Stripe Settlement',
      merchantCategory: 'Cross-Border ACH',
      amount: 4210,
      currency: 'USD',
      baselineMean: 1650,
      baselineStdDev: 620,
      ipAddress: '198.51.100.77',
      country: 'GB',
      city: 'London',
      expectedCountry: 'US',
      distanceKm: 6350,
      timeDeltaHours: 14.0,
      deviceId: 'DEV-VRG-802',
      isKnownDevice: true,
      velocity1h: 4,
      cardPresent: false,
      binCountry: 'US',
    },
    {
      id: 'TXN-904688',
      timestamp: new Date(now - 190 * 60_000).toISOString(),
      accountId: 'ACC-8412',
      accountHolder: 'Kenji Takahashi',
      merchant: 'BitVault OTC Desk',
      merchantCategory: 'Crypto Exchange',
      amount: 1480,
      currency: 'USD',
      baselineMean: 560,
      baselineStdDev: 210,
      ipAddress: '133.242.18.90',
      country: 'JP',
      city: 'Tokyo',
      expectedCountry: 'JP',
      distanceKm: 18,
      timeDeltaHours: 3.2,
      deviceId: 'DEV-KT-004',
      isKnownDevice: false,
      velocity1h: 3,
      cardPresent: false,
      binCountry: 'JP',
    },
    {
      id: 'TXN-904590',
      timestamp: new Date(now - 310 * 60_000).toISOString(),
      accountId: 'ACC-4409',
      accountHolder: 'Meridian Logistics Ltd',
      merchant: 'Delta Air Lines',
      merchantCategory: 'Travel & Airline',
      amount: 2940,
      currency: 'USD',
      baselineMean: 1180,
      baselineStdDev: 420,
      ipAddress: '64.233.160.12',
      country: 'US',
      city: 'New York',
      expectedCountry: 'US',
      distanceKm: 1140,
      timeDeltaHours: 2.5,
      deviceId: 'DEV-ML-001',
      isKnownDevice: true,
      velocity1h: 5,
      cardPresent: false,
      binCountry: 'US',
    },
  ];

  raws.push(...scriptedCritical, ...scriptedElevated);

  // Fill remaining 39 baseline nominal & occasional borderline transactions across 24h
  for (let i = 0; i < 39; i++) {
    const acc = ACCOUNTS[i % ACCOUNTS.length];
    const merch = NORMAL_MERCHANTS[i % NORMAL_MERCHANTS.length];
    const minsAgo = seededOffsetMinutes(i + 4);
    const jitter = ((i * 37) % 100) / 100 - 0.5;
    const amount = Math.max(24, Math.round(acc.mean + jitter * acc.std * 1.4));
    const isOccasionalAnomaly = i === 14 || i === 29;
    const anomMerch = ANOMALY_MERCHANTS[i % ANOMALY_MERCHANTS.length];

    raws.push({
      id: `TXN-${904500 - i * 11}`,
      timestamp: new Date(now - minsAgo * 60_000).toISOString(),
      accountId: acc.id,
      accountHolder: acc.name,
      merchant: isOccasionalAnomaly ? anomMerch.name : merch.name,
      merchantCategory: isOccasionalAnomaly ? anomMerch.cat : merch.cat,
      amount: isOccasionalAnomaly ? Math.round(acc.mean + acc.std * 4.2) : amount,
      currency: 'USD',
      baselineMean: acc.mean,
      baselineStdDev: acc.std,
      ipAddress: isOccasionalAnomaly ? anomMerch.ip : `172.16.${(i * 7) % 240}.${10 + i}`,
      country: isOccasionalAnomaly ? anomMerch.country : acc.home,
      city: isOccasionalAnomaly ? anomMerch.city : acc.city,
      expectedCountry: acc.home,
      distanceKm: isOccasionalAnomaly ? 4800 : (i % 6) * 8,
      timeDeltaHours: isOccasionalAnomaly ? 1.1 : 6.0 + (i % 5),
      deviceId: isOccasionalAnomaly ? `DEV-UNK-${910 + i}` : `DEV-${acc.id.slice(4)}-01`,
      isKnownDevice: !isOccasionalAnomaly,
      velocity1h: isOccasionalAnomaly ? 5 : 1 + (i % 2),
      cardPresent: !isOccasionalAnomaly && merch.cat === 'Retail POS',
      binCountry: acc.home,
    });
  }

  return raws
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .map((raw, idx) => {
      // Pre-mark 2 older alerts as already resolved by analyst for realism
      if (raw.id === 'TXN-904640') {
        return evaluateTransaction(raw, config, 'blocked', [
          {
            id: `AUD-${raw.id}-1`,
            timestamp: raw.timestamp,
            actor: 'Sentinel Rule Engine',
            action: 'Auto-Blocked & Queued',
            note: 'Matched shared fraud ring device DEV-9F4A-X02 with impossible travel.',
          },
          {
            id: `AUD-${raw.id}-2`,
            timestamp: new Date(new Date(raw.timestamp).getTime() + 18 * 60_000).toISOString(),
            actor: 'Elena Vance',
            action: 'Confirmed Block',
            note: 'Cardholder confirmed no travel to Hong Kong; credentials rotated.',
          },
        ]);
      }
      if (raw.id === 'TXN-904590' || idx === 18) {
        return evaluateTransaction(raw, config, 'approved', [
          {
            id: `AUD-${raw.id}-1`,
            timestamp: raw.timestamp,
            actor: 'Sentinel Rule Engine',
            action: 'Flagged for Review',
            note: 'Elevated velocity burst (5 txns/hr).',
          },
          {
            id: `AUD-${raw.id}-2`,
            timestamp: new Date(new Date(raw.timestamp).getTime() + 14 * 60_000).toISOString(),
            actor: 'Elena Vance',
            action: 'Approved & Whitelisted',
            note: 'Corporate travel batch booking verified with treasury desk.',
          },
        ]);
      }
      return evaluateTransaction(raw, config);
    });
}

let liveSequenceCounter = 905100;

export function generateLiveTransaction(
  config: RuleEngineConfig,
  forceAnomaly = false
): EvaluatedTransaction {
  liveSequenceCounter += 1;
  const acc = ACCOUNTS[Math.floor(Math.random() * ACCOUNTS.length)];
  const triggerAnomaly = forceAnomaly || Math.random() < 0.22;

  if (triggerAnomaly) {
    const anom = ANOMALY_MERCHANTS[Math.floor(Math.random() * ANOMALY_MERCHANTS.length)];
    const zMult = 3.2 + Math.random() * 2.8;
    const raw: RawTransaction = {
      id: `TXN-${liveSequenceCounter}`,
      timestamp: new Date().toISOString(),
      accountId: acc.id,
      accountHolder: acc.name,
      merchant: anom.name,
      merchantCategory: anom.cat,
      amount: Math.round(acc.mean + acc.std * zMult),
      currency: 'USD',
      baselineMean: acc.mean,
      baselineStdDev: acc.std,
      ipAddress: Math.random() < 0.45 ? '185.220.101.44' : anom.ip,
      country: anom.country,
      city: anom.city,
      expectedCountry: acc.home,
      distanceKm: 3200 + Math.round(Math.random() * 6800),
      timeDeltaHours: Number((0.4 + Math.random() * 1.3).toFixed(1)),
      deviceId: Math.random() < 0.45 ? 'DEV-9F4A-X02' : `DEV-NEW-${Math.floor(100 + Math.random() * 899)}`,
      isKnownDevice: false,
      velocity1h: 4 + Math.floor(Math.random() * 5),
      cardPresent: false,
      binCountry: acc.home,
    };
    return evaluateTransaction(raw, config);
  }

  const merch = NORMAL_MERCHANTS[Math.floor(Math.random() * NORMAL_MERCHANTS.length)];
  const delta = (Math.random() - 0.35) * acc.std * 1.4;
  const raw: RawTransaction = {
    id: `TXN-${liveSequenceCounter}`,
    timestamp: new Date().toISOString(),
    accountId: acc.id,
    accountHolder: acc.name,
    merchant: merch.name,
    merchantCategory: merch.cat,
    amount: Math.max(18, Math.round(acc.mean + delta)),
    currency: 'USD',
    baselineMean: acc.mean,
    baselineStdDev: acc.std,
    ipAddress: `172.16.${Math.floor(Math.random() * 200)}.${Math.floor(10 + Math.random() * 230)}`,
    country: acc.home,
    city: acc.city,
    expectedCountry: acc.home,
    distanceKm: Math.round(Math.random() * 28),
    timeDeltaHours: Number((2 + Math.random() * 12).toFixed(1)),
    deviceId: `DEV-${acc.id.slice(4)}-01`,
    isKnownDevice: true,
    velocity1h: 1 + Math.floor(Math.random() * 2),
    cardPresent: merch.cat === 'Retail POS',
    binCountry: acc.home,
  };
  return evaluateTransaction(raw, config);
}

export const SAMPLE_BATCH_CSV = `id,accountId,accountHolder,merchant,merchantCategory,amount,baselineMean,baselineStdDev,country,expectedCountry,distanceKm,timeDeltaHours,deviceId,isKnownDevice,velocity1h,cardPresent,binCountry,ipAddress
BATCH-1001,ACC-4409,Meridian Logistics Ltd,AWS EMEA SARL,Cloud Infrastructure,1290,1180,420,US,US,4,5.0,DEV-4409-01,true,1,false,US,172.16.40.12
BATCH-1002,ACC-7821,Clara Lindqvist,BitVault OTC Desk,Crypto Exchange,5400,340,140,CY,SE,2450,0.6,DEV-9F4A-X02,false,6,false,SE,185.220.101.44
BATCH-1003,ACC-1953,Northstar BioLabs,EuroClear Wire #88,Wire Transfer,16800,2450,890,RO,DE,1380,0.8,DEV-UNK-442,false,5,false,DE,91.214.124.78
BATCH-1004,ACC-6204,David Kowalski,Whole Foods Market,Retail POS,184,210,95,GB,GB,3,12.0,DEV-6204-01,true,1,true,GB,172.16.82.19
BATCH-1005,ACC-3318,Kestrel Maritime,Stripe Settlement,Cross-Border ACH,6200,3100,1150,SG,SG,14,3.5,DEV-3318-01,true,4,false,SG,172.16.12.90
BATCH-1006,ACC-8412,Kenji Takahashi,Apex Digital Keys,Digital Goods,3190,560,210,RU,JP,7480,1.4,DEV-NEW-771,false,7,false,JP,45.155.205.91`;

const VALID_CATEGORIES = new Set<MerchantCategory>([
  'Wire Transfer',
  'Crypto Exchange',
  'Cloud Infrastructure',
  'Retail POS',
  'Travel & Airline',
  'Digital Goods',
  'Cross-Border ACH',
]);

export function parseAndScoreBatchCsv(
  csvText: string,
  config: RuleEngineConfig
): { results: EvaluatedTransaction[]; errors: string[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { results: [], errors: ['Provide a header row and at least one transaction row.'] };
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  const results: EvaluatedTransaction[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length < 6) {
      errors.push(`Row ${i + 1}: insufficient columns.`);
      continue;
    }

    const rowMap: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowMap[h] = cols[idx] ?? '';
    });

    const catInput = rowMap.merchantCategory as MerchantCategory;
    const merchantCategory: MerchantCategory = VALID_CATEGORIES.has(catInput)
      ? catInput
      : 'Cross-Border ACH';

    const amount = Number(rowMap.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      errors.push(`Row ${i + 1}: invalid amount "${rowMap.amount}".`);
      continue;
    }

    const raw: RawTransaction = {
      id: rowMap.id || `BATCH-${1000 + i}`,
      timestamp: rowMap.timestamp || new Date().toISOString(),
      accountId: rowMap.accountId || `ACC-${2000 + i}`,
      accountHolder: rowMap.accountHolder || 'External Account',
      merchant: rowMap.merchant || 'Unknown Merchant',
      merchantCategory,
      amount,
      currency: 'USD',
      baselineMean: Number(rowMap.baselineMean) || Math.round(amount * 0.5),
      baselineStdDev: Number(rowMap.baselineStdDev) || Math.round(amount * 0.2),
      ipAddress: rowMap.ipAddress || '192.0.2.10',
      country: rowMap.country || 'US',
      city: rowMap.city || rowMap.country || 'Unknown',
      expectedCountry: rowMap.expectedCountry || rowMap.country || 'US',
      distanceKm: Number(rowMap.distanceKm) || 0,
      timeDeltaHours: Number(rowMap.timeDeltaHours) || 1,
      deviceId: rowMap.deviceId || `DEV-EXT-${i}`,
      isKnownDevice: rowMap.isKnownDevice !== 'false',
      velocity1h: Number(rowMap.velocity1h) || 1,
      cardPresent: rowMap.cardPresent === 'true',
      binCountry: rowMap.binCountry || rowMap.expectedCountry || 'US',
    };

    results.push(evaluateTransaction(raw, config));
  }

  return { results, errors };
}

export function exportTransactionsCsv(transactions: EvaluatedTransaction[]): string {
  const header = [
    'id',
    'timestamp',
    'accountId',
    'accountHolder',
    'merchant',
    'merchantCategory',
    'amountUsd',
    'zScore',
    'velocity1h',
    'travelSpeedKmh',
    'riskScore',
    'severity',
    'systemDecision',
    'analystDisposition',
    'primaryTrigger',
  ].join(',');

  const rows = transactions.map((t) =>
    [
      t.id,
      t.timestamp,
      t.accountId,
      `"${t.accountHolder.replace(/"/g, '""')}"`,
      `"${t.merchant.replace(/"/g, '""')}"`,
      `"${t.merchantCategory}"`,
      t.amount,
      t.zScore,
      t.velocity1h,
      t.travelSpeedKmh,
      t.riskScore,
      t.severity,
      t.systemDecision,
      t.analystDisposition,
      `"${t.primaryTrigger.replace(/"/g, '""')}"`,
    ].join(',')
  );

  return [header, ...rows].join('\n');
}
