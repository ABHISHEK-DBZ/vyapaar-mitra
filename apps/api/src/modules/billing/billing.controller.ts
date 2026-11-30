import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { RealtimeService } from '../../common/realtime.service';
import { createExpenseSchema, recordPaymentSchema } from '@vyapaarmitra/validation';

function makeBillNumber(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

@ApiTags('POS, Billing, Payments, Expenses & Customers')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller()
export class BillingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  @Post('billing/orders/:orderId/bill')
  @RequirePermission('pos:write')
  async generateBill(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { discountAmount?: number },
  ) {
    const tenantId = req.merchant!.tenantId;
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { outlet: true, bill: { include: { payments: true } } },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    if (order.bill) return order.bill;

    const subtotal = Number(order.subtotal);
    const rawDiscount = Number(body?.discountAmount ?? 0);
    const discount = Number.isFinite(rawDiscount) ? Math.min(Math.max(0, rawDiscount), subtotal) : 0;
    const taxable = Math.max(0, subtotal - discount);
    const taxRatePct = Number(order.outlet.taxRatePct ?? 5);
    const taxAmount = Number(((taxable * taxRatePct) / 100).toFixed(2));
    const cgstAmount = Number((taxAmount / 2).toFixed(2));
    const sgstAmount = Number((taxAmount - cgstAmount).toFixed(2));
    const serviceChargePct = Number(order.outlet.serviceChargePct ?? 0);
    const serviceChargeAmount = Number(((taxable * serviceChargePct) / 100).toFixed(2));
    const totalAmount = Number((taxable + taxAmount + serviceChargeAmount).toFixed(2));

    const settings = await this.prisma.tenantSettings.findUnique({ where: { tenantId } });
    const isGstInvoice = Boolean(order.outlet.gstin || settings?.gstin);
    const billNumber = makeBillNumber(settings?.invoicePrefix || 'INV');

    return this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { discountAmount: discount, taxAmount, totalAmount },
      });
      try {
        return await tx.bill.create({
          data: {
            tenantId,
            outletId: order.outletId,
            orderId: order.id,
            billNumber,
            subtotal,
            taxRatePct,
            taxAmount,
            cgstAmount,
            sgstAmount,
            serviceChargeAmount,
            discountAmount: discount,
            totalAmount,
            isGstInvoice,
            cashierUserId: req.merchant!.userId,
            status: 'PENDING',
          },
          include: { payments: true },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const existing = await tx.bill.findUnique({ where: { orderId: order.id }, include: { payments: true } });
          if (existing) return existing;
        }
        throw err;
      }
    });
  }

  @Get('billing/orders/:orderId/bill')
  @RequirePermission('pos:read')
  async getBill(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const bill = await this.prisma.bill.findFirst({
      where: { orderId, tenantId: req.merchant!.tenantId },
      include: {
        payments: { include: { refunds: true } },
        order: {
          include: {
            items: true,
            table: true,
            outlet: { include: { restaurant: true } },
          },
        },
      },
    });
    if (!bill) throw new NotFoundException({ code: 'BILL_NOT_FOUND', message: 'Bill has not been generated yet.' });
    const settings = await this.prisma.tenantSettings.findUnique({ where: { tenantId: req.merchant!.tenantId } });
    return {
      ...bill,
      restaurant: bill.order.outlet.restaurant,
      gstin: bill.order.outlet.gstin || settings?.gstin || null,
      invoiceFooter: bill.order.outlet.invoiceFooter || 'Thank you for dining with us!',
    };
  }

  @Post('payments')
  @RequirePermission('payments:write')
  async recordPayment(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const parsed = recordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid payment payload.', details: parsed.error.flatten() });
    }
    const tenantId = req.merchant!.tenantId;

    if (idempotencyKey) {
      const existing = await this.prisma.idempotencyKey.findUnique({
        where: { tenantId_key_endpoint: { tenantId, key: idempotencyKey, endpoint: 'POST:/payments' } },
      });
      if (existing) return existing.responseJson;
    }

    const order = await this.prisma.order.findFirst({
      where: { id: parsed.data.orderId, tenantId },
      include: { outlet: true, bill: true },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });

    // Production PSP payments cannot be marked PAID without verified webhook confirmation
    if (parsed.data.method === 'PSP_UPI' || parsed.data.method === 'PSP_CARD') {
      throw new BadRequestException({
        code: 'PSP_WEBHOOK_REQUIRED',
        message: 'Live PSP payments require verified provider webhook confirmation. Use CASH or UPI_SIMULATED/CARD_SIMULATED for local demo.',
      });
    }

    const isSimulated = parsed.data.method === 'UPI_SIMULATED' || parsed.data.method === 'CARD_SIMULATED';

    const { payment, outbox } = await this.prisma.$transaction(async (tx) => {
      let bill = order.bill;
      if (!bill) {
        const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
        bill = await tx.bill.create({
          data: {
            tenantId,
            outletId: order.outletId,
            orderId: order.id,
            billNumber: makeBillNumber(settings?.invoicePrefix || 'INV'),
            subtotal: order.subtotal,
            taxRatePct: order.outlet.taxRatePct,
            taxAmount: order.taxAmount,
            discountAmount: order.discountAmount,
            totalAmount: order.totalAmount,
            status: 'PENDING',
          },
        });
      }

      const paidSoFar = await tx.payment.findMany({ where: { billId: bill.id, status: 'PAID' } });
      const alreadyPaid = paidSoFar.reduce((s, x) => s + Number(x.amount), 0);
      const outstanding = Number(bill.totalAmount) - alreadyPaid;
      if (parsed.data.amount > outstanding + 0.001) {
        throw new BadRequestException({
          code: 'PAYMENT_EXCEEDS_BALANCE',
          message: `Payment exceeds outstanding balance of ₹${Math.max(0, outstanding).toFixed(2)}.`,
        });
      }

      const p = await tx.payment.create({
        data: {
          tenantId,
          outletId: order.outletId,
          billId: bill.id,
          method: parsed.data.method,
          status: 'PAID',
          amount: parsed.data.amount,
          isSimulated,
          provider: isSimulated ? 'SIMULATED_LOCAL_DEMO' : 'CASH_DRAWER',
          externalRef: parsed.data.externalRef || (isSimulated ? `SIM-${Date.now()}` : `CASH-${Date.now()}`),
          paidAt: new Date(),
          events: {
            create: {
              eventType: isSimulated ? 'SIMULATED_PAYMENT_RECORDED' : 'CASH_PAYMENT_RECORDED',
              payload: { recordedBy: req.merchant!.userId, isSimulated },
            },
          },
        },
      });

      const paidPayments = await tx.payment.findMany({ where: { billId: bill.id, status: 'PAID' } });
      const totalPaid = paidPayments.reduce((s, x) => s + Number(x.amount), 0);
      const isFullyPaid = totalPaid >= Number(bill.totalAmount);

      if (isFullyPaid) {
        await tx.bill.update({ where: { id: bill.id }, data: { status: 'PAID' } });
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID' } });
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: req.merchant!.userId,
          action: 'PAYMENT_RECORDED',
          entityType: 'Payment',
          entityId: p.id,
          afterJson: { method: p.method, amount: Number(p.amount), isSimulated },
        },
      });

      const o = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: order.outletId,
          eventType: 'PAYMENT_CONFIRMED',
          payloadJson: {
            paymentId: p.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            amount: Number(p.amount),
            method: p.method,
            isSimulated,
          },
        },
      });

      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            tenantId,
            key: idempotencyKey,
            endpoint: 'POST:/payments',
            statusCode: 201,
            responseJson: p as unknown as object,
          },
        });
      }

      return { payment: p, outbox: o };
    });

    this.realtime.publish({
      id: outbox.id,
      tenantId,
      outletId: order.outletId,
      guestSessionId: order.guestSessionId,
      eventType: outbox.eventType,
      payload: outbox.payloadJson as Record<string, unknown>,
      createdAt: outbox.createdAt.toISOString(),
    });

    return payment;
  }

  @Post('payments/:id/refund')
  @RequirePermission('payments:refund')
  async refundPayment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { amount: number; reason: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const payment = await this.prisma.payment.findFirst({
      where: { id, tenantId },
      include: { bill: { include: { payments: { include: { refunds: true } } } }, refunds: true },
    });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });

    const requested = Number(body?.amount);
    if (!Number.isFinite(requested) || requested <= 0) {
      throw new BadRequestException({ code: 'INVALID_REFUND_AMOUNT', message: 'Refund amount must be a positive number.' });
    }

    return this.prisma.$transaction(async (tx) => {
      const fresh = await tx.payment.findUnique({ where: { id: payment.id }, include: { refunds: true } });
      if (!fresh) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
      const alreadyRefunded = fresh.refunds.reduce((s, r) => s + Number(r.amount), 0);
      const remaining = Number(fresh.amount) - alreadyRefunded;
      if (requested > remaining + 0.001) {
        throw new BadRequestException({
          code: 'REFUND_EXCEEDS_BALANCE',
          message: `Refund amount exceeds remaining refundable balance of ₹${remaining.toFixed(2)}.`,
        });
      }

      const refund = await tx.refund.create({
        data: { tenantId, paymentId: fresh.id, amount: requested, reason: body.reason || 'Merchant refund' },
      });

      const totalRefunded = alreadyRefunded + requested;
      const newStatus = totalRefunded >= Number(fresh.amount) - 0.001 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      await tx.payment.update({ where: { id: fresh.id }, data: { status: newStatus } });

      const billPayments = await tx.payment.findMany({
        where: { billId: fresh.billId },
        include: { refunds: true },
      });
      const billPaid = billPayments.reduce((s, p) => s + Number(p.amount), 0);
      const billRefunded = billPayments.reduce(
        (s, p) => s + p.refunds.reduce((rs, r) => rs + Number(r.amount), 0),
        0,
      );
      const billStatus = billRefunded >= billPaid - 0.001 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      await tx.bill.update({ where: { id: fresh.billId }, data: { status: billStatus } });
      await tx.order.update({ where: { id: payment.bill.orderId }, data: { paymentStatus: billStatus } });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: req.merchant!.userId,
          action: 'PAYMENT_REFUNDED',
          entityType: 'Payment',
          entityId: fresh.id,
          afterJson: { refundId: refund.id, amount: requested, reason: body.reason, totalRefunded },
        },
      });
      return refund;
    });
  }

  @Get('payments/transactions')
  @RequirePermission('payments:read')
  listTransactions(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.prisma.payment.findMany({
      where: { tenantId: req.merchant!.tenantId, ...(outletId ? { outletId } : {}) },
      include: {
        bill: {
          include: {
            order: { select: { id: true, orderNumber: true, source: true, table: { select: { label: true } } } },
          },
        },
        refunds: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get('expenses')
  @RequirePermission('expenses:read')
  listExpenses(
    @Req() req: AuthedRequest,
    @Query('outletId') outletId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
  ) {
    return this.prisma.expense.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        ...(outletId ? { outletId } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(from || to
          ? {
              expenseDate: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
              },
            }
          : {}),
        ...(search?.trim()
          ? {
              OR: [
                { description: { contains: search.trim(), mode: 'insensitive' } },
                { reference: { contains: search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { category: true, outlet: { select: { name: true } } },
      orderBy: { expenseDate: 'desc' },
      take: 250,
    });
  }

  @Get('expenses/export.csv')
  @RequirePermission('expenses:read')
  async exportExpensesCsv(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Query('outletId') outletId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
  ) {
    const tenantId = req.merchant!.tenantId;
    const [restaurant, expenses] = await Promise.all([
      this.prisma.restaurant.findFirst({ where: { tenantId } }),
      this.prisma.expense.findMany({
        where: {
          tenantId,
          ...(outletId ? { outletId } : {}),
          ...(categoryId ? { categoryId } : {}),
          ...(from || to
            ? {
                expenseDate: {
                  ...(from ? { gte: new Date(from) } : {}),
                  ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
          ...(search?.trim()
            ? {
                OR: [
                  { description: { contains: search.trim(), mode: 'insensitive' } },
                  { reference: { contains: search.trim(), mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { category: true, outlet: { select: { name: true } } },
        orderBy: { expenseDate: 'desc' },
        take: 1000,
      }),
    ]);

    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const restName = restaurant?.name || 'VyapaarMitra Restaurant';
    const todayStr = new Date().toISOString().slice(0, 10);
    const totalAmount = expenses.reduce((s, e) => s + Number(e.amount), 0);

    const lines: string[] = [
      [esc('Company / Restaurant'), esc(restName)].join(','),
      [esc('Tagline'), esc('Your Business. Your Language. Your AI Partner.')].join(','),
      [esc('Report Title'), esc('Expense Register Export')].join(','),
      [esc('Export Date'), esc(todayStr)].join(','),
      [esc('Date Range'), esc(`${from || 'All'} to ${to || 'Present'}`)].join(','),
      [esc('Currency'), esc('INR')].join(','),
      [esc('Filters'), esc(`outlet=${outletId || 'All'}; category=${categoryId || 'All'}; search=${search || 'None'}`)].join(','),
      '',
      ['Expense ID', 'Date', 'Time', 'Restaurant', 'Outlet', 'Category', 'Description', 'Supplier', 'Payment Method', 'Reference Number', 'Amount', 'Currency', 'Created By', 'Status'].map(esc).join(','),
      ...expenses.map((e) => {
        const dt = new Date(e.expenseDate);
        return [
          e.id,
          dt.toISOString().slice(0, 10),
          dt.toISOString().slice(11, 19),
          restName,
          e.outlet?.name || 'Main',
          e.category?.name || 'General',
          e.description || '',
          '-',
          e.paymentMethod,
          e.reference || '-',
          Number(e.amount).toFixed(2),
          'INR',
          e.actorUserId || 'Staff',
          'RECORDED',
        ]
          .map(esc)
          .join(',');
      }),
      ['TOTAL', '', '', '', '', '', `${expenses.length} record(s)`, '', '', '', totalAmount.toFixed(2), 'INR', '', ''].map(esc).join(','),
    ];

    const safeRest = restName.replace(/[^a-zA-Z0-9]+/g, '');
    const filename = `VyapaarMitra_Expenses_${safeRest || 'Restaurant'}_${todayStr}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  }

  @Post('expenses')
  @RequirePermission('expenses:write')
  async createExpense(@Req() req: AuthedRequest, @Body() body: unknown) {
    const parsed = createExpenseSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid expense data.', details: parsed.error.flatten() });
    }
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: parsed.data.outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    const cat = await this.prisma.expenseCategory.upsert({
      where: { tenantId_name: { tenantId, name: parsed.data.categoryName.trim() } },
      update: {},
      create: { tenantId, name: parsed.data.categoryName.trim() },
    });

    const expense = await this.prisma.expense.create({
      data: {
        tenantId,
        outletId: outlet.id,
        categoryId: cat.id,
        amount: parsed.data.amount,
        description: parsed.data.description,
        paymentMethod: parsed.data.paymentMethod,
        reference: parsed.data.reference,
        expenseDate: parsed.data.expenseDate ? new Date(parsed.data.expenseDate) : new Date(),
        actorUserId: req.merchant!.userId,
      },
      include: { category: true },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: req.merchant!.userId,
        action: 'EXPENSE_CREATED',
        entityType: 'Expense',
        entityId: expense.id,
        afterJson: { amount: parsed.data.amount, category: cat.name },
      },
    });

    return expense;
  }

  @Get('customers')
  @RequirePermission('customers:read')
  listCustomers(@Req() req: AuthedRequest) {
    return this.prisma.customer.findMany({
      where: { tenantId: req.merchant!.tenantId },
      include: { _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
