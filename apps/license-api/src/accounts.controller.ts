import {
  Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe,
  Patch, Post, Req, Res, ForbiddenException,
} from "@nestjs/common";
import type {RawBodyRequest} from "@nestjs/common";
import {IsBoolean, IsEmail, IsIn, IsOptional, IsString, Length, Matches} from "class-validator";
import type {Request, Response} from "express";
import {AccountsService} from "./accounts.service";
import {BillingService, PaidPlan} from "./billing.service";

const cookieName = "sv_account";
const cookieOptions = {
  httpOnly: true, sameSite: "lax" as const, path: "/",
  secure: process.env.NODE_ENV === "production",
};

class ProfileDto {
  @IsString() @Length(1, 100) @Matches(/\S/)
  name!: string;
}

class RegisterDto extends ProfileDto {
  @IsEmail() @Length(3, 254)
  email!: string;

  @IsString() @Length(8, 128)
  password!: string;
}

class LoginDto {
  @IsEmail() @Length(3, 254)
  email!: string;

  @IsString() @Length(1, 128)
  password!: string;

  @IsOptional() @IsBoolean()
  remember?: boolean;
}

class PasswordDto {
  @IsString() @Length(1, 128)
  current!: string;

  @IsString() @Length(8, 128)
  password!: string;
}

class ForgotPasswordDto {
  @IsEmail() @Length(3, 254)
  email!: string;
}

class ResetPasswordDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;

  @IsString() @Length(8, 128)
  password!: string;
}

class CheckoutDto {
  @IsIn(["pro", "lifetime"])
  plan!: PaidPlan;
}

function readToken(req: Request) {
  const entry = req.headers.cookie?.split(";").map((value) => value.trim())
    .find((value) => value.startsWith(cookieName + "="));
  const token = entry?.slice(cookieName.length + 1) ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}

function checkMutation(req: Request) {
  // Browser forms cannot attach this header. The API does not permit credentialed CORS.
  if (req.headers["x-streamvault-account"] !== "1") throw new ForbiddenException();
}

@Controller("account")
export class AccountsController {
  constructor(private readonly accounts: AccountsService, private readonly billing: BillingService) {}

  @Post("register")
  @Header("Cache-Control", "no-store")
  async register(@Req() req: Request, @Res({passthrough: true}) res: Response, @Body() input: RegisterDto) {
    checkMutation(req);
    const session = await this.accounts.register(input);
    res.cookie(cookieName, session.token, cookieOptions);
    return {ok: true};
  }

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async login(@Req() req: Request, @Res({passthrough: true}) res: Response, @Body() input: LoginDto) {
    checkMutation(req);
    const session = await this.accounts.login(input.email, input.password, input.remember ?? false);
    await this.accounts.logout(readToken(req));
    res.cookie(cookieName, session.token, {...cookieOptions, maxAge: session.maxAge});
    return {ok: true};
  }

  @Post("forgot-password")
  @HttpCode(202)
  @Header("Cache-Control", "no-store")
  forgotPassword(@Req() req: Request, @Body() input: ForgotPasswordDto) {
    checkMutation(req);
    this.accounts.requestPasswordReset(input.email);
    return {ok: true};
  }

  @Post("reset-password")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async resetPassword(@Req() req: Request, @Res({passthrough: true}) res: Response, @Body() input: ResetPasswordDto) {
    checkMutation(req);
    await this.accounts.resetPassword(input.token, input.password);
    res.clearCookie(cookieName, cookieOptions);
    return {ok: true};
  }

  @Post("logout")
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({passthrough: true}) res: Response) {
    checkMutation(req);
    await this.accounts.logout(readToken(req));
    res.clearCookie(cookieName, cookieOptions);
    return {ok: true};
  }

  @Get()
  @Header("Cache-Control", "no-store")
  async dashboard(@Req() req: Request) {
    return this.accounts.dashboard(await this.accounts.accountFor(readToken(req)));
  }

  @Patch("profile")
  async profile(@Req() req: Request, @Body() input: ProfileDto) {
    checkMutation(req);
    await this.accounts.changeProfile(await this.accounts.accountFor(readToken(req)), input.name);
    return {ok: true};
  }

  @Post("password")
  @HttpCode(200)
  async password(@Req() req: Request, @Res({passthrough: true}) res: Response, @Body() input: PasswordDto) {
    checkMutation(req);
    await this.accounts.changePassword(await this.accounts.accountFor(readToken(req)), input.current, input.password);
    res.clearCookie(cookieName, cookieOptions);
    return {ok: true};
  }

  @Delete("licenses/:licenseId/devices/:deviceId")
  async device(@Req() req: Request, @Param("licenseId", ParseUUIDPipe) licenseId: string,
    @Param("deviceId", ParseUUIDPipe) deviceId: string) {
    checkMutation(req);
    await this.accounts.removeDevice(await this.accounts.accountFor(readToken(req)), licenseId, deviceId);
    return {ok: true};
  }

  @Post("trial")
  async trial(@Req() req: Request) {
    checkMutation(req);
    await this.accounts.startTrial(await this.accounts.accountFor(readToken(req)));
    return {ok: true};
  }

  @Post("checkout")
  async checkout(@Req() req: Request, @Body() input: CheckoutDto) {
    checkMutation(req);
    return this.billing.checkout(await this.accounts.accountFor(readToken(req)), input.plan);
  }
}

@Controller("billing")
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Post("stripe/webhook")
  @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<Request>) {
    const signature = req.headers["stripe-signature"];
    return this.billing.webhook(req.rawBody, typeof signature === "string" ? signature : undefined);
  }
}
