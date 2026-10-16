import { Module } from '@nestjs/common';
import { DemoModule } from '../demo/demo.module';
import { PreferencesModule } from '../preferences/preferences.module';
import { AuthCookies } from './auth-cookies';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleIdentityProvider } from './google/google-identity';
import { GoogleOAuthClient } from './google/google-oauth.client';
import { MaintenanceService } from './maintenance.service';
import { SessionService } from './session.service';

@Module({
  imports: [DemoModule, PreferencesModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    AuthCookies,
    MaintenanceService,
    { provide: GoogleIdentityProvider, useClass: GoogleOAuthClient },
  ],
  exports: [SessionService, AuthCookies],
})
export class AuthModule {}
