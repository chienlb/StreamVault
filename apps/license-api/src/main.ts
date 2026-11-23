import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { config } from "dotenv";
import { AppModule } from "./app.module";

config();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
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