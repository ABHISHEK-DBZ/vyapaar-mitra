import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { hasPermission, UserRole } from '@vyapaarmitra/shared-types';
import { PrismaService } from './prisma.service';
import { Request } from 'express';

export interface MerchantContext {
  userId: string;
  email: string;
  fullName: string;
  tenantId: string;
  role: UserRole;
  outletId?: string | null;
}

export interface GuestContext {
  guestSessionId: string;
  tenantId: string;
  outletId: string;
  tableId: string;
  tableLabel: string;
  tableCode: string;
  preferredLanguage: string;
}

export type AuthedRequest = Request & {
  merchant?: MerchantContext;
  guest?: GuestContext;
  requestId?: string;
};

export const PERMISSION_KEY = 'vm_required_permission';
export const RequirePermission = (permission: string) => SetMetadata(PERMISSION_KEY, permission);

export function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  return secret || 'change_me_local_dev_access_secret_at_least_32_chars';
}

@Injectable()
export class MerchantAuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const authHeader = req.headers.authorization;
    const queryToken =
      typeof req.query?.token === 'string' && /\/realtime|\/events/.test(req.path) ? req.query.token : undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;

    if (!token) {
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'Authentication token is required.' });
    }

    let payload: { sub: string; tenantId: string; role: UserRole };
    try {
      payload = jwt.verify(token, getAccessSecret()) as { sub: string; tenantId: string; role: UserRole };
    } catch {
      throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Access token is invalid or expired.' });
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: payload.sub,
        tenantId: payload.tenantId,
        isActive: true,
        user: { isActive: true },
        tenant: { isActive: true },
      },
      include: { user: true },
    });

    if (!membership) {
      throw new UnauthorizedException({ code: 'MEMBERSHIP_INVALID', message: 'Active tenant membership not found.' });
    }

    req.merchant = {
      userId: membership.userId,
      email: membership.user.email,
      fullName: membership.user.fullName,
      tenantId: membership.tenantId,
      role: membership.role as UserRole,
      outletId: membership.outletId,
    };

    const requiredPermission = this.reflector.getAllAndOverride<string | undefined>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredPermission && !hasPermission(req.merchant.role, requiredPermission)) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: `Role ${req.merchant.role} does not have permission '${requiredPermission}'.`,
      });
    }

    return true;
  }
}

@Injectable()
export class GuestSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const headerToken = req.headers['x-guest-session'];
    const queryToken = typeof req.query?.session === 'string' ? req.query.session : undefined;
    const sessionToken = typeof headerToken === 'string' ? headerToken : queryToken;

    if (!sessionToken) {
      throw new UnauthorizedException({ code: 'GUEST_SESSION_REQUIRED', message: 'Valid table QR guest session is required.' });
    }

    const session = await this.prisma.guestSession.findUnique({
      where: { sessionToken },
      include: { table: true, qrCode: true, outlet: true },
    });

    if (!session || session.expiresAt < new Date() || !session.qrCode.isActive || !session.outlet.isActive) {
      throw new UnauthorizedException({
        code: 'GUEST_SESSION_EXPIRED',
        message: 'Your table session has expired or the QR code was rotated. Please rescan the table QR code.',
      });
    }

    req.guest = {
      guestSessionId: session.id,
      tenantId: session.tenantId,
      outletId: session.outletId,
      tableId: session.tableId,
      tableLabel: session.table.label,
      tableCode: session.table.code,
      preferredLanguage: session.preferredLanguage,
    };

    return true;
  }
}

@Injectable()
export class VoiceAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const guestToken =
      typeof req.headers['x-guest-session'] === 'string'
        ? req.headers['x-guest-session']
        : typeof req.query?.session === 'string'
          ? req.query.session
          : undefined;

    if (guestToken) {
      const session = await this.prisma.guestSession.findUnique({
        where: { sessionToken: guestToken },
        include: { table: true, qrCode: true, outlet: true },
      });
      if (session && session.expiresAt >= new Date() && session.qrCode.isActive && session.outlet.isActive) {
        req.guest = {
          guestSessionId: session.id,
          tenantId: session.tenantId,
          outletId: session.outletId,
          tableId: session.tableId,
          tableLabel: session.table.label,
          tableCode: session.table.code,
          preferredLanguage: session.preferredLanguage,
        };
        return true;
      }
    }

    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    if (token) {
      let payload: { sub: string; tenantId: string };
      try {
        payload = jwt.verify(token, getAccessSecret()) as { sub: string; tenantId: string };
      } catch {
        throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Access token is invalid or expired.' });
      }
      const membership = await this.prisma.membership.findFirst({
        where: {
          userId: payload.sub,
          tenantId: payload.tenantId,
          isActive: true,
          user: { isActive: true },
          tenant: { isActive: true },
        },
        include: { user: true },
      });
      if (!membership) {
        throw new UnauthorizedException({ code: 'MEMBERSHIP_INVALID', message: 'Active tenant membership not found.' });
      }
      req.merchant = {
        userId: membership.userId,
        email: membership.user.email,
        fullName: membership.user.fullName,
        tenantId: membership.tenantId,
        role: membership.role as UserRole,
        outletId: membership.outletId,
      };
      return true;
    }

    throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'Guest session or access token is required.' });
  }
}
