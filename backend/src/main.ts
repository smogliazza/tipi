import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.factory';
import { AppConfig } from './config/app-config';
import { InvalidEnvironmentError } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: false }));
  const config = app.get(AppConfig);
  await app.listen(config.env.PORT, '0.0.0.0');
  Logger.log(`API escuchando en el puerto ${config.env.PORT} (/api/v1)`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  if (error instanceof InvalidEnvironmentError) {
    // Mensaje claro y sin valores (pueden ser secretos).
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exit(1);
});
