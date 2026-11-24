export const LICENSE_STORE = "LICENSE_STORE";

export type LicenseRecord = {
  id: string;
  key: string;
  tier: "free" | "trial" | "pro" | "lifetime";
  expiresAt: Date | null;
  active: boolean;
  maxDevices: number;
};

export type ActivationRecord = {
  id: string;
  licenseId: string;
  deviceId: string;
  deviceName: string | null;
  appVersion: string | null;
  tokenId: string;
};

export interface LicenseStore {
  seedDefaults(): Promise<string[]>;
  findLicenseByKey(key: string): Promise<LicenseRecord | null>;
  findLicenseById(id: string): Promise<LicenseRecord | null>;
  countActivations(licenseId: string): Promise<number>;
  findActivation(
    licenseId: string,
    deviceId: string
  ): Promise<ActivationRecord | null>;
  findActivationById(id: string): Promise<ActivationRecord | null>;
  createActivation(
    input: Omit<ActivationRecord, "id"> & { id?: string }
  ): Promise<ActivationRecord>;
  touchActivation(
    id: string,
    patch: Partial<Pick<ActivationRecord, "deviceName" | "appVersion">>
  ): Promise<void>;
  deleteActivation(id: string, deviceId: string): Promise<void>;
}