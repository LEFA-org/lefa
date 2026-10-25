import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { SESSION_COOKIE, SESSION_TTL_DAYS } from '../../auth/session.js';
import type { Config } from '../../config.js';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import { CONFIG, type User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import { AuthService, type ClientInfo } from './auth.service.js';
import { LoginBody, type LoginInput, ProfileBody, type ProfileInput, SignupBody, type SignupInput } from './auth.schemas.js';

const clientOf = (req: FastifyRequest): ClientInfo => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(CONFIG) private readonly config: Config) {}

  private setSessionCookie(reply: FastifyReply, token: string) {
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/', httpOnly: true, sameSite: 'lax', secure: this.config.cookieSecure, maxAge: SESSION_TTL_DAYS * 86400,
    });
  }

  @Post('auth/signup')
  @HttpCode(201)
  @RateLimit(20)
  async signup(@Body(new ZodPipe(SignupBody)) body: SignupInput, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { userId, token } = await this.auth.signup(body, clientOf(req));
    this.setSessionCookie(reply, token);
    return this.auth.me(userId);
  }

  @Post('auth/login')
  @HttpCode(200)
  @RateLimit(20)
  async login(@Body(new ZodPipe(LoginBody)) body: LoginInput, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { userId, token } = await this.auth.login(body, clientOf(req));
    this.setSessionCookie(reply, token);
    return this.auth.me(userId);
  }

  @Post('auth/logout')
  @HttpCode(200)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await this.auth.logout(token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @Authenticated()
  me(@CurrentActor() actor: User) {
    return this.auth.me(actor.userId);
  }

  @Post('me/creator')
  @HttpCode(200)
  @Authenticated()
  async becomeCreator(@CurrentActor() actor: User) {
    await this.auth.becomeCreator(actor);
    return this.auth.me(actor.userId);
  }

  @Patch('me/profile')

  @HttpCode(200)
  @Authenticated()
  async updateProfile(@CurrentActor() actor: User, @Body(new ZodPipe(ProfileBody)) body: ProfileInput) {
    await this.auth.updateProfile(actor, body);
    return this.auth.me(actor.userId);
  }
}
