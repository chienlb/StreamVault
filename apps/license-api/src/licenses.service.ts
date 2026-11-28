import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { LicenseTier } from "./entities/license.entity";
import { featuresForTier, maskKey } from "./features";
import { LICENSE_STORE, LicenseStore } from "./stores/tokens";

type TokenPayload = {
  sub: string;
  lid: string;
  did: string;
  tier: LicenseTier;
  tid: string;
};

@Injectable()
export class LicensesService {
  constructor(@Inject(LICENSE_STORE) private readonly store: LicenseStore) {}

  private secret() {
    return process.env.JWT_SECRET || "change-me-streamvault-dev-secret";
  }

  private entitlement(
    tier: LicenseTier,
    deviceId: string,
    key: string,
    expiresAt: Date | null
  ) {
    return {
      tier,
      features: featuresForTier(tier),
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      deviceId,
      licenseKeyMasked: maskKey(key),
    };
  }

  async activate(input: {
    licenseKey: string;
    deviceId: string;
    deviceName?: string;
    appVersion?: string;
  }) {
    const license = await this.store.findLicenseByKey(input.licenseKey);
    if (!license || !license.active) {
      throw new NotFoundException({ ok: false, message: "Invalid license key" });
    }
    if (license.expiresAt && license.expiresAt.getTime() < Date.now()) {
      throw new ForbiddenException({ ok: false, message: "License expired" });
    }

    let activation = await this.store.findActivation(license.id, input.deviceId);
    if (!activation) {
      const count = await this.store.countActivations(license.id);
      if (count >= license.maxDevices) {
        throw new ForbiddenException({
          ok: false,
          message: "Device limit reached for this license",
        });
      }
      activation = await this.store.createActivation({
        licenseId: license.id,
        deviceId: input.deviceId,
        deviceName: input.deviceName || null,
        appVersion: input.appVersion || null,
        tokenId: uuidv4(),
      });
    } else {
      await this.store.touchActivation(activation.id, {
        deviceName: input.deviceName || activation.deviceName,
        appVersion: input.appVersion || activation.appVersion,
      });
    }

    const token = this.signToken({
      sub: activation.id,
      lid: license.id,
      did: input.deviceId,
      tier: license.tier,
      tid: activation.tokenId,
    });

    return {
      ok: true,
      token,
      entitlement: this.entitlement(
        license.tier,
        input.deviceId,
        license.key,
        license.expiresAt
      ),
    };
  }

  async validate(token: string, deviceId: string) {
    const payload = this.verifyToken(token);
    if (payload.did !== deviceId) {
      throw new ForbiddenException({ ok: false, message: "Device mismatch" });
    }
    const activation = await this.store.findActivationById(payload.sub);
    const license = await this.store.findLicenseById(payload.lid);
    if (
      !activation ||
      !license ||
      activation.tokenId !== payload.tid ||
      activation.deviceId !== deviceId ||
      !license.active
    ) {
      throw new ForbiddenException({ ok: false, message: "Invalid token" });
    }
    if (license.expiresAt && license.expiresAt.getTime() < Date.now()) {
      throw new ForbiddenException({ ok: false, message: "License expired" });
    }
    await this.store.touchActivation(activation.id, {});
    return {
      ok: true,
      token,
      entitlement: this.entitlement(
        license.tier,
        deviceId,
        license.key,
        license.expiresAt
      ),
    };
  }

  async deactivate(token: string, deviceId: string) {
    const payload = this.verifyToken(token);
    if (payload.did !== deviceId) {
      throw new ForbiddenException({ ok: false, message: "Device mismatch" });
    }
    await this.store.deleteActivation(payload.sub, deviceId);
    return { ok: true };
  }

  async seed(secret: string) {
    if (process.env.NODE_ENV === "production") throw new NotFoundException();
    const expected = process.env.ADMIN_SEED_SECRET || "dev-seed-secret";
    if (secret !== expected) {
      throw new BadRequestException({ ok: false, message: "Invalid seed secret" });
    }
    const keys = await this.store.seedDefaults();
    return {
      ok: true,
      mode: (process.env.MEMORY_MODE || "").toLowerCase() === "true" ? "memory" : "postgres",
      keys,
    };
  }

  private signToken(payload: TokenPayload) {
    return jwt.sign(payload, this.secret(), { expiresIn: "30d" });
  }

  private verifyToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, this.secret()) as TokenPayload;
    } catch {
      throw new ForbiddenException({ ok: false, message: "Invalid token" });
    }
  }
}