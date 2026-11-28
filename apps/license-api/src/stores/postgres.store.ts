import { ForbiddenException, Injectable } from "@nestjs/common";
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
    return this.licenses.manager.transaction(async (manager) => {
      const license = await manager.findOneOrFail(License, {
        where: {id: input.licenseId}, lock: {mode: "pessimistic_write"},
      });
      if (!license.active || (license.expiresAt && license.expiresAt.getTime() <= Date.now())) {
        throw new ForbiddenException("License is inactive.");
      }
      const repo = manager.getRepository(Activation);
      const existing = await repo.findOne({
        where: {license: {id: license.id}, deviceId: input.deviceId}, relations: {license: true},
      });
      if (existing) return this.mapActivation(existing);
      if (await repo.countBy({license: {id: license.id}}) >= license.maxDevices) {
        throw new ForbiddenException("Device limit reached for this license.");
      }
      const saved = await repo.save(repo.create({
        id: input.id,
        license,
        deviceId: input.deviceId,
        deviceName: input.deviceName,
        appVersion: input.appVersion,
        tokenId: input.tokenId || uuidv4(),
      }));
      return this.mapActivation(saved);
    });
  }

  async touchActivation(
    id: string,
    patch: Partial<Pick<ActivationRecord, "deviceName" | "appVersion">>
  ) {
    const updated = await this.activations.update(id, {...patch, lastValidatedAt: new Date()});
    if (!updated.affected) throw new ForbiddenException("Device activation has been removed.");
  }

  async deleteActivation(id: string, deviceId: string) {
    await this.activations.delete({ id, deviceId });
  }
}