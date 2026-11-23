import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { config } from "dotenv";
import { AppModule } from "./app.module";
import { LicensesService } from "./licenses.service";

config();

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const service = app.get(LicensesService);
  const result = await service.seed(process.env.ADMIN_SEED_SECRET || "dev-seed-secret");
  console.log(result);
  await app.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});