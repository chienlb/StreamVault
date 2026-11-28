import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { DataSource, MoreThan } from "typeorm";
import { Account, AccountSession } from "./entities/account.entity";
import { Activation } from "./entities/activation.entity";
import { License } from "./entities/license.entity";

const derive = promisify(scrypt);
const day = 86_400_000;
const dummyHash = "0".repeat(32) + ":" + "0".repeat(128);

async function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ":" + key.toString("hex");
}

async function matches(password: string, stored: string) {
  const candidate = await hashPassword(password, stored.split(":")[0]);
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(stored));
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newLicenseKey() {
  return "SV-" + randomBytes(24).toString("hex").toUpperCase();
}

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(private readonly db: DataSource) {}

  async register(input: {email: string; name: string; password: string}) {
    const passwordHash = await hashPassword(input.password);
    try {
      const account = await this.db.getRepository(Account).save({
        email: input.email.trim().toLowerCase(), name: input.name.trim(), passwordHash,
      });
      return this.startSession(account.id, false);
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException("An account already exists for this email.");
      }
      throw err;
    }
  }

  async login(email: string, password: string, remember: boolean) {
    const account = await this.db.getRepository(Account).findOneBy({email: email.trim().toLowerCase()});
    const valid = await matches(password, account?.passwordHash ?? dummyHash);
    if (!account || !valid) throw new UnauthorizedException("Invalid email or password.");
    return this.startSession(account.id, remember, account.passwordHash);
  }

  private async startSession(accountId: string, remember: boolean, passwordHash?: string) {
    const token = randomBytes(32).toString("base64url");
    const maxAge = remember ? 30 * day : day;
    await this.db.transaction(async (manager) => {
      if (passwordHash) {
        const account = await manager.findOne(Account, {
          where: {id: accountId}, lock: {mode: "pessimistic_read"},
        });
        if (account?.passwordHash !== passwordHash) throw new UnauthorizedException("Invalid email or password.");
      }
      await manager.insert(AccountSession, {
        accountId, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + maxAge),
      });
    });
    return { token, maxAge: remember ? maxAge : undefined };
  }

  async accountFor(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException();
    const session = await this.db.getRepository(AccountSession).findOneBy({
      tokenHash: tokenHash(token), expiresAt: MoreThan(new Date()),
    });
    if (!session) throw new UnauthorizedException();
    const account = await this.db.getRepository(Account).findOneBy({ id: session.accountId });
    if (!account) throw new UnauthorizedException();
    return account;
  }

  async logout(token: string) {
    if (token) await this.db.getRepository(AccountSession).delete(tokenHash(token));
  }

  async dashboard(account: Account) {
    const licenses = await this.db.getRepository(License).find({
      where: {accountId: account.id}, relations: {activations: true}, order: {createdAt: "DESC"},
    });
    return {
      name: account.name, email: account.email, trialUsed: Boolean(account.trialStartedAt),
      licenses: licenses.map(({id, key, tier, active, expiresAt, activations}) => ({
        id, key, tier, active, expiresAt,
        devices: activations.map(({id, deviceName, lastValidatedAt}) => ({id, deviceName, lastValidatedAt})),
      })),
    };
  }

  async changeProfile(account: Account, name: string) {
    await this.db.getRepository(Account).update(account.id, {name: name.trim()});
  }

  async changePassword(account: Account, current: string, password: string) {
    if (!await matches(current, account.passwordHash)) throw new UnauthorizedException("Incorrect current password.");
    const passwordHash = await hashPassword(password);
    await this.db.transaction(async (manager) => {
      const updated = await manager.update(Account, {id: account.id, passwordHash: account.passwordHash}, {passwordHash, resetTokenHash: null, resetExpiresAt: null});
      if (!updated.affected) throw new ConflictException("The password has already changed.");
      await manager.delete(AccountSession, {accountId: account.id});
    });
  }

  requestPasswordReset(email: string) {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.PASSWORD_RESET_FROM;
    const origin = process.env.WEB_APP_ORIGIN;
    const url = origin ? new URL("/reset-password", origin) : null;
    if (!key || !from || !url || (url.protocol !== "https:" && (process.env.NODE_ENV === "production" || url.protocol !== "http:"))) {
      throw new ServiceUnavailableException("Password recovery is unavailable.");
    }
    // Return the same response before looking up the address or contacting the provider.
    setImmediate(() => {
      void this.deliverPasswordReset(email.trim().toLowerCase(), url, from, key)
        .catch(() => this.logger.warn("Could not deliver a password reset email."));
    });
  }

  private async deliverPasswordReset(email: string, url: URL, from: string, key: string) {
    const token = randomBytes(32).toString("base64url");
    const resetTokenHash = tokenHash(token);
    const now = Date.now();
    const expiresAt = new Date(now + 30 * 60_000);
    const account = await this.db.transaction(async (manager) => {
      const row = await manager.findOne(Account, {where: {email}, lock: {mode: "pessimistic_write"}});
      if (!row || (row.resetExpiresAt && row.resetExpiresAt.getTime() > expiresAt.getTime() - 60_000)) return null;
      await manager.update(Account, row.id, {resetTokenHash, resetExpiresAt: expiresAt});
      return row;
    });
    if (!account) return;

    url.hash = new URLSearchParams({token}).toString();
    try {
      await this.sendPasswordResetEmail(account.email, from, key, url);
    } catch (err) {
      await this.db.getRepository(Account).update({id: account.id, resetTokenHash}, {resetTokenHash: null, resetExpiresAt: null});
      throw err;
    }
  }

  private async sendPasswordResetEmail(email: string, from: string, key: string, url: URL) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {Authorization: "Bearer " + key, "Content-Type": "application/json"},
      body: JSON.stringify({
        from, to: [email], subject: "Reset your StreamVault password",
        text: "Open this link within 30 minutes to reset your password:\n" + url +
          "\n\nIf you did not request a reset, you can ignore this message.",
      }),
      redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Password reset email was rejected.");
  }

  async resetPassword(token: string, password: string) {
    const resetTokenHash = tokenHash(token);
    const repo = this.db.getRepository(Account);
    const account = await repo.findOneBy({resetTokenHash, resetExpiresAt: MoreThan(new Date())});
    if (!account) throw new BadRequestException("The password reset link is invalid or has expired.");
    const passwordHash = await hashPassword(password);
    await this.db.transaction(async (manager) => {
      const updated = await manager.update(Account,
        {id: account.id, resetTokenHash, resetExpiresAt: MoreThan(new Date())},
        {passwordHash, resetTokenHash: null, resetExpiresAt: null});
      if (!updated.affected) throw new BadRequestException("The password reset link is invalid or has expired.");
      await manager.delete(AccountSession, {accountId: account.id});
    });
  }

  async removeDevice(account: Account, licenseId: string, activationId: string) {
    const license = await this.db.getRepository(License).findOneBy({id: licenseId, accountId: account.id});
    if (!license) throw new NotFoundException("License not found.");
    const deleted = await this.db.getRepository(Activation).delete({id: activationId, license: {id: licenseId}});
    if (!deleted.affected) throw new NotFoundException("Device not found.");
  }

  async startTrial(account: Account) {
    await this.db.transaction(async (manager) => {
      const current = await manager.findOneByOrFail(Account, {id: account.id});
      if (current.trialStartedAt) throw new ConflictException("This account has already used its trial.");
      const started = new Date();
      const updated = await manager.createQueryBuilder().update(Account)
        .set({trialStartedAt: started}).where({id: account.id})
        .andWhere('"trialStartedAt" IS NULL').execute();
      if (!updated.affected) throw new ConflictException("This account has already used its trial.");
      await manager.insert(License, {
        accountId: account.id, key: newLicenseKey(), tier: "trial",
        expiresAt: new Date(started.getTime() + 7 * day),
      });
    });
  }
}
