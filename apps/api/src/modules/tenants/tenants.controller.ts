import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { generateOpaqueToken, hashPassword, sha256 } from '../../common/crypto.util';
import { UserRole } from '@vyapaarmitra/database';

@ApiTags('Tenants, Outlets, Tables & Staff')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller()
export class TenantsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('tenants/current')
  @RequirePermission('settings:read')
  async getCurrentTenant(@Req() req: AuthedRequest) {
    return this.prisma.tenant.findUnique({
      where: { id: req.merchant!.tenantId },
      include: {
        settings: true,
        restaurants: { include: { outlets: true } },
      },
    });
  }

  @Patch('tenants/settings')
  @RequirePermission('settings:write')
  async updateSettings(
    @Req() req: AuthedRequest,
    @Body() body: { defaultTaxRatePercent?: number; gstin?: string; fssaiLicense?: string; invoicePrefix?: string; orderPrefix?: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const updated = await this.prisma.tenantSettings.upsert({
      where: { tenantId },
      update: {
        ...(body.defaultTaxRatePercent !== undefined ? { defaultTaxRatePercent: body.defaultTaxRatePercent } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
        ...(body.fssaiLicense !== undefined ? { fssaiLicense: body.fssaiLicense } : {}),
        ...(body.invoicePrefix !== undefined ? { invoicePrefix: body.invoicePrefix } : {}),
        ...(body.orderPrefix !== undefined ? { orderPrefix: body.orderPrefix } : {}),
      },
      create: {
        tenantId,
        defaultTaxRatePercent: body.defaultTaxRatePercent ?? 5.0,
        gstin: body.gstin,
        fssaiLicense: body.fssaiLicense,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: req.merchant!.userId,
        action: 'TENANT_SETTINGS_UPDATED',
        entityType: 'TenantSettings',
        entityId: updated.id,
        afterJson: body as object,
      },
    });
    return updated;
  }

  @Get('outlets')
  async listOutlets(@Req() req: AuthedRequest) {
    return this.prisma.outlet.findMany({
      where: { tenantId: req.merchant!.tenantId },
      include: {
        tables: {
          include: { qrCodes: { where: { isActive: true }, take: 1 } },
          orderBy: { code: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Post('outlets')
  @RequirePermission('settings:write')
  async createOutlet(
    @Req() req: AuthedRequest,
    @Body() body: { name: string; address?: string; city?: string; phone?: string; taxRatePct?: number },
  ) {
    const tenantId = req.merchant!.tenantId;
    if (!body.name?.trim()) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Outlet name is required.' });
    const restaurant = await this.prisma.restaurant.findFirst({ where: { tenantId } });
    if (!restaurant) throw new NotFoundException({ code: 'RESTAURANT_NOT_FOUND', message: 'Restaurant profile not found.' });

    return this.prisma.outlet.create({
      data: {
        tenantId,
        restaurantId: restaurant.id,
        name: body.name.trim(),
        address: body.address,
        city: body.city || 'Mumbai',
        phone: body.phone,
        taxRatePct: body.taxRatePct ?? 5.0,
      },
    });
  }

  @Get('outlets/:outletId/tables')
  async listTables(@Req() req: AuthedRequest, @Param('outletId') outletId: string) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    const tables = await this.prisma.diningTable.findMany({
      where: { tenantId, outletId },
      include: { qrCodes: { where: { isActive: true }, take: 1 } },
      orderBy: { code: 'asc' },
    });
    return tables.map((t) => ({
      ...t,
      activeQrToken: t.qrCodes[0]?.token ?? null,
      qrUrl: t.qrCodes[0] ? `${customerBaseUrl}/t/${t.qrCodes[0].token}` : null,
    }));
  }

  @Post('outlets/:outletId/tables')
  @RequirePermission('settings:write')
  async createTable(
    @Req() req: AuthedRequest,
    @Param('outletId') outletId: string,
    @Body()
    body: {
      code: string;
      label: string;
      capacity?: number;
      tableType?: string;
      floorSection?: string;
      notes?: string;
      qrOrderingEnabled?: boolean;
    },
  ) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    const table = await this.prisma.diningTable.create({
      data: {
        tenantId,
        outletId,
        code: body.code.trim().toUpperCase(),
        label: body.label.trim(),
        capacity: body.capacity ?? 4,
        tableType: body.tableType || 'DINE_IN',
        floorSection: body.floorSection?.trim() || null,
        notes: body.notes?.trim() || null,
        qrOrderingEnabled: body.qrOrderingEnabled ?? true,
      },
    });

    const qr = await this.prisma.qrCode.create({
      data: {
        tenantId,
        outletId,
        tableId: table.id,
        qrType: 'TABLE',
        label: table.label,
        token: generateOpaqueToken(18),
      },
    });

    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    return { ...table, activeQrToken: qr.token, qrUrl: `${customerBaseUrl}/t/${qr.token}` };
  }

  @Post('outlets/:outletId/tables/bulk')
  @RequirePermission('settings:write')
  async createTablesBulk(
    @Req() req: AuthedRequest,
    @Param('outletId') outletId: string,
    @Body() body: { prefix?: string; startNumber: number; count: number; capacity?: number; floorSection?: string; tableType?: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    const prefix = (body.prefix || 'T').trim().toUpperCase();
    const count = Math.min(30, Math.max(1, Math.round(Number(body.count || 1))));
    const start = Math.max(1, Math.round(Number(body.startNumber || 1)));
    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    const created: unknown[] = [];

    for (let i = 0; i < count; i++) {
      const num = String(start + i).padStart(2, '0');
      const code = `${prefix}${num}`;
      const existing = await this.prisma.diningTable.findUnique({ where: { outletId_code: { outletId, code } } });
      if (existing) continue;
      const table = await this.prisma.diningTable.create({
        data: {
          tenantId,
          outletId,
          code,
          label: `Table ${num}`,
          capacity: body.capacity ?? 4,
          tableType: body.tableType || 'DINE_IN',
          floorSection: body.floorSection?.trim() || null,
        },
      });
      const qr = await this.prisma.qrCode.create({
        data: { tenantId, outletId, tableId: table.id, qrType: 'TABLE', label: table.label, token: generateOpaqueToken(18) },
      });
      created.push({ ...table, activeQrToken: qr.token, qrUrl: `${customerBaseUrl}/t/${qr.token}` });
    }
    return created;
  }

  @Get('outlets/:outletId/qrs')
  async listOutletQrs(@Req() req: AuthedRequest, @Param('outletId') outletId: string) {
    const tenantId = req.merchant!.tenantId;
    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    const qrs = await this.prisma.qrCode.findMany({
      where: { tenantId, outletId },
      include: { table: { select: { id: true, code: true, label: true, floorSection: true, isActive: true, qrOrderingEnabled: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return qrs.map((q) => ({ ...q, qrUrl: `${customerBaseUrl}/t/${q.token}` }));
  }

  @Post('outlets/:outletId/qrs')
  @RequirePermission('settings:write')
  async createCustomQr(
    @Req() req: AuthedRequest,
    @Param('outletId') outletId: string,
    @Body() body: { qrType: 'OUTLET_GENERAL' | 'MENU_ONLY' | 'CUSTOM'; label: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });
    const qr = await this.prisma.qrCode.create({
      data: {
        tenantId,
        outletId,
        qrType: body.qrType || 'OUTLET_GENERAL',
        label: body.label?.trim() || `${outlet.name} QR`,
        token: generateOpaqueToken(18),
      },
    });
    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    return { ...qr, qrUrl: `${customerBaseUrl}/t/${qr.token}` };
  }

  @Post('qrs/:qrId/revoke')
  @RequirePermission('settings:write')
  async revokeQr(@Req() req: AuthedRequest, @Param('qrId') qrId: string) {
    const tenantId = req.merchant!.tenantId;
    const qr = await this.prisma.qrCode.findFirst({ where: { id: qrId, tenantId } });
    if (!qr) throw new NotFoundException({ code: 'QR_NOT_FOUND', message: 'QR code not found.' });
    return this.prisma.qrCode.update({
      where: { id: qr.id },
      data: { isActive: false, revokedAt: new Date() },
    });
  }

  @Patch('tables/:tableId/guest-count')
  @RequirePermission('orders:write')
  async updateTableGuestCount(
    @Req() req: AuthedRequest,
    @Param('tableId') tableId: string,
    @Body() body: { guestCount: number },
  ) {
    const tenantId = req.merchant!.tenantId;
    const table = await this.prisma.diningTable.findFirst({ where: { id: tableId, tenantId } });
    if (!table) throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Table not found.' });
    const count = Math.min(30, Math.max(1, Math.round(Number(body.guestCount))));
    const source = req.merchant!.role === 'RESTAURANT_MANAGER' || req.merchant!.role === 'TENANT_OWNER' ? 'MANAGER' : 'STAFF';
    const entry = { count, source, actorUserId: req.merchant!.userId, timestamp: new Date().toISOString() };

    const active = await this.prisma.tableSession.findFirst({
      where: { tenantId, tableId: table.id, status: 'ACTIVE' },
      orderBy: { startedAt: 'desc' },
    });
    if (active) {
      const prevHist = Array.isArray(active.guestCountHistoryJson) ? (active.guestCountHistoryJson as unknown[]) : [];
      return this.prisma.tableSession.update({
        where: { id: active.id },
        data: {
          guestCount: count,
          guestCountSource: source,
          guestCountUpdatedAt: new Date(),
          guestCountHistoryJson: [...prevHist, entry] as unknown as object,
        },
      });
    }
    return this.prisma.tableSession.create({
      data: {
        tenantId,
        outletId: table.outletId,
        tableId: table.id,
        status: 'ACTIVE',
        guestCount: count,
        guestCountSource: source,
        guestCountUpdatedAt: new Date(),
        guestCountHistoryJson: [entry] as unknown as object,
      },
    });
  }

  @Post('tables/:tableId/qr/rotate')
  @RequirePermission('settings:write')
  async rotateTableQr(@Req() req: AuthedRequest, @Param('tableId') tableId: string) {
    const tenantId = req.merchant!.tenantId;
    const table = await this.prisma.diningTable.findFirst({ where: { id: tableId, tenantId } });
    if (!table) throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Table not found.' });

    const newQr = await this.prisma.$transaction(async (tx) => {
      await tx.qrCode.updateMany({
        where: { tableId: table.id, tenantId, isActive: true },
        data: { isActive: false, revokedAt: new Date() },
      });

      const created = await tx.qrCode.create({
        data: {
          tenantId,
          outletId: table.outletId,
          tableId: table.id,
          token: generateOpaqueToken(18),
          rotatedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: req.merchant!.userId,
          action: 'TABLE_QR_ROTATED',
          entityType: 'DiningTable',
          entityId: table.id,
        },
      });

      return created;
    });

    const customerBaseUrl = process.env.CUSTOMER_WEB_BASE_URL || 'http://localhost:3001';
    return { tableId: table.id, token: newQr.token, qrUrl: `${customerBaseUrl}/t/${newQr.token}` };
  }

  @Patch('tables/:tableId')
  @RequirePermission('settings:write')
  async updateTable(
    @Req() req: AuthedRequest,
    @Param('tableId') tableId: string,
    @Body()
    body: {
      label?: string;
      capacity?: number;
      isActive?: boolean;
      tableType?: string;
      floorSection?: string;
      notes?: string;
      qrOrderingEnabled?: boolean;
    },
  ) {
    const tenantId = req.merchant!.tenantId;
    const table = await this.prisma.diningTable.findFirst({ where: { id: tableId, tenantId } });
    if (!table) throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'Table not found.' });
    const updated = await this.prisma.diningTable.update({
      where: { id: table.id },
      data: {
        ...(body.label !== undefined ? { label: body.label.trim() } : {}),
        ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.tableType !== undefined ? { tableType: body.tableType } : {}),
        ...(body.floorSection !== undefined ? { floorSection: body.floorSection } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.qrOrderingEnabled !== undefined ? { qrOrderingEnabled: body.qrOrderingEnabled } : {}),
      },
    });
    if (body.isActive === false) {
      await this.prisma.qrCode.updateMany({
        where: { tableId: table.id, tenantId, isActive: true },
        data: { isActive: false, revokedAt: new Date() },
      });
    }
    return updated;
  }

  @Get('staff')
  @RequirePermission('staff:read')
  async listStaff(@Req() req: AuthedRequest) {
    const tenantId = req.merchant!.tenantId;
    const memberships = await this.prisma.membership.findMany({
      where: { tenantId },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true, isActive: true } },
        outlet: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return memberships;
  }

  @Post('staff')
  @RequirePermission('staff:write')
  async addStaffMember(
    @Req() req: AuthedRequest,
    @Body() body: { fullName: string; email: string; password: string; role: UserRole; outletId?: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const email = body.email.toLowerCase().trim();
    if (!body.fullName || !email || !body.password || body.password.length < 8) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Full name, email, and 8+ char password are required.' });
    }
    if (body.role === 'PLATFORM_SUPER_ADMIN') {
      throw new BadRequestException({ code: 'INVALID_ROLE', message: 'Cannot assign PLATFORM_SUPER_ADMIN.' });
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          email,
          fullName: body.fullName,
          passwordHash: hashPassword(body.password),
        },
      }));

    const membership = await this.prisma.membership.upsert({
      where: { tenantId_userId: { tenantId, userId: user.id } },
      update: { role: body.role, outletId: body.outletId ?? null, isActive: true },
      create: { tenantId, userId: user.id, role: body.role, outletId: body.outletId ?? null },
      include: { user: { select: { id: true, email: true, fullName: true } } },
    });

    await this.prisma.invitation.create({
      data: {
        tenantId,
        email,
        role: body.role,
        outletId: body.outletId ?? null,
        tokenHash: sha256(generateOpaqueToken(16)),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        acceptedAt: new Date(),
      },
    });

    return membership;
  }
}
