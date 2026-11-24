import { LicenseTier } from "./entities/license.entity";

export type Features = {
  maxConcurrent: number;
  batchDownload: boolean;
  convert: boolean;
  speedLimit: boolean;
  schedule: boolean;
  urlListImport: boolean;
};

export function featuresForTier(tier: LicenseTier): Features {
  if (tier === "trial" || tier === "pro" || tier === "lifetime") {
    return {
      maxConcurrent: 8,
      batchDownload: true,
      convert: true,
      speedLimit: true,
      schedule: true,
      urlListImport: true,
    };
  }
  return {
    maxConcurrent: 2,
    batchDownload: false,
    convert: false,
    speedLimit: false,
    schedule: false,
    urlListImport: false,
  };
}

export function maskKey(key: string): string {
  if (key.length <= 8) return key;
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}