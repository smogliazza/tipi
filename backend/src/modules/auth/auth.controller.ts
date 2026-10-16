import { ApiErrorResponses } from '../../common/errors/error-response.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiFoundResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Clock } from '../../common/clock';
import { AppError, Errors } from '../../common/errors/app-error';
import { AppConfig } from '../../config/app-config';
import type { User } from '../../generated/prisma/client';
import { PreferencesService } from '../preferences/preferences.service';
import { MeDto } from '../users/dto/me.dto';
import { toMeDto } from '../users/me.presenter';
import type { AuthContext } from './auth-context';
import { AuthCookies } from './auth-cookies';
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH, OAUTH_COOKIE_TTL_MS } from './auth.constants';
import { AuthFlowError, AuthService } from './auth.service';
import { Authenticated, CurrentAuth, LoginRoute, Public } from './decorators';
import {
  AccessTokenDto,
  AuthProvidersDto,
  MobileGoogleLoginDto,
  MobileLoginResponseDto,
  SessionListDto,
} from './dto/auth.dto';
import { GoogleIdentityProvider } from './google/google-identity';
import { codeChallengeFor, createOAuthState, parseOAuthState, type AuthErrorCode } from './oauth-flow';
import { SessionService } from './session.service';
import { safeEqual } from './session-token';

