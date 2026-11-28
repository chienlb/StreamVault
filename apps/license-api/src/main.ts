import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";

async function bootstrap() {
  if (process.env.NODE_ENV === "production") {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 ||
      process.env.JWT_SECRET === "change-me-streamvault-dev-secret") {
      throw new Error("Set a strong JWT_SECRET for production.");
    }
    if (process.env.MEMORY_MODE?.toLowerCase() === "true") {
      throw new Error("Use PostgreSQL in production.");
    }
  }
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors({ origin: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    })
  );
  const port = Number(process.env.PORT || 3100);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`StreamVault License API on http://localhost:${port}`);
}

bootstrap();