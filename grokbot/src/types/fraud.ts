export type MerchantCategory =
  | 'Wire Transfer'
  | 'Crypto Exchange'
  | 'Cloud Infrastructure'
  | 'Retail POS'
  | 'Travel & Airline'
  | 'Digital Goods'
  | 'Cross-Border ACH';

export type SeverityLevel = 'nominal' | 'elevated' | 'critical';

export type SystemDecision = 'cleared' | 'review' | 'blocked';

export type AnalystDisposition = 'pending' | 'approved' | 'escalated' | 'blocked';

export type SignalKey =
  | 'amount_zscore'
  | 'velocity_burst'
  | 'geo_impossible_travel'
  | 'device_identity_drift'
  | 'high_risk_rail';

export interface SignalTrigger {
  key: SignalKey;
  label: string;
  triggered: boolean;
  points: number;
  maxPoints: number;
  metricValue: string;
  rationale: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note: string;
}

export interface RawTransaction {
  id: string;
  timestamp: string; // ISO string
  accountId: string;
  accountHolder: string;
  merchant: string;
  merchantCategory: MerchantCategory;
  amount: number;
  currency: 'USD';
  baselineMean: number;
  baselineStdDev: number;
  ipAddress: string;
  country: string;
  city: string;
  expectedCountry: string;
  distanceKm: number;
  timeDeltaHours: number;
  deviceId: string;
  isKnownDevice: boolean;
  velocity1h: number;
  cardPresent: boolean;
  binCountry: string;
}

export interface EvaluatedTransaction extends RawTransaction {
  zScore: number;
  travelSpeedKmh: number;
  riskScore: number; // 0-100
  severity: SeverityLevel;
  systemDecision: SystemDecision;
  analystDisposition: AnalystDisposition;
  signals: SignalTrigger[];
  primaryTrigger: string;
  auditTrail: AuditLogEntry[];
}

export interface RuleEngineConfig {
  zScoreThreshold: number; // e.g., 2.5 sigma
  velocity1hLimit: number; // e.g., 4 txns/hr
  travelSpeedLimitKmh: number; // e.g., 850 km/h
  highValueCnpUsd: number; // e.g., 2500
  reviewCutoff: number; // e.g., 40
  criticalCutoff: number; // e.g., 70
  weights: {
    amountZScore: number;
    velocityBurst: number;
    geoImpossibleTravel: number;
    deviceIdentityDrift: number;
    highRiskRail: number;
  };
}

export interface HourlyBucket {
  hourLabel: string;
  totalCount: number;
  flaggedCount: number;
  criticalCount: number;
  totalVolumeUsd: number;
  maxRiskScore: number;
}