@ApiTags('auth')
@ApiErrorResponses()
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly cookies: AuthCookies,
    private readonly google: GoogleIdentityProvider,
    private readonly preferences: PreferencesService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Métodos de login configurados (el frontend no muestra botones que no funcionan)' })
  @ApiOkResponse({ type: AuthProvidersDto })
  providers(): AuthProvidersDto {
    return {
      google: this.google.isWebConfigured(),
      demo: this.auth.demoEnabled,
      mobileGoogle: this.google.isMobileConfigured(),
    };
  }

  @Public()
  @LoginRoute()
  @Get('google/start')
  @ApiOperation({
    summary: 'Redirige a Google (Authorization Code + PKCE)',
    description: '404 si Google no está configurado.',
  })
  @ApiQuery({ name: 'returnTo', required: false, description: 'Ruta relativa del frontend; por defecto /app.' })
  @ApiFoundResponse({ description: 'Redirección a accounts.google.com' })
  start(@Query('returnTo') returnTo: unknown, @Res() response: Response): void {
    if (!this.google.isWebConfigured()) {
      throw Errors.notFound('El inicio de sesión con Google no está configurado.');
    }
    const state = createOAuthState(this.clock.now(), OAUTH_COOKIE_TTL_MS, returnTo);
    response.cookie(OAUTH_COOKIE, JSON.stringify(state), {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: OAUTH_COOKIE_PATH,
      maxAge: OAUTH_COOKIE_TTL_MS,
    });
    response.redirect(
      HttpStatus.FOUND,
      this.google.buildAuthorizationUrl({
        state: state.state,
        nonce: state.nonce,
        codeChallenge: codeChallengeFor(state.codeVerifier),
      }),
    );
  }

  @Public()
  @LoginRoute()
  @Get('google/callback')
  @ApiOperation({
    summary: 'Callback de Google (no lo llama el frontend)',
    description:
      'Redirige a FRONTEND_URL + returnTo con la sesión creada, o a /?authError=<code> ' +
      '(cancelled, state_mismatch, email_not_verified, account_disabled, provider_error).',
  })
  @ApiQuery({ name: 'code', required: false })
  @ApiQuery({ name: 'state', required: false })
  @ApiQuery({ name: 'error', required: false })
  @ApiFoundResponse({ description: 'Redirección al frontend' })
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Query('error') error: unknown,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const stored = parseOAuthState((request.signedCookies as Record<string, unknown>)[OAUTH_COOKIE], this.clock.now());
    response.clearCookie(OAUTH_COOKIE, { path: OAUTH_COOKIE_PATH });

    const fail = (reason: AuthErrorCode): void => {
      response.redirect(HttpStatus.FOUND, this.frontendUrl(`/?authError=${reason}`));
    };

    if (error !== undefined) {
      return fail(error === 'access_denied' ? 'cancelled' : 'provider_error');
    }
    if (!stored || typeof state !== 'string' || !safeEqual(state, stored.state)) {
      return fail('state_mismatch');
    }
    if (typeof code !== 'string' || code.length === 0 || code.length > 2048) {
      return fail('provider_error');
    }

    let user: User;
    try {
      const claims = await this.google.exchangeCode(code, stored.codeVerifier);
      user = await this.auth.loginWithGoogle(claims, stored.nonce);
    } catch (caught) {
      if (caught instanceof AuthFlowError) {
        return fail(caught.code);
      }
      this.logger.warn(
        { err: caught instanceof Error ? caught.message : 'unknown' },
        'Falló el intercambio con Google',
      );
      return fail('provider_error');
    }

    await this.revokeCurrentCookieSession(request);
    const { token, session } = await this.sessions.create(user, 'web', request.header('user-agent'));
    this.cookies.setSession(response, token, session);
    response.redirect(HttpStatus.FOUND, this.frontendUrl(stored.returnTo));
  }

  @Public()
  @LoginRoute()
  @Post('demo')
  @ApiOperation({
    summary: 'Crea una cuenta demo efímera (24 h) con vocabulario de ejemplo e inicia su sesión',
    description:
      'Solo si DEMO_MODE=true (en producción, además DEMO_MODE_ALLOW_IN_PRODUCTION=true). Si no, 404. ' +
      'Exige Content-Type: application/json (cuerpo `{}`), si no 415.',
  })
  @ApiCreatedResponse({ type: MeDto })
  async demo(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<MeDto> {
    if (!this.auth.demoEnabled) {
      throw Errors.notFound('El modo demo no está habilitado.');
    }
    // Contra login CSRF: un formulario de otro sitio no puede enviar JSON, y un fetch de
    // otro origen con JSON exige un preflight que falla (sin CORS).
    if (!request.is('application/json')) {
      throw Errors.jsonRequired();
    }
    await this.revokeCurrentCookieSession(request);
    const user = await this.auth.createDemoUser();
    const { token, session } = await this.sessions.create(user, 'web', request.header('user-agent'));
    this.cookies.setSession(response, token, session);
    return toMeDto(user, await this.preferences.get(user.id));
  }

  @Post('logout')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca la sesión actual' })
  @ApiNoContentResponse()
  async logout(@CurrentAuth() auth: AuthContext, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.sessions.revoke(auth.session.id);
    if (auth.via === 'cookie') {
      this.cookies.clear(response);
    }
  }

  @Post('logout-all')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca todas las sesiones del usuario (todos los dispositivos)' })
  @ApiNoContentResponse()
  async logoutAll(@CurrentAuth() auth: AuthContext, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.sessions.revokeAll(auth.user.id);
    if (auth.via === 'cookie') {
      this.cookies.clear(response);
    }
  }

  @Get('sessions')
  @Authenticated()
  @ApiOperation({ summary: 'Sesiones activas del usuario' })
  @ApiOkResponse({ type: SessionListDto })
  async listSessions(@CurrentAuth() auth: AuthContext): Promise<SessionListDto> {
    const sessions = await this.sessions.listActive(auth.user.id);
    return {
      data: sessions.map((session) => ({
        id: session.id,
        clientType: session.clientType,
        userAgent: session.userAgent,
        createdAt: session.createdAt.toISOString(),
        lastUsedAt: session.lastUsedAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        current: session.id === auth.session.id,
      })),
    };
  }

  @Delete('sessions/:id')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca una sesión propia', description: 'Sesiones ajenas o inexistentes: 404.' })
  @ApiNoContentResponse()
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound('No encontramos esa sesión.') }))
    id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.revokeOwn(auth.user.id, id);
    if (id === auth.session.id && auth.via === 'cookie') {
      this.cookies.clear(response);
    }
  }

  @Public()
  @LoginRoute()
  @Post('mobile/google')
  @ApiOperation({
    summary: 'Login de apps móviles con un id_token de Google',
    description: 'Devuelve un token opaco para `Authorization: Bearer`. 404 si GOOGLE_MOBILE_CLIENT_IDS está vacío.',
  })
  @ApiCreatedResponse({ type: MobileLoginResponseDto })
  async mobileGoogle(@Body() body: MobileGoogleLoginDto, @Req() request: Request): Promise<MobileLoginResponseDto> {
    if (!this.google.isMobileConfigured()) {
      throw Errors.notFound('El inicio de sesión móvil no está configurado.');
    }
    let user: User;
    try {
      user = await this.auth.loginWithGoogle(await this.google.verifyMobileIdToken(body.idToken), null);
    } catch (caught) {
      throw this.mobileError(caught);
    }
    const { token, session } = await this.sessions.create(user, 'mobile', request.header('user-agent'));
    return {
      accessToken: token,
      expiresAt: session.expiresAt.toISOString(),
      user: toMeDto(user, await this.preferences.get(user.id)),
    };
  }

  @Post('token/rotate')
  @Authenticated()
  @ApiOperation({ summary: 'Solo Bearer: emite un token nuevo y revoca el actual' })
  @ApiCreatedResponse({ type: AccessTokenDto })
  async rotate(@CurrentAuth() auth: AuthContext, @Req() request: Request): Promise<AccessTokenDto> {
    if (auth.via !== 'bearer') {
      throw Errors.bearerRequired();
    }
    const { token, session } = await this.sessions.create(auth.user, 'mobile', request.header('user-agent'));
    await this.sessions.revoke(auth.session.id);
    return { accessToken: token, expiresAt: session.expiresAt.toISOString() };
  }

  private mobileError(caught: unknown): AppError {
    if (caught instanceof AuthFlowError) {
      if (caught.code === 'email_not_verified') return Errors.emailNotVerified();
      if (caught.code === 'account_disabled') return Errors.accountDisabled();
    }
    return Errors.invalidIdToken();
  }

  /** Iniciar otra sesión desde el mismo navegador revoca la anterior. */
  private async revokeCurrentCookieSession(request: Request): Promise<void> {
    if (request.auth?.via === 'cookie') {
      await this.sessions.revoke(request.auth.session.id);
    }
  }

  private frontendUrl(path: string): string {
    return new URL(path, this.config.env.FRONTEND_URL).toString();
  }
}
