import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FulfillmentType, KitchenTicketStatus, OrderSource, OrderStatus } from '@vyapaarmitra/database';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { InventoryService } from '../inventory/inventory.service';

export interface CreateOrderInput {
  tenantId: string;
  outletId: string;
  tableId?: string | null;
  guestSessionId?: string | null;
  source: OrderSource;
  fulfillmentType: FulfillmentType;
  items: Array<{
    menuItemId: string;
    quantity: number;
    notes?: string;
    modifiers?: Array<{ name: string; priceDelta: number }>;
  }>;
  customerName?: string;
  customerPhone?: string;
  language?: string;
  specialInstructions?: string;
  idempotencyKey?: string;
  actorUserId?: string;
}

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'COMPLETED'],
  SERVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly realtime: RealtimeService,
  ) {}

  async createOrder(input: CreateOrderInput) {
    const endpoint = input.guestSessionId ? 'POST:/guest/orders' : 'POST:/orders';

    if (input.idempotencyKey) {
      const existingKey = await this.prisma.idempotencyKey.findUnique({
        where: {
          tenantId_key_endpoint: {
            tenantId: input.tenantId,
            key: input.idempotencyKey,
            endpoint,
          },
        },
      });
      if (existingKey) {
        return existingKey.responseJson;
      }
    }

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: input.outletId, tenantId: input.tenantId, isActive: true },
      include: { restaurant: { include: { tenant: { include: { settings: true } } } } },
    });
    if (!outlet) {
      throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Active outlet not found.' });
    }

    const menuItemIds = [...new Set(input.items.map((i) => i.menuItemId))];
    const dbItems = await this.prisma.menuItem.findMany({
      where: { id: { in: menuItemIds }, tenantId: input.tenantId, outletId: outlet.id, isArchived: false },
    });
    const dbMap = new Map(dbItems.map((m) => [m.id, m]));

    let subtotal = 0;
    const preparedItems = input.items.map((reqItem) => {
      const menuItem = dbMap.get(reqItem.menuItemId);
      if (!menuItem) {
        throw new BadRequestException({ code: 'MENU_ITEM_INVALID', message: `Menu item ${reqItem.menuItemId} not found in this outlet.` });
      }
      if (!menuItem.isAvailable) {
        throw new BadRequestException({ code: 'ITEM_UNAVAILABLE', message: `"${menuItem.name}" is currently out of stock.` });
      }
      const modTotal = (reqItem.modifiers ?? []).reduce((acc, m) => acc + Number(m.priceDelta || 0), 0);
      const unitPrice = Number(menuItem.price) + modTotal;
      const lineTotal = Number((unitPrice * reqItem.quantity).toFixed(2));
      subtotal += lineTotal;
      return {
        menuItemId: menuItem.id,
        itemName: menuItem.name,
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal,
        modifiersJson: reqItem.modifiers ?? [],
        notes: reqItem.notes,
      };
    });

    subtotal = Number(subtotal.toFixed(2));
    const taxRate = Number(outlet.taxRatePct ?? outlet.restaurant.tenant.settings?.defaultTaxRatePercent ?? 5);
    const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount).toFixed(2));

    const prefix = outlet.restaurant.tenant.settings?.orderPrefix || 'ORD';
    const makeOrderNumber = () => `${prefix}-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    let orderNumber = makeOrderNumber();
    let orderResult: { order: any; outbox: any } | null = null;

    const createOrderTx = (num: string) =>
      this.prisma.$transaction(async (tx) => {
      // Optional customer upsert when phone/name supplied
      let customerId: string | undefined = undefined;
      if (input.customerPhone || input.customerName) {
        const existingCustomer = input.customerPhone
          ? await tx.customer.findFirst({ where: { tenantId: input.tenantId, phone: input.customerPhone } })
          : null;
        if (existingCustomer) {
          customerId = existingCustomer.id;
        } else {
          const createdCust = await tx.customer.create({
            data: {
              tenantId: input.tenantId,
              name: input.customerName,
              phone: input.customerPhone,
              preferredLanguage: input.language ?? 'en-IN',
            },
          });
          customerId = createdCust.id;
        }
      }

      const station = await tx.kitchenStation.findFirst({ where: { outletId: outlet.id, isActive: true } });

      const createdOrder = await tx.order.create({
        data: {
          tenantId: input.tenantId,
          outletId: outlet.id,
          tableId: input.tableId ?? null,
          guestSessionId: input.guestSessionId ?? null,
          customerId,
          orderNumber: num,
          source: input.source,
          fulfillmentType: input.fulfillmentType,
          status: 'PENDING',
          paymentStatus: 'PENDING',
          subtotal,
          taxAmount,
          totalAmount,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          language: input.language ?? 'en-IN',
          specialInstructions: input.specialInstructions,
          isDemo: outlet.isDemo,
          items: { create: preparedItems },
          statusHistory: {
            create: {
              toStatus: 'PENDING',
              actorUserId: input.actorUserId,
              note: `Order created via ${input.source}`,
            },
          },
          kitchenTicket: {
            create: {
              tenantId: input.tenantId,
              outletId: outlet.id,
              stationId: station?.id ?? null,
              status: 'NEW',
            },
          },
        },
        include: {
          items: true,
          table: { select: { id: true, code: true, label: true } },
          outlet: { select: { id: true, name: true } },
          kitchenTicket: true,
        },
      });

      // Transactional recipe-based stock reservation
      await this.inventory.reserveForOrderItems(
        tx,
        input.tenantId,
        outlet.id,
        createdOrder.id,
        preparedItems.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
      );

      // Transactional outbox event (only visible once commit succeeds)
      const createdOutbox = await tx.outboxEvent.create({
        data: {
          tenantId: input.tenantId,
          outletId: outlet.id,
          eventType: 'ORDER_CREATED',
          payloadJson: {
            orderId: createdOrder.id,
            orderNumber: createdOrder.orderNumber,
            outletId: outlet.id,
            outletName: createdOrder.outlet.name,
            tableLabel: createdOrder.table?.label ?? 'Counter/Takeaway',
            source: createdOrder.source,
            status: createdOrder.status,
            totalAmount,
            itemCount: preparedItems.reduce((s, i) => s + i.quantity, 0),
          },
        },
      });

      if (input.idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            tenantId: input.tenantId,
            key: input.idempotencyKey,
            endpoint,
            statusCode: 201,
            responseJson: createdOrder as unknown as object,
          },
        });
      }

      return { order: createdOrder, outbox: createdOutbox };
      });

    for (let attempt = 0; attempt < 3 && !orderResult; attempt++) {
      try {
        orderResult = await createOrderTx(orderNumber);
      } catch (err: any) {
        if (err?.code !== 'P2002') throw err;
        if (input.idempotencyKey) {
          const existing = await this.prisma.idempotencyKey.findUnique({
            where: {
              tenantId_key_endpoint: { tenantId: input.tenantId, key: input.idempotencyKey, endpoint },
            },
          });
          if (existing) return existing.responseJson;
        }
        orderNumber = makeOrderNumber();
      }
    }
    if (!orderResult) {
      throw new BadRequestException({
        code: 'ORDER_CONFLICT',
        message: 'Could not allocate a unique order number. Please retry.',
      });
    }
    const { order, outbox } = orderResult;

    // Publish AFTER database commit
    this.realtime.publish({
      id: outbox.id,
      tenantId: input.tenantId,
      outletId: outlet.id,
      guestSessionId: input.guestSessionId,
      eventType: outbox.eventType,
      payload: outbox.payloadJson as Record<string, unknown>,
      createdAt: outbox.createdAt.toISOString(),
    });

    return order;
  }

  async updateOrderStatus(
    tenantId: string,
    orderId: string,
    newStatus: OrderStatus,
    actorUserId?: string,
    note?: string,
  ) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { kitchenTicket: true },
    });
    if (!existing) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });

    const allowed = VALID_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition order from ${existing.status} to ${newStatus}.`,
      });
    }

    const ticketStatusMap: Partial<Record<OrderStatus, KitchenTicketStatus>> = {
      ACCEPTED: 'ACCEPTED',
      PREPARING: 'PREPARING',
      READY: 'READY',
      SERVED: 'COMPLETED',
      COMPLETED: 'COMPLETED',
      CANCELLED: 'CANCELLED',
    };

    const { updated, outbox } = await this.prisma.$transaction(async (tx) => {
      const u = await tx.order.update({
        where: { id: existing.id },
        data: {
          status: newStatus,
          ...(newStatus === 'CANCELLED' ? { cancellationReason: note ?? 'Cancelled by staff' } : {}),
        },
        include: {
          items: true,
          table: { select: { id: true, code: true, label: true } },
          kitchenTicket: true,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: existing.id,
          fromStatus: existing.status,
          toStatus: newStatus,
          actorUserId,
          note,
        },
      });

      if (existing.kitchenTicket && ticketStatusMap[newStatus]) {
        await tx.kitchenTicket.update({
          where: { id: existing.kitchenTicket.id },
          data: {
            status: ticketStatusMap[newStatus],
            ...(newStatus === 'PREPARING' ? { startedAt: new Date() } : {}),
            ...(newStatus === 'READY' ? { readyAt: new Date() } : {}),
            ...(newStatus === 'COMPLETED' || newStatus === 'SERVED' ? { completedAt: new Date() } : {}),
          },
        });
      }

      // Inventory lifecycle: consume on PREPARING/COMPLETED (if still reserved), release on CANCELLED
      if (newStatus === 'PREPARING' || newStatus === 'COMPLETED') {
        await this.inventory.consumeReservationsForOrder(tx, tenantId, existing.id);
      } else if (newStatus === 'CANCELLED') {
        await this.inventory.releaseReservationsForOrder(tx, tenantId, existing.id);
      }

      const o = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: existing.outletId,
          eventType: 'ORDER_STATUS_UPDATED',
          payloadJson: {
            orderId: u.id,
            orderNumber: u.orderNumber,
            fromStatus: existing.status,
            toStatus: newStatus,
            tableLabel: u.table?.label ?? null,
          },
        },
      });

      return { updated: u, outbox: o };
    });

    this.realtime.publish({
      id: outbox.id,
      tenantId,
      outletId: existing.outletId,
      guestSessionId: existing.guestSessionId,
      eventType: outbox.eventType,
      payload: outbox.payloadJson as Record<string, unknown>,
      createdAt: outbox.createdAt.toISOString(),
    });

    return updated;
  }

  /**
   * PART 1: Kitchen Item Unavailable Workflow
   */
  async markItemUnavailable(
    tenantId: string,
    orderId: string,
    orderItemId: string,
    actorUserId: string,
    body: { reason: string; customMessage?: string; suggestedItemIds?: string[] },
  ) {
    if (!body.reason?.trim()) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Reason is required.' });
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { items: true, table: true },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found.' });

    const item = order.items.find((i) => i.id === orderItemId);
    if (!item) throw new NotFoundException({ code: 'ORDER_ITEM_NOT_FOUND', message: 'Order item not found.' });
    if (item.status !== 'ACTIVE') {
      throw new BadRequestException({ code: 'ITEM_ALREADY_HANDLED', message: `Item is already ${item.status}.` });
    }

    // Load available menu alternatives in this outlet
    const availableMenu = await this.prisma.menuItem.findMany({
      where: { tenantId, outletId: order.outletId, isAvailable: true, isArchived: false, id: { not: item.menuItemId } },
      take: 25,
    });
    const pickedIds = body.suggestedItemIds?.length
      ? availableMenu.filter((m) => body.suggestedItemIds!.includes(m.id)).map((m) => m.id)
      : availableMenu.slice(0, 3).map((m) => m.id);
    const suggestedItems = availableMenu
      .filter((m) => pickedIds.includes(m.id))
      .map((m) => ({ id: m.id, name: m.name, price: Number(m.price), isVeg: m.isVeg }));

    const staffMessage =
      body.customMessage?.trim() ||
      `Sorry! ${item.itemName} is currently unavailable (${body.reason.trim()}).${suggestedItems.length ? ` Would you like ${suggestedItems[0].name} instead?` : ''}`;

    const lang = order.language || 'en-IN';
    const translatedMessage =
      lang === 'hi-IN'
        ? `क्षमा करें! ${item.itemName} अभी उपलब्ध नहीं है (${body.reason.trim()})।${suggestedItems.length ? ` क्या आप इसकी जगह ${suggestedItems[0].name} लेना चाहेंगे?` : ''}`
        : lang === 'ta-IN'
          ? `மன்னிக்கவும்! ${item.itemName} தற்போது கிடைக்கவில்லை.${suggestedItems.length ? ` அதற்கு பதிலாக ${suggestedItems[0].name} வேண்டுமா?` : ''}`
          : lang === 'mr-IN'
            ? `क्षमस्व! ${item.itemName} सध्या उपलब्ध नाही.${suggestedItems.length ? ` त्याऐवजी ${suggestedItems[0].name} हवे का?` : ''}`
            : staffMessage;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.update({
        where: { id: item.id },
        data: {
          status: 'UNAVAILABLE',
          unavailableReason: body.reason.trim(),
          unavailableMessage: staffMessage,
          suggestedItemIds: pickedIds,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: { resolutionState: 'NEEDS_CUSTOMER_ACTION' },
        include: { items: true, table: true },
      });

      const notif = await tx.customerNotification.create({
        data: {
          tenantId,
          outletId: order.outletId,
          orderId: order.id,
          orderItemId: item.id,
          guestSessionId: order.guestSessionId,
          type: 'ITEM_UNAVAILABLE',
          title: `${item.itemName} is unavailable`,
          message: staffMessage,
          translatedMessage,
          language: lang,
          suggestedItemsJson: suggestedItems,
          status: 'PENDING',
        },
      });

      await tx.itemAvailabilityEvent.create({
        data: {
          tenantId,
          orderId: order.id,
          orderItemId: item.id,
          menuItemId: item.menuItemId,
          actorUserId,
          eventType: 'MARKED_UNAVAILABLE',
          reason: body.reason.trim(),
          message: staffMessage,
          detailsJson: { suggestedItemIds: pickedIds },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actorUserId,
          action: 'ORDER_ITEM_MARKED_UNAVAILABLE',
          entityType: 'OrderItem',
          entityId: item.id,
          afterJson: { orderId: order.id, reason: body.reason.trim(), suggestedItemIds: pickedIds },
        },
      });

      const outbox = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: order.outletId,
          eventType: 'ORDER_ITEM_UNAVAILABLE',
          payloadJson: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderItemId: item.id,
            itemName: item.itemName,
            notificationId: notif.id,
            suggestedItems,
          },
        },
      });

      return { updatedOrder, notification: notif, outbox };
    });

    this.realtime.publish({
      id: result.outbox.id,
      tenantId,
      outletId: order.outletId,
      guestSessionId: order.guestSessionId,
      eventType: 'ORDER_ITEM_UNAVAILABLE',
      payload: result.outbox.payloadJson as Record<string, unknown>,
      createdAt: result.outbox.createdAt.toISOString(),
    });

    return { order: result.updatedOrder, notification: result.notification };
  }

  /**
   * Customer resolves an unavailable item: REPLACE, REMOVE, or CANCEL_ORDER
   * Recalculates subtotal, tax, total, bill & refund adjustment atomically on server.
   */
  async resolveUnavailableItem(
    tenantId: string,
    guestSessionId: string,
    orderId: string,
    body: { orderItemId: string; notificationId?: string; action: 'REPLACE' | 'REMOVE' | 'CANCEL_ORDER'; replacementMenuItemId?: string },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, guestSessionId },
      include: { items: true, outlet: true, bill: true, kitchenTicket: true },
    });
    if (!order) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found for this session.' });

    const targetItem = order.items.find((i) => i.id === body.orderItemId);
    if (!targetItem) throw new NotFoundException({ code: 'ORDER_ITEM_NOT_FOUND', message: 'Order item not found.' });
    if (targetItem.status !== 'UNAVAILABLE') {
      throw new BadRequestException({ code: 'ITEM_NOT_UNAVAILABLE', message: 'Item is not awaiting resolution.' });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      if (body.action === 'CANCEL_ORDER') {
        if (!['PENDING', 'ACCEPTED'].includes(order.status)) {
          throw new BadRequestException({ code: 'CANNOT_CANCEL', message: 'Order is already being prepared and cannot be fully cancelled.' });
        }
        await this.inventory.releaseReservationsForOrder(tx, tenantId, order.id);
        await tx.orderItem.updateMany({ where: { orderId: order.id }, data: { status: 'CANCELLED', lineTotal: 0 } });
        const cancelled = await tx.order.update({
          where: { id: order.id },
          data: { status: 'CANCELLED', resolutionState: 'RESOLVED', cancellationReason: `Cancelled by customer after ${targetItem.itemName} was unavailable`, subtotal: 0, taxAmount: 0, totalAmount: 0 },
          include: { items: true },
        });
        if (order.kitchenTicket) {
          await tx.kitchenTicket.update({ where: { id: order.kitchenTicket.id }, data: { status: 'CANCELLED' } });
        }
        await tx.customerNotification.updateMany({
          where: { orderId: order.id, status: 'PENDING' },
          data: { status: 'RESOLVED', customerAction: 'CANCEL_ORDER', resolvedAt: new Date() },
        });
        await tx.itemAvailabilityEvent.create({
          data: { tenantId, orderId: order.id, orderItemId: targetItem.id, menuItemId: targetItem.menuItemId, eventType: 'ORDER_CANCELLED' },
        });
        const outbox = await tx.outboxEvent.create({
          data: { tenantId, outletId: order.outletId, eventType: 'ORDER_RESOLUTION_UPDATED', payloadJson: { orderId: order.id, action: 'CANCEL_ORDER' } },
        });
        return { order: cancelled, refundAdjustment: Number(order.bill?.paidAmount ?? 0), outbox };
      }

      if (body.action === 'REPLACE') {
        if (!body.replacementMenuItemId) {
          throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'replacementMenuItemId is required.' });
        }
        const replacement = await tx.menuItem.findFirst({
          where: { id: body.replacementMenuItemId, tenantId, outletId: order.outletId, isAvailable: true, isArchived: false },
        });
        if (!replacement) {
          throw new BadRequestException({ code: 'REPLACEMENT_UNAVAILABLE', message: 'Selected replacement dish is not available.' });
        }

        const unitPrice = Number(replacement.price);
        const lineTotal = Number((unitPrice * targetItem.quantity).toFixed(2));

        await tx.orderItem.update({
          where: { id: targetItem.id },
          data: { status: 'REPLACED', replacedByItemId: replacement.id, lineTotal: 0 },
        });

        await tx.orderItem.create({
          data: {
            orderId: order.id,
            menuItemId: replacement.id,
            itemName: replacement.name,
            unitPrice,
            quantity: targetItem.quantity,
            lineTotal,
            status: 'ACTIVE',
            notes: `Replacement for ${targetItem.itemName}`,
          },
        });

        await tx.itemAvailabilityEvent.create({
          data: {
            tenantId,
            orderId: order.id,
            orderItemId: targetItem.id,
            menuItemId: targetItem.menuItemId,
            eventType: 'CUSTOMER_REPLACED',
            detailsJson: { replacementMenuItemId: replacement.id, replacementName: replacement.name, quantity: targetItem.quantity },
          },
        });
      } else {
        // REMOVE
        await tx.orderItem.update({
          where: { id: targetItem.id },
          data: { status: 'CANCELLED', lineTotal: 0 },
        });
        await tx.itemAvailabilityEvent.create({
          data: {
            tenantId,
            orderId: order.id,
            orderItemId: targetItem.id,
            menuItemId: targetItem.menuItemId,
            eventType: 'CUSTOMER_REMOVED',
          },
        });
      }

      // Recalculate order totals from ACTIVE items only
      const refreshedItems = await tx.orderItem.findMany({ where: { orderId: order.id } });
      const activeSubtotal = Number(
        refreshedItems
          .filter((i) => i.status === 'ACTIVE')
          .reduce((s, i) => s + Number(i.lineTotal), 0)
          .toFixed(2),
      );
      const taxRate = Number(order.outlet.taxRatePct ?? 5);
      const discount = Math.min(Number(order.discountAmount ?? 0), activeSubtotal);
      const taxable = Math.max(0, activeSubtotal - discount);
      const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
      const totalAmount = Number((taxable + taxAmount).toFixed(2));
      const stillNeedsAction = refreshedItems.some((i) => i.status === 'UNAVAILABLE');

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          subtotal: activeSubtotal,
          taxAmount,
          discountAmount: discount,
          totalAmount,
          resolutionState: stillNeedsAction ? 'NEEDS_CUSTOMER_ACTION' : 'RESOLVED',
        },
        include: { items: true, table: true },
      });

      let refundAdjustment = 0;
      if (order.bill) {
        const paid = Number(order.bill.paidAmount ?? 0);
        refundAdjustment = paid > totalAmount ? Number((paid - totalAmount).toFixed(2)) : 0;
        await tx.bill.update({
          where: { id: order.bill.id },
          data: {
            subtotal: activeSubtotal,
            taxAmount,
            cgstAmount: Number((taxAmount / 2).toFixed(2)),
            sgstAmount: Number((taxAmount / 2).toFixed(2)),
            discountAmount: discount,
            totalAmount,
          },
        });
      }

      await tx.customerNotification.updateMany({
        where: {
          orderId: order.id,
          ...(body.notificationId ? { id: body.notificationId } : { orderItemId: targetItem.id }),
          status: 'PENDING',
        },
        data: { status: 'RESOLVED', customerAction: body.action, resolvedAt: new Date() },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: order.status,
          note: `Customer ${body.action.toLowerCase()} unavailable item ${targetItem.itemName}. New total: ₹${totalAmount.toFixed(2)}`,
        },
      });

      const outbox = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: order.outletId,
          eventType: 'ORDER_RESOLUTION_UPDATED',
          payloadJson: { orderId: order.id, orderNumber: order.orderNumber, action: body.action, totalAmount, refundAdjustment },
        },
      });

      return { order: updatedOrder, refundAdjustment, outbox };
    });

    this.realtime.publish({
      id: result.outbox.id,
      tenantId,
      outletId: order.outletId,
      guestSessionId: order.guestSessionId,
      eventType: 'ORDER_RESOLUTION_UPDATED',
      payload: result.outbox.payloadJson as Record<string, unknown>,
      createdAt: result.outbox.createdAt.toISOString(),
    });

    return { order: result.order, refundAdjustment: result.refundAdjustment };
  }
}
