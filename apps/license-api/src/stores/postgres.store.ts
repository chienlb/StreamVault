import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";
import { Activation } from "../entities/activation.entity";
import { License, LicenseTier } from "../entities/license.entity";
import {
  ActivationRecord,
  LicenseRecord,
  LicenseStore,
} from "./tokens";

@Injectable()
export class PostgresLicenseStore implements LicenseStore {
  constructor(
    @InjectRepository(License) private readonly licenses: Repository<License>,
    @InjectRepository(Activation)
    private readonly activations: Repository<Activation>
  ) {}

  private mapLicense(l: License): LicenseRecord {
    return {
      id: l.id,
      key: l.key,
      tier: l.tier,
      expiresAt: l.expiresAt,
      active: l.active,
      maxDevices: l.maxDevices,
    };
  }

  private mapActivation(a: Activation): ActivationRecord {
    return {
      id: a.id,
      licenseId: a.license.id,
      deviceId: a.deviceId,
      deviceName: a.deviceName,
      appVersion: a.appVersion,
      tokenId: a.tokenId,
    };
  }

  async seedDefaults(): Promise<string[]> {
    const defaults: Array<{
      key: string;
      tier: LicenseTier;
      expiresAt: Date | null;
    }> = [
      { key: "SV-FREE-DEV-0001", tier: "free", expiresAt: null },
      {
        key: "SV-TRIAL-DEV-0001",
        tier: "trial",
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
      {
        key: "SV-PRO-DEV-0001",
        tier: "pro",
        expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
      },
      { key: "SV-LIFE-DEV-0001", tier: "lifetime", expiresAt: null },
    ];
    for (const d of defaults) {
      const existing = await this.licenses.findOne({ where: { key: d.key } });
      if (existing) continue;
      await this.licenses.save(
        this.licenses.create({
          key: d.key,
          tier: d.tier,
          expiresAt: d.expiresAt,
          active: true,
          maxDevices: 1,
        })
      );
    }
    return defaults.map((d) => d.key);
  }

  async findLicenseByKey(key: string) {
    const l = await this.licenses.findOne({ where: { key } });
    return l ? this.mapLicense(l) : null;
  }

  async findLicenseById(id: string) {
    const l = await this.licenses.findOne({ where: { id } });
    return l ? this.mapLicense(l) : null;
  }

  async countActivations(licenseId: string) {
    return this.activations.count({ where: { license: { id: licenseId } } });
  }

  async findActivation(licenseId: string, deviceId: string) {
    const a = await this.activations.findOne({
      where: { license: { id: licenseId }, deviceId },
      relations: ["license"],
    });
    return a ? this.mapActivation(a) : null;
  }

  async findActivationById(id: string) {
    const a = await this.activations.findOne({
      where: { id },
      relations: ["license"],
    });
    return a ? this.mapActivation(a) : null;
  }

  async createActivation(
    input: Omit<ActivationRecord, "id"> & { id?: string }
  ) {
    const license = await this.licenses.findOneByOrFail({ id: input.licenseId });
    const saved = await this.activations.save(
      this.activations.create({
        id: input.id,
        license,
        deviceId: input.deviceId,
        deviceName: input.deviceName,
        appVersion: input.appVersion,
        tokenId: input.tokenId || uuidv4(),
      })
    );
    saved.license = license;
    return this.mapActivation(saved);
  }

  async touchActivation(
    id: string,
    patch: Partial<Pick<ActivationRecord, "deviceName" | "appVersion">>
  ) {
    const a = await this.activations.findOneByOrFail({ id });
    if (patch.deviceName !== undefined) a.deviceName = patch.deviceName;
    if (patch.appVersion !== undefined) a.appVersion = patch.appVersion;
    a.lastValidatedAt = new Date();
    await this.activations.save(a);
  }

  async deleteActivation(id: string, deviceId: string) {
    await this.activations.delete({ id, deviceId });
  }
}