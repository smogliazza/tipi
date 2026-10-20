import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { loggerParams } from './common/http/logger';
import {
  EXPORTS_PER_HOUR,
  IS_EXPORT_ROUTE,
  IS_PUSH_TEST_ROUTE,
  PUSH_TESTS_PER_HOUR,
  IS_TRANSLATION_ROUTE,
  RateLimitGuard,
} from './common/http/rate-limit.guard';
import { AppConfig } from './config/app-config';
import { ConfigModule } from './config/config.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { CsrfGuard } from './modules/auth/csrf.guard';
import { IS_LOGIN_ROUTE } from './modules/auth/decorators';
import { HealthModule } from './modules/health/health.module';
import { LanguagesModule } from './modules/languages/languages.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PracticeModule } from './modules/practice/practice.module';
import { PreferencesModule } from './modules/preferences/preferences.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { TranslationsModule } from './modules/translations/translations.module';
import { UsersModule } from './modules/users/users.module';
import { VocabularyModule } from './modules/vocabulary/vocabulary.module';
import { PrismaModule } from './prisma/prisma.module';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

@Module({
  imports: [
    ConfigModule,
    CommonModule,
    PrismaModule,
    LoggerModule.forRootAsync({ inject: [AppConfig], useFactory: (config: AppConfig) => loggerParams(config.env) }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => {
        const isLogin = (context: { getHandler: () => unknown }): boolean =>
          Reflect.getMetadata(IS_LOGIN_ROUTE, context.getHandler() as object) === true;
        const isTranslation = (context: { getHandler: () => unknown }): boolean =>
          Reflect.getMetadata(IS_TRANSLATION_ROUTE, context.getHandler() as object) === true;
        const isExport = (context: { getHandler: () => unknown }): boolean =>
          Reflect.getMetadata(IS_EXPORT_ROUTE, context.getHandler() as object) === true;
        const isPushTest = (context: { getHandler: () => unknown }): boolean =>
          Reflect.getMetadata(IS_PUSH_TEST_ROUTE, context.getHandler() as object) === true;
        return {
          throttlers: [
            {
              name: 'default',
              ttl: MINUTE_MS,
              limit: config.env.RATE_LIMIT_DEFAULT_PER_MINUTE,
              skipIf: (context) => isLogin(context),
            },
            {
              name: 'login',
              ttl: MINUTE_MS,
              limit: config.env.RATE_LIMIT_LOGIN_PER_MINUTE,
              skipIf: (context) => !isLogin(context),
            },
            {
              name: 'translations-minute',
              ttl: MINUTE_MS,
              limit: config.env.RATE_LIMIT_TRANSLATIONS_PER_MINUTE,
              skipIf: (context) => !isTranslation(context),
            },
            {
              // En memoria: se reinicia con el proceso (una sola instancia en el MVP).
              name: 'translations-day',
              ttl: DAY_MS,
              limit: config.env.RATE_LIMIT_TRANSLATIONS_PER_DAY,
              skipIf: (context) => !isTranslation(context),
            },
            {
              name: 'export',
              ttl: 60 * MINUTE_MS,
              limit: EXPORTS_PER_HOUR,
              skipIf: (context) => !isExport(context),
            },
            {
              name: 'push-test',
              ttl: 60 * MINUTE_MS,
              limit: PUSH_TESTS_PER_HOUR,
              skipIf: (context) => !isPushTest(context),
            },
          ],
        };
      },
    }),
    ScheduleModule.forRoot(),
    HealthModule,
    AuthModule,
    UsersModule,
    NotificationsModule,
    PreferencesModule,
    LanguagesModule,
    TranslationsModule,
    VocabularyModule,
    PracticeModule,
    ReviewsModule,
  ],
  providers: [
    // Orden: autenticar → CSRF → rate limit (por usuario si hay sesión).
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
