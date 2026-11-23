import { Body, Controller, Get, Post } from "@nestjs/common";
import { ActivateDto, DeactivateDto, SeedDto, ValidateDto } from "./dto";
import { LicensesService } from "./licenses.service";

@Controller()
export class LicensesController {
  constructor(private readonly licenses: LicensesService) {}

  @Get("health")
  health() {
    return { ok: true, service: "streamvault-license-api" };
  }

  @Post("licenses/activate")
  activate(@Body() body: ActivateDto) {
    return this.licenses.activate(body);
  }

  @Post("licenses/validate")
  validate(@Body() body: ValidateDto) {
    return this.licenses.validate(body.token, body.deviceId);
  }

  @Post("licenses/deactivate")
  deactivate(@Body() body: DeactivateDto) {
    return this.licenses.deactivate(body.token, body.deviceId);
  }

  @Post("admin/seed")
  seed(@Body() body: SeedDto) {
    return this.licenses.seed(body.secret);
  }
}