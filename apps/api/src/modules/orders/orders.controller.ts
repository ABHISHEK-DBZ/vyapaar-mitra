import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrderSource, OrderStatus } from '@vyapaarmitra/database';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { OrdersService } from './orders.service';
import { createMerchantOrderSchema } from '@vyapaarmitra/validation';

@ApiTags('Orders & Kitchen Display (KDS)')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller()
export class OrdersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
  ) {}

  @Get('orders')
  @RequirePermission('orders:read')
  async listOrders(
    @Req() req: AuthedRequest,
    @Query('outletId') outletId?: string,
    @Query('status') status?: OrderStatus,
    @Query('source') source?: OrderSource,
  ) {
    return this.prisma.order.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        ...(outletId ? { outletId } : {}),
        ...(status ? { status } : {}),
        ...(source ? { source } : {}),
      },
      include: {
        items: true,
        table: { select: { id: true, code: true, label: true } },
        outlet: { select: { id: true, name: true } },
        bill: { include: { payments: true } },
        kitchenTicket: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get('orders/:id')
  @RequirePermission('orders:read')
  async getOrder(@Req() req: AuthedRequest, @Param('id') id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId: req.merchant!.tenantId },
      include: {
        items: true,
        table: true,
        outlet: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        bill: { include: { payments: true } },
        kitchenTicket: true,
      },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    return order;
  }

  @Post('orders')
  @RequirePermission('orders:write')
  async createOrder(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const parsed = createMerchantOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid order payload.', details: parsed.error.flatten() });
    }
    return this.ordersService.createOrder({
      tenantId: req.merchant!.tenantId,
      outletId: parsed.data.outletId,
      tableId: parsed.data.tableId,
      source: parsed.data.source,
      fulfillmentType: parsed.data.fulfillmentType,
      items: parsed.data.items,
      customerName: parsed.data.customerName,
      customerPhone: parsed.data.customerPhone,
      specialInstructions: parsed.data.specialInstructions,
      idempotencyKey,
      actorUserId: req.merchant!.userId,
    });
  }

  @Patch('orders/:id/status')
  @RequirePermission('orders:write')
  updateStatus(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { status: OrderStatus; note?: string },
  ) {
    return this.ordersService.updateOrderStatus(req.merchant!.tenantId, id, body.status, req.merchant!.userId, body.note);
  }

  @Post('orders/:id/items/:itemId/unavailable')
  @RequirePermission('kds:write')
  markItemUnavailable(
    @Req() req: AuthedRequest,
    @Param('id') orderId: string,
    @Param('itemId') itemId: string,
    @Body() body: { reason: string; customMessage?: string; suggestedItemIds?: string[] },
  ) {
    return this.ordersService.markItemUnavailable(req.merchant!.tenantId, orderId, itemId, req.merchant!.userId, body);
  }

  @Get('orders/:id/availability-events')
  @RequirePermission('orders:read')
  async getAvailabilityEvents(@Req() req: AuthedRequest, @Param('id') orderId: string) {
    const [events, notifications] = await Promise.all([
      this.prisma.itemAvailabilityEvent.findMany({
        where: { tenantId: req.merchant!.tenantId, orderId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.customerNotification.findMany({
        where: { tenantId: req.merchant!.tenantId, orderId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { events, notifications };
  }

  @Get('kds/tickets')
  @RequirePermission('kds:read')
  listKdsTickets(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.prisma.kitchenTicket.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        ...(outletId ? { outletId } : {}),
        status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY'] },
      },
      include: {
        order: {
          include: {
            items: true,
            table: { select: { code: true, label: true } },
            outlet: { select: { name: true } },
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });
  }

  @Patch('kds/tickets/:id/status')
  @RequirePermission('kds:write')
  async updateKdsTicket(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { status: OrderStatus; note?: string },
  ) {
    const ticket = await this.prisma.kitchenTicket.findFirst({
      where: { id, tenantId: req.merchant!.tenantId },
    });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Kitchen ticket not found.' });
    return this.ordersService.updateOrderStatus(req.merchant!.tenantId, ticket.orderId, body.status, req.merchant!.userId, body.note);
  }
}
