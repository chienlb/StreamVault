import { Injectable, OnModuleInit } from "@nestjs/common";
import { v4 as uuidv4 } from "uuid";
import {
  ActivationRecord,
  LicenseRecord,
  LicenseStore,
} from "./tokens";

@Injectable()
export class MemoryLicenseStore implements LicenseStore, OnModuleInit {
  private licenses = new Map<string, LicenseRecord>();
  private byId = new Map<string, LicenseRecord>();
  private activations: ActivationRecord[] = [];

  onModuleInit() {
    void this.seedDefaults();
  }

  async seedDefaults(): Promise<string[]> {
    const defaults: LicenseRecord[] = [
      {
        id: "mem-free",
        key: "SV-FREE-DEV-0001",
        tier: "free",
        expiresAt: null,
        active: true,
        maxDevices: 1,
      },
      {
        id: "mem-trial",
        key: "SV-TRIAL-DEV-0001",
        tier: "trial",
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        active: true,
        maxDevices: 1,
      },
      {
        id: "mem-pro",
        key: "SV-PRO-DEV-0001",
        tier: "pro",
        expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
        active: true,
        maxDevices: 1,
      },
      {
        id: "mem-life",
        key: "SV-LIFE-DEV-0001",
        tier: "lifetime",
        expiresAt: null,
        active: true,
        maxDevices: 1,
      },
    ];
    for (const lic of defaults) {
      this.licenses.set(lic.key, lic);
      this.byId.set(lic.id, lic);
    }
    return defaults.map((d) => d.key);
  }

  async findLicenseByKey(key: string) {
    return this.licenses.get(key) || null;
  }

  async findLicenseById(id: string) {
    return this.byId.get(id) || null;
  }

  async countActivations(licenseId: string) {
    return this.activations.filter((a) => a.licenseId === licenseId).length;
  }

  async findActivation(licenseId: string, deviceId: string) {
    return (
      this.activations.find(
        (a) => a.licenseId === licenseId && a.deviceId === deviceId
      ) || null
    );
  }

  async findActivationById(id: string) {
    return this.activations.find((a) => a.id === id) || null;
  }

  async createActivation(
    input: Omit<ActivationRecord, "id"> & { id?: string }
  ) {
    const row: ActivationRecord = {
      id: input.id || uuidv4(),
      licenseId: input.licenseId,
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      appVersion: input.appVersion,
      tokenId: input.tokenId,
    };
    this.activations.push(row);
    return row;
  }

  async touchActivation(
    id: string,
    patch: Partial<Pick<ActivationRecord, "deviceName" | "appVersion">>
  ) {
    const row = this.activations.find((a) => a.id === id);
    if (!row) return;
    if (patch.deviceName !== undefined) row.deviceName = patch.deviceName;
    if (patch.appVersion !== undefined) row.appVersion = patch.appVersion;
  }

  async deleteActivation(id: string, deviceId: string) {
    this.activations = this.activations.filter(
      (a) => !(a.id === id && a.deviceId === deviceId)
    );
  }
}