import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { License } from "./entities/license.entity";
import { Activation } from "./entities/activation.entity";
import { LicensesController } from "./licenses.controller";
import { LicensesService } from "./licenses.service";
import { MemoryLicenseStore } from "./stores/memory.store";
import { PostgresLicenseStore } from "./stores/postgres.store";
import { LICENSE_STORE } from "./stores/tokens";

const memoryMode = (process.env.MEMORY_MODE || "").toLowerCase() === "true";

@Module({
  imports: memoryMode
    ? []
    : [
        TypeOrmModule.forRoot({
          type: "postgres",
          url:
            process.env.DATABASE_URL ||
            "postgres://streamvault:streamvault@localhost:5432/streamvault_licenses",
          entities: [License, Activation],
          synchronize: true,
        }),
        TypeOrmModule.forFeature([License, Activation]),
      ],
  controllers: [LicensesController],
  providers: [
    LicensesService,
    MemoryLicenseStore,
    ...(memoryMode
      ? []
      : [PostgresLicenseStore]),
    {
      provide: LICENSE_STORE,
      useExisting: memoryMode ? MemoryLicenseStore : PostgresLicenseStore,
    },
  ],
})
export class AppModule {}