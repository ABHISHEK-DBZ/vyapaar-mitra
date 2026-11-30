import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { InventoryService } from '../inventory/inventory.service';

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  @Get('overview')
  @RequirePermission('dashboard:read')
  async overview(
    @Req() req: AuthedRequest,
    @Query('outletId') outletId?: string,
    @Query('days') daysParam?: string,
  ) {
    const tenantId = req.merchant!.tenantId;
    const days = Math.min(365, Math.max(1, Number(daysParam || 30)));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const orderWhere = {
      tenantId,
      ...(outletId ? { outletId } : {}),
      createdAt: { gte: since },
    };

    const [orders, payments, expenses, lowStock, tableSessions, feedbacks] = await Promise.all([
      this.prisma.order.findMany({
        where: orderWhere,
        include: { items: true, table: { select: { label: true } }, outlet: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.findMany({
        where: { tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: since }, status: 'PAID' },
      }),
      this.prisma.expense.findMany({
        where: { tenantId, ...(outletId ? { outletId } : {}), expenseDate: { gte: since } },
      }),
      this.inventoryService.getLowStock(tenantId, outletId),
      this.prisma.tableSession.findMany({
        where: { tenantId, ...(outletId ? { outletId } : {}), startedAt: { gte: since } },
      }),
      this.prisma.feedback.findMany({
        where: { tenantId, ...(outletId ? { outletId } : {}), createdAt: { gte: since } },
      }),
    ]);

    const nonCancelled = orders.filter((o) => o.status !== 'CANCELLED');
    const pendingOrders = orders.filter((o) => ['PENDING', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
    const completedOrders = orders.filter((o) => ['SERVED', 'COMPLETED'].includes(o.status));

    // Strictly separate Paid Collections from Unpaid / Gross Order Value
    const paidCollections = Number(payments.reduce((s, p) => s + Number(p.amount), 0).toFixed(2));
    const grossOrderValue = Number(nonCancelled.reduce((s, o) => s + Number(o.totalAmount), 0).toFixed(2));
    const totalExpenses = Number(expenses.reduce((s, e) => s + Number(e.amount), 0).toFixed(2));
    const avgOrderValue = nonCancelled.length > 0 ? Number((grossOrderValue / nonCancelled.length).toFixed(2)) : 0;

    // Best sellers
    const itemAgg = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of nonCancelled) {
      for (const item of o.items) {
        const prev = itemAgg.get(item.itemName) ?? { name: item.itemName, qty: 0, revenue: 0 };
        prev.qty += item.quantity;
        prev.revenue = Number((prev.revenue + Number(item.lineTotal)).toFixed(2));
        itemAgg.set(item.itemName, prev);
      }
    }
    const bestSellers = [...itemAgg.values()].sort((a, b) => b.qty - a.qty).slice(0, 8);

    // Channel breakdown
    const channelMap = new Map<string, number>();
    for (const o of nonCancelled) {
      channelMap.set(o.source, (channelMap.get(o.source) ?? 0) + 1);
    }
    const channels = [...channelMap.entries()].map(([source, count]) => ({ source, count }));

    // Payment method breakdown
    const methodMap = new Map<string, number>();
    for (const p of payments) {
      methodMap.set(p.method, Number(((methodMap.get(p.method) ?? 0) + Number(p.amount)).toFixed(2)));
    }
    const paymentBreakdown = [...methodMap.entries()].map(([method, amount]) => ({ method, amount }));

    // Covers & Table Insights (never count QR scans — only explicit guestCount!)
    const countedSessions = tableSessions.filter((s) => typeof s.guestCount === 'number' && s.guestCount > 0);
    const totalCoversServed = countedSessions.reduce((s, x) => s + (x.guestCount || 0), 0);
    const avgCoversPerOrder = nonCancelled.length > 0 && totalCoversServed > 0 ? Number((totalCoversServed / nonCancelled.length).toFixed(2)) : 0;
    const tableOrderMap = new Map<string, number>();
    const hourMap = new Map<number, number>();
    const comboMap = new Map<string, number>();
    for (const o of nonCancelled) {
      const tLabel = o.table?.label || 'Takeaway / Counter';
      tableOrderMap.set(tLabel, (tableOrderMap.get(tLabel) ?? 0) + 1);
      const hr = new Date(o.createdAt).getHours();
      hourMap.set(hr, (hourMap.get(hr) ?? 0) + 1);
      const activeNames = [...new Set(o.items.map((i) => i.itemName))].sort();
      for (let i = 0; i < activeNames.length; i++) {
        for (let j = i + 1; j < activeNames.length; j++) {
          const key = `${activeNames[i]} + ${activeNames[j]}`;
          comboMap.set(key, (comboMap.get(key) ?? 0) + 1);
        }
      }
    }
    const ordersByTable = [...tableOrderMap.entries()].map(([table, count]) => ({ table, count })).sort((a, b) => b.count - a.count);
    const peakHours = [...hourMap.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => b.count - a.count).slice(0, 6);
    const frequentCombos = [...comboMap.entries()].map(([combo, count]) => ({ combo, count })).sort((a, b) => b.count - a.count).slice(0, 5);
    const avgFeedbackRating = feedbacks.length > 0 ? Number((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(2)) : 0;

    return {
      periodDays: days,
      metrics: {
        paidCollections,
        grossOrderValue,
        totalOrders: orders.length,
        completedOrders: completedOrders.length,
        pendingOrders: pendingOrders.length,
        cancelledOrders: orders.filter((o) => o.status === 'CANCELLED').length,
        avgOrderValue,
        totalExpenses,
        estimatedOperatingSummary: Number((paidCollections - totalExpenses).toFixed(2)),
        lowStockCount: lowStock.length,
        totalCoversServed,
        countedTableSessions: countedSessions.length,
        avgCoversPerOrder,
        feedbackCount: feedbacks.length,
        avgFeedbackRating,
      },
      disclaimer: 'Estimated operating summary reflects recorded paid collections minus recorded expenses and is not audited accounting profit. Covers reflect explicit customer or staff guest counts only.',
      bestSellers,
      channels,
      paymentBreakdown,
      ordersByTable,
      peakHours,
      frequentCombos,
      lowStockItems: lowStock.slice(0, 10),
      recentOrders: orders.slice(0, 10),
    };
  }

  @Get('export.csv')
  @RequirePermission('reports:read')
  async exportCsv(@Req() req: AuthedRequest, @Res() res: Response, @Query('outletId') outletId?: string) {
    const orders = await this.prisma.order.findMany({
      where: { tenantId: req.merchant!.tenantId, ...(outletId ? { outletId } : {}) },
      include: { table: { select: { label: true } } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const header = 'OrderNumber,CreatedAtUTC,Source,Table,Status,PaymentStatus,SubtotalINR,TaxINR,TotalINR,IsDemo\n';
    const rows = orders
      .map((o) =>
        [
          o.orderNumber,
          o.createdAt.toISOString(),
          o.source,
          o.table?.label ?? 'Counter',
          o.status,
          o.paymentStatus,
          Number(o.subtotal).toFixed(2),
          Number(o.taxAmount).toFixed(2),
          Number(o.totalAmount).toFixed(2),
          o.isDemo ? 'YES' : 'NO',
        ].join(','),
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="vyapaarmitra-orders-report.csv"');
    res.send(header + rows);
  }
}
