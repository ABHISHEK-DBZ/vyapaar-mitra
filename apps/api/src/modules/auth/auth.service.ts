import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { generateOpaqueToken, hashPassword, sha256, verifyPassword } from '../../common/crypto.util';
import { getAccessSecret } from '../../common/auth.guard';
import { loginSchema, registerSchema } from '@vyapaarmitra/validation';
import { UserRole } from '@vyapaarmitra/shared-types';

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) +
    '-' +
    randomUUID().slice(0, 6)
  );
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  private signAccessToken(userId: string, tenantId: string, role: UserRole): string {
    const ttl = (process.env.JWT_ACCESS_TTL || '15m') as jwt.SignOptions['expiresIn'];
    return jwt.sign({ sub: userId, tenantId, role }, getAccessSecret(), { expiresIn: ttl });
  }

  private async issueRefreshToken(userId: string, familyId?: string, deviceInfo?: string): Promise<string> {
    const rawToken = generateOpaqueToken(32);
    const days = Number(process.env.JWT_REFRESH_TTL_DAYS || 7);
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(rawToken),
        familyId: familyId ?? randomUUID(),
        deviceInfo,
        expiresAt,
      },
    });
    return rawToken;
  }

  async register(body: unknown, ip?: string, userAgent?: string) {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid registration data.', details: parsed.error.flatten() });
    }
    const { fullName, email, phone, password, businessName, outletName, city } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException({ code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          phone,
          fullName,
          passwordHash: hashPassword(password),
        },
      });

      const tenant = await tx.tenant.create({
        data: {
          name: businessName,
          slug: slugify(businessName),
          vertical: 'RESTAURANT',
          isDemo: false,
          settings: {
            create: {
              defaultTaxRatePercent: 5.0,
              invoicePrefix: 'INV',
              orderPrefix: 'ORD',
            },
          },
        },
      });

      const restaurant = await tx.restaurant.create({
        data: {
          tenantId: tenant.id,
          name: businessName,
        },
      });

      const outlet = await tx.outlet.create({
        data: {
          tenantId: tenant.id,
          restaurantId: restaurant.id,
          name: outletName,
          city,
          taxRatePct: 5.0,
        },
      });

      await tx.kitchenStation.create({
        data: { tenantId: tenant.id, outletId: outlet.id, name: 'Main Kitchen' },
      });

      const table1 = await tx.diningTable.create({
        data: { tenantId: tenant.id, outletId: outlet.id, code: 'T01', label: 'Table 01', capacity: 4 },
      });
      await tx.qrCode.create({
        data: {
          tenantId: tenant.id,
          outletId: outlet.id,
          tableId: table1.id,
          token: generateOpaqueToken(18),
        },
      });

      const membership = await tx.membership.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          role: 'TENANT_OWNER',
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          action: 'TENANT_REGISTERED',
          entityType: 'Tenant',
          entityId: tenant.id,
          ipAddress: ip,
        },
      });

      return { user, tenant, restaurant, outlet, membership };
    });

    const accessToken = this.signAccessToken(result.user.id, result.tenant.id, 'TENANT_OWNER');
    const refreshToken = await this.issueRefreshToken(result.user.id, undefined, userAgent);

    return {
      accessToken,
      refreshToken,
      user: {
        id: result.user.id,
        email: result.user.email,
        fullName: result.user.fullName,
        role: 'TENANT_OWNER' as UserRole,
        tenantId: result.tenant.id,
        tenantName: result.tenant.name,
        isDemo: result.tenant.isDemo,
      },
      outlet: {
        id: result.outlet.id,
        name: result.outlet.name,
      },
    };
  }

  async login(body: unknown, ip?: string, userAgent?: string) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid login credentials format.' });
    }
    const email = parsed.data.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          include: { tenant: true },
        },
      },
    });

    if (!user || !user.isActive || !verifyPassword(parsed.data.password, user.passwordHash)) {
      await this.prisma.loginEvent.create({
        data: { userId: user?.id, email, success: false, ipAddress: ip, userAgent },
      });
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
    }

    const membership = user.memberships[0];
    if (!membership || !membership.tenant.isActive) {
      throw new UnauthorizedException({ code: 'NO_ACTIVE_TENANT', message: 'No active business membership found.' });
    }

    await this.prisma.loginEvent.create({
      data: { userId: user.id, email, success: true, ipAddress: ip, userAgent },
    });

    const accessToken = this.signAccessToken(user.id, membership.tenantId, membership.role as UserRole);
    const refreshToken = await this.issueRefreshToken(user.id, undefined, userAgent);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: membership.role as UserRole,
        tenantId: membership.tenantId,
        tenantName: membership.tenant.name,
        outletId: membership.outletId,
        isDemo: membership.tenant.isDemo,
      },
    };
  }

  async refresh(rawToken: string | undefined, userAgent?: string) {
    if (!rawToken) {
      throw new UnauthorizedException({ code: 'REFRESH_REQUIRED', message: 'Refresh token missing.' });
    }
    const tokenHash = sha256(rawToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            memberships: { where: { isActive: true }, include: { tenant: true } },
          },
        },
      },
    });

    if (!existing) {
      throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Invalid refresh token.' });
    }

    if (existing.revokedAt || existing.expiresAt < new Date()) {
      // Potential token reuse: revoke entire family
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({ code: 'REFRESH_REVOKED', message: 'Session expired or revoked. Please sign in again.' });
    }

    const membership = existing.user.memberships[0];
    if (!membership) {
      throw new UnauthorizedException({ code: 'MEMBERSHIP_INVALID', message: 'No active tenant membership.' });
    }

    await this.prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    const newRefreshToken = await this.issueRefreshToken(existing.userId, existing.familyId, userAgent);
    const accessToken = this.signAccessToken(existing.userId, membership.tenantId, membership.role as UserRole);

    return {
      accessToken,
      refreshToken: newRefreshToken,
      user: {
        id: existing.user.id,
        email: existing.user.email,
        fullName: existing.user.fullName,
        role: membership.role as UserRole,
        tenantId: membership.tenantId,
        tenantName: membership.tenant.name,
        outletId: membership.outletId,
        isDemo: membership.tenant.isDemo,
      },
    };
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return { loggedOut: true };
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
    if (existing) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { loggedOut: true };
  }
}
