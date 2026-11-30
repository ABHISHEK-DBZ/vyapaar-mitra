import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { AuthedRequest, MerchantAuthGuard } from '../../common/auth.guard';
import { PrismaService } from '../../common/prisma.service';
import { ROLE_PERMISSIONS } from '@vyapaarmitra/shared-types';

const REFRESH_COOKIE = 'vm_refresh';

function setRefreshCookie(res: Response, token: string) {
  const secure = process.env.COOKIE_SECURE === 'true';
  const days = Number(process.env.JWT_REFRESH_TTL_DAYS || 7);
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: days * 24 * 60 * 60 * 1000,
  });
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('register')
  async register(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.register(body, req.ip, req.headers['user-agent']);
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      user: result.user,
      outlet: result.outlet,
    };
  }

  @Post('login')
  async login(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(body, req.ip, req.headers['user-agent']);
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('refresh')
  async refresh(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const rawCookie = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    const result = await this.authService.refresh(rawCookie, req.headers['user-agent']);
    setRefreshCookie(res, result.refreshToken);
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('logout')
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const rawCookie = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    await this.authService.logout(rawCookie);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    return { loggedOut: true };
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    const m = req.merchant!;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: m.tenantId },
      include: {
        settings: true,
        restaurants: { include: { outlets: { where: { isActive: true } } } },
      },
    });
    return {
      user: {
        id: m.userId,
        email: m.email,
        fullName: m.fullName,
        role: m.role,
        outletId: m.outletId,
        permissions: ROLE_PERMISSIONS[m.role] ?? [],
      },
      tenant,
    };
  }
}
