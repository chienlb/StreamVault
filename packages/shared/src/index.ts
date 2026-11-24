export type LicenseTier = "free" | "trial" | "pro" | "lifetime";

export type EntitlementFeatures = {
  maxConcurrent: number;
  batchDownload: boolean;
  convert: boolean;
  speedLimit: boolean;
  schedule: boolean;
  urlListImport: boolean;
};

export type Entitlement = {
  tier: LicenseTier;
  features: EntitlementFeatures;
  expiresAt: string | null;
  deviceId: string;
  licenseKeyMasked: string;
};

export const TIER_FEATURES: Record<LicenseTier, EntitlementFeatures> = {
  free: {
    maxConcurrent: 2,
    batchDownload: false,
    convert: false,
    speedLimit: false,
    schedule: false,
    urlListImport: false,
  },
  trial: {
    maxConcurrent: 8,
    batchDownload: true,
    convert: true,
    speedLimit: true,
    schedule: true,
    urlListImport: true,
  },
  pro: {
    maxConcurrent: 8,
    batchDownload: true,
    convert: true,
    speedLimit: true,
    schedule: true,
    urlListImport: true,
  },
  lifetime: {
    maxConcurrent: 8,
    batchDownload: true,
    convert: true,
    speedLimit: true,
    schedule: true,
    urlListImport: true,
  },
};

export type ActivateRequest = {
  licenseKey: string;
  deviceId: string;
  deviceName?: string;
  appVersion?: string;
};

export type ActivateResponse = {
  ok: boolean;
  token: string;
  entitlement: Entitlement;
};

export type ValidateRequest = {
  token: string;
  deviceId: string;
};

export type ValidateResponse = {
  ok: boolean;
  entitlement: Entitlement;
};

export type DeactivateRequest = {
  token: string;
  deviceId: string;
};

export type DeactivateResponse = {
  ok: boolean;
};

export type UpdateManifest = {
  version: string;
  releasedAt: string;
  notes: string;
  windowsUrl?: string;
  macosUrl?: string;
};