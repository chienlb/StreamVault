import { IsOptional, IsString, MinLength } from "class-validator";

export class ActivateDto {
  @IsString()
  @MinLength(4)
  licenseKey!: string;

  @IsString()
  @MinLength(8)
  deviceId!: string;

  @IsOptional()
  @IsString()
  deviceName?: string;

  @IsOptional()
  @IsString()
  appVersion?: string;
}

export class ValidateDto {
  @IsString()
  token!: string;

  @IsString()
  deviceId!: string;
}

export class DeactivateDto {
  @IsString()
  token!: string;

  @IsString()
  deviceId!: string;
}

export class SeedDto {
  @IsString()
  secret!: string;
}