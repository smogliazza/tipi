import { Global, Module } from '@nestjs/common';
import { AppConfig } from './app-config';
import { validateEnv } from './env.schema';
import { loadEnvFile } from './load-env-file';

@Global()
@Module({
  providers: [
    {
      provide: AppConfig,
      useFactory: () => {
        loadEnvFile();
        return new AppConfig(validateEnv(process.env));
      },
    },
  ],
  exports: [AppConfig],
})
export class ConfigModule {}
