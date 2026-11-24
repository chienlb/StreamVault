import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { License } from "./entities/license.entity";
import { Activation } from "./entities/activation.entity";
import { LicensesController } from "./licenses.controller";
import { LicensesService } from "./licenses.service";
import { MemoryLicenseStore } from "./stores/memory.store";
import { PostgresLicenseStore } from "./stores/postgres.store";
import { LICENSE_STORE } from "./stores/tokens";

function isMemoryMode() {
  return (process.env.MEMORY_MODE || "").toLowerCase() === "true";
}

function databaseUrl() {
  return (
    process.env.DATABASE_URL ||
    "postgres://streamvault:streamvault@localhost:5432/streamvault_licenses"
  );
}

function needsSsl(url: string) {
  return (
    /supabase\.com|sslmode=require|amazonaws\.com/i.test(url) ||
    (process.env.DATABASE_SSL || "").toLowerCase() === "true"
  );
}

/** Parse DATABASE_URL into discrete fields so passwords with @ work. */
function postgresOptionsFromUrl(raw: string) {
  const parsed = new URL(raw);
  const database = parsed.pathname.replace(/^\//, "") || "postgres";
  return {
    type: "postgres" as const,
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    username: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    ssl: needsSsl(raw) ? { rejectUnauthorized: false } : undefined,
    entities: [License, Activation],
    synchronize: true,
  };
}

@Module({
  imports: isMemoryMode()
    ? []
    : [
        TypeOrmModule.forRootAsync({
          useFactory: () => postgresOptionsFromUrl(databaseUrl()),
        }),
        TypeOrmModule.forFeature([License, Activation]),
      ],
  controllers: [LicensesController],
  providers: [
    LicensesService,
    MemoryLicenseStore,
    ...(isMemoryMode() ? [] : [PostgresLicenseStore]),
    {
      provide: LICENSE_STORE,
      useExisting: isMemoryMode() ? MemoryLicenseStore : PostgresLicenseStore,
    },
  ],
})
export class AppModule {}
