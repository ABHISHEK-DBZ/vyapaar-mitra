import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, GuestSessionGuard } from '../../common/auth.guard';
import { generateOpaqueToken } from '../../common/crypto.util';
import { OrdersService } from '../orders/orders.service';
import { createGuestOrderSchema } from '@vyapaarmitra/validation';
import { LANGUAGE_REGISTRY } from '@vyapaarmitra/i18n';

@ApiTags('Guest QR & Customer Ordering')
@Controller()
export class GuestController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
  ) {}

  @Post('qr/resolve/:token')
  async resolveQr(@Param('token') token: string, @Body() body?: { language?: string }) {
    const qr = await this.prisma.qrCode.findUnique({
      where: { token },
      include: {
        table: true,
      },
    });

    if (!qr || !qr.isActive || qr.revokedAt) {
      throw new NotFoundException({
        code: 'QR_INVALID_OR_REVOKED',
        message: 'This table QR code is invalid or has been rotated. Please scan the latest QR code on your table.',
      });
    }

    if (qr.table && (!qr.table.isActive || !qr.table.qrOrderingEnabled)) {
      throw new NotFoundException({
        code: 'TABLE_QR_DISABLED',
        message: 'QR ordering is currently disabled for this table.',
      });
    }

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: qr.outletId, tenantId: qr.tenantId, isActive: true },
      include: {
        restaurant: {
          include: {
            tenant: { include: { settings: true } },
          },
        },
      },
    });
    if (!outlet || !outlet.restaurant.tenant.isActive) {
      throw new NotFoundException({ code: 'OUTLET_INACTIVE', message: 'This restaurant outlet is not currently accepting QR orders.' });
    }

    const resolvedTable =
      qr.table ??
      (await this.prisma.diningTable.findFirst({
        where: { tenantId: qr.tenantId, outletId: qr.outletId, isActive: true },
        orderBy: { code: 'asc' },
      }));

    if (!resolvedTable) {
      throw new NotFoundException({ code: 'TABLE_NOT_FOUND', message: 'No active table found for this outlet.' });
    }

    const sessionToken = generateOpaqueToken(28);
    const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000); // 4-hour dine-in session
    const session = await this.prisma.guestSession.create({
      data: {
        tenantId: qr.tenantId,
        outletId: qr.outletId,
        tableId: resolvedTable.id,
        qrCodeId: qr.id,
        sessionToken,
        preferredLanguage: body?.language ?? 'en-IN',
        expiresAt,
      },
    });

    // Attach or create an active TableSession (guestCount remains null until customer/staff explicitly provides it — never count QR scans as people)
    let tableSession = await this.prisma.tableSession.findFirst({
      where: { tenantId: qr.tenantId, tableId: resolvedTable.id, status: 'ACTIVE' },
      orderBy: { startedAt: 'desc' },
    });
    if (!tableSession) {
      tableSession = await this.prisma.tableSession.create({
        data: {
          tenantId: qr.tenantId,
          outletId: qr.outletId,
          tableId: resolvedTable.id,
          guestSessionId: session.id,
          status: 'ACTIVE',
        },
      });
    }

    return {
      sessionToken: session.sessionToken,
      guestSessionId: session.id,
      tableSessionId: tableSession.id,
      guestCount: tableSession.guestCount,
      qrType: qr.qrType,
      expiresAt: session.expiresAt.toISOString(),
      restaurant: {
        id: outlet.restaurant.id,
        name: outlet.restaurant.name,
        description: outlet.restaurant.description,
        cuisineType: outlet.restaurant.cuisineType,
        isDemo: outlet.restaurant.tenant.isDemo,
        fssaiLicense: outlet.restaurant.tenant.settings?.fssaiLicense ?? null,
      },
      outlet: {
        id: outlet.id,
        name: outlet.name,
        city: outlet.city,
        taxRatePct: Number(outlet.taxRatePct),
      },
      table: {
        id: resolvedTable.id,
        code: resolvedTable.code,
        label: qr.qrType === 'OUTLET_GENERAL' ? (qr.label || 'Outlet QR') : resolvedTable.label,
      },
      languages: LANGUAGE_REGISTRY,
    };
  }

  @UseGuards(GuestSessionGuard)
  @Get('guest/menu')
  async getGuestMenu(@Req() req: AuthedRequest) {
    const g = req.guest!;
    const categories = await this.prisma.menuCategory.findMany({
      where: { tenantId: g.tenantId, outletId: g.outletId, isActive: true },
      include: {
        items: {
          where: { isArchived: false },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
    return {
      outletId: g.outletId,
      tableLabel: g.tableLabel,
      categories: categories.map((c) => ({
        ...c,
        items: c.items.map((item) => ({
          ...item,
          price: Number(item.price),
        })),
      })),
    };
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/orders')
  async placeGuestOrder(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const parsed = createGuestOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid order items.', details: parsed.error.flatten() });
    }
    const g = req.guest!;
    return this.ordersService.createOrder({
      tenantId: g.tenantId,
      outletId: g.outletId,
      tableId: g.tableId,
      guestSessionId: g.guestSessionId,
      source: parsed.data.source,
      fulfillmentType: 'DINE_IN',
      items: parsed.data.items,
      customerName: parsed.data.customerName,
      customerPhone: parsed.data.customerPhone,
      language: parsed.data.language,
      specialInstructions: parsed.data.specialInstructions,
      idempotencyKey,
    });
  }

  @UseGuards(GuestSessionGuard)
  @Get('guest/orders')
  async listGuestOrders(@Req() req: AuthedRequest) {
    const g = req.guest!;
    return this.prisma.order.findMany({
      where: { tenantId: g.tenantId, guestSessionId: g.guestSessionId },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        bill: { include: { payments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @UseGuards(GuestSessionGuard)
  @Get('guest/orders/:orderId')
  async getGuestOrder(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const g = req.guest!;
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId: g.tenantId, guestSessionId: g.guestSessionId },
      include: {
        items: true,
        table: { select: { label: true, code: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        bill: { include: { payments: true } },
      },
    });
    if (!order) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found in your table session.' });
    }
    return order;
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/feedback')
  async submitFeedback(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      orderId: string;
      rating: number;
      foodRating?: number;
      serviceRating?: number;
      orderingRating?: number;
      language?: string;
      comment?: string;
    },
  ) {
    const g = req.guest!;
    const order = await this.prisma.order.findFirst({
      where: { id: body.orderId, tenantId: g.tenantId, guestSessionId: g.guestSessionId },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    const clamp = (v: number | undefined, fallback?: number) =>
      v === undefined ? fallback : Math.min(5, Math.max(1, Math.round(Number(v))));
    const rating = clamp(body.rating, 5)!;

    return this.prisma.feedback.upsert({
      where: { tenantId_orderId: { tenantId: g.tenantId, orderId: order.id } },
      update: {
        rating,
        foodRating: clamp(body.foodRating),
        serviceRating: clamp(body.serviceRating),
        orderingRating: clamp(body.orderingRating),
        originalLanguage: body.language || g.preferredLanguage || 'en-IN',
        comment: body.comment,
      },
      create: {
        tenantId: g.tenantId,
        outletId: g.outletId,
        orderId: order.id,
        customerId: order.customerId,
        rating,
        foodRating: clamp(body.foodRating),
        serviceRating: clamp(body.serviceRating),
        orderingRating: clamp(body.orderingRating),
        originalLanguage: body.language || g.preferredLanguage || 'en-IN',
        comment: body.comment,
      },
    });
  }

  @UseGuards(GuestSessionGuard)
  @Get('guest/notifications')
  async getGuestNotifications(@Req() req: AuthedRequest) {
    const g = req.guest!;
    return this.prisma.customerNotification.findMany({
      where: { tenantId: g.tenantId, guestSessionId: g.guestSessionId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/orders/:orderId/resolve-item')
  resolveUnavailableItem(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body()
    body: {
      orderItemId: string;
      notificationId?: string;
      action: 'REPLACE' | 'REMOVE' | 'CANCEL_ORDER';
      replacementMenuItemId?: string;
    },
  ) {
    const g = req.guest!;
    return this.ordersService.resolveUnavailableItem(g.tenantId, g.guestSessionId, orderId, body);
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/table-session/guest-count')
  async recordGuestCount(@Req() req: AuthedRequest, @Body() body: { guestCount: number }) {
    const g = req.guest!;
    const count = Math.min(30, Math.max(1, Math.round(Number(body.guestCount))));
    if (!Number.isFinite(count) || count < 1) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Valid guestCount (>= 1) is required.' });
    }
    const active = await this.prisma.tableSession.findFirst({
      where: { tenantId: g.tenantId, tableId: g.tableId, status: 'ACTIVE' },
      orderBy: { startedAt: 'desc' },
    });
    const entry = { count, source: 'CUSTOMER', timestamp: new Date().toISOString() };
    if (active) {
      const prevHist = Array.isArray(active.guestCountHistoryJson) ? (active.guestCountHistoryJson as unknown[]) : [];
      return this.prisma.tableSession.update({
        where: { id: active.id },
        data: {
          guestCount: count,
          guestCountSource: 'CUSTOMER',
          guestCountUpdatedAt: new Date(),
          guestCountHistoryJson: [...prevHist, entry] as unknown as object,
        },
      });
    }
    return this.prisma.tableSession.create({
      data: {
        tenantId: g.tenantId,
        outletId: g.outletId,
        tableId: g.tableId,
        guestSessionId: g.guestSessionId,
        status: 'ACTIVE',
        guestCount: count,
        guestCountSource: 'CUSTOMER',
        guestCountUpdatedAt: new Date(),
        guestCountHistoryJson: [entry] as unknown as object,
      },
    });
  }

  @UseGuards(GuestSessionGuard)
  @Post('guest/privacy/consent')
  async recordGuestConsent(@Req() req: AuthedRequest, @Body() body: { purpose: string; granted: boolean }) {
    const g = req.guest!;
    return this.prisma.consentRecord.create({
      data: {
        tenantId: g.tenantId,
        guestSessionId: g.guestSessionId,
        purpose: body.purpose || 'VOICE_INTERACTION',
        granted: Boolean(body.granted),
        ipAddress: req.ip,
      },
    });
  }
}
