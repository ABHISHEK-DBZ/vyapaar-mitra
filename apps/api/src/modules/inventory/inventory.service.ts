import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@vyapaarmitra/database';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { adjustInventorySchema } from '@vyapaarmitra/validation';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async listIngredients(tenantId: string, outletId?: string) {
    const rows = await this.prisma.ingredient.findMany({
      where: { tenantId, ...(outletId ? { outletId } : {}) },
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => {
      const available = Number(r.onHandQty) - Number(r.reservedQty);
      const isLowStock = available <= Number(r.reorderLevel);
      return {
        ...r,
        onHandQty: Number(r.onHandQty),
        reservedQty: Number(r.reservedQty),
        availableQty: available,
        reorderLevel: Number(r.reorderLevel),
        unitCost: Number(r.unitCost),
        isLowStock,
      };
    });
  }

  async getLowStock(tenantId: string, outletId?: string) {
    const all = await this.listIngredients(tenantId, outletId);
    return all.filter((i) => i.isLowStock);
  }

  async adjustStock(
    tenantId: string,
    ingredientId: string,
    body: unknown,
    actorUserId?: string,
  ) {
    const parsed = adjustInventorySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid stock adjustment.', details: parsed.error.flatten() });
    }

    const existing = await this.prisma.ingredient.findFirst({ where: { id: ingredientId, tenantId } });
    if (!existing) throw new NotFoundException({ code: 'INGREDIENT_NOT_FOUND', message: 'Ingredient not found.' });

    const { updated, movement, outbox } = await this.prisma.$transaction(async (tx) => {
      const delta = parsed.data.delta;
      const affected =
        parsed.data.unitCost !== undefined
          ? await tx.$executeRaw`
              UPDATE "Ingredient"
              SET "onHandQty" = "onHandQty" + ${delta}::numeric,
                  "unitCost" = ${parsed.data.unitCost}::numeric,
                  "updatedAt" = NOW()
              WHERE id = ${existing.id} AND "tenantId" = ${tenantId}
                AND "onHandQty" + ${delta}::numeric >= "reservedQty"`
          : await tx.$executeRaw`
              UPDATE "Ingredient"
              SET "onHandQty" = "onHandQty" + ${delta}::numeric,
                  "updatedAt" = NOW()
              WHERE id = ${existing.id} AND "tenantId" = ${tenantId}
                AND "onHandQty" + ${delta}::numeric >= "reservedQty"`;

      if (affected === 0) {
        const fresh = await tx.ingredient.findUnique({ where: { id: existing.id } });
        throw new BadRequestException({
          code: 'INSUFFICIENT_STOCK',
          message: `Cannot reduce stock below reserved quantity (${Number(fresh?.reservedQty ?? existing.reservedQty)} ${existing.unit}).`,
        });
      }

      const u = await tx.ingredient.findUniqueOrThrow({ where: { id: existing.id } });
      const newOnHand = Number(u.onHandQty);
      const m = await tx.inventoryMovement.create({
        data: {
          tenantId,
          outletId: existing.outletId,
          ingredientId: existing.id,
          movementType: parsed.data.movementType,
          deltaQty: delta,
          balanceAfter: newOnHand,
          unitCost: parsed.data.unitCost ?? existing.unitCost,
          reason: parsed.data.reason,
          actorUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actorUserId,
          action: 'INVENTORY_ADJUSTED',
          entityType: 'Ingredient',
          entityId: existing.id,
          beforeJson: { onHandQty: Number(existing.onHandQty) },
          afterJson: { onHandQty: newOnHand, delta, reason: parsed.data.reason },
        },
      });
      const o = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: existing.outletId,
          eventType: 'INVENTORY_UPDATED',
          payloadJson: {
            ingredientId: u.id,
            name: u.name,
            onHandQty: newOnHand,
            reservedQty: Number(u.reservedQty),
            isLowStock: newOnHand - Number(u.reservedQty) <= Number(u.reorderLevel),
          },
        },
      });
      return { updated: u, movement: m, outbox: o };
    });

    this.realtime.publish({
      id: outbox.id,
      tenantId,
      outletId: existing.outletId,
      eventType: outbox.eventType,
      payload: outbox.payloadJson as Record<string, unknown>,
      createdAt: outbox.createdAt.toISOString(),
    });

    return { ingredient: updated, movement };
  }

  /**
   * Transactional recipe-based stock reservation called inside Order creation tx.
   */
  async reserveForOrderItems(
    tx: Prisma.TransactionClient,
    tenantId: string,
    outletId: string,
    orderId: string,
    items: Array<{ menuItemId: string; quantity: number }>,
  ) {
    const requiredByIngredient = new Map<string, number>();

    for (const item of items) {
      const recipe = await tx.recipe.findUnique({
        where: { menuItemId: item.menuItemId },
        include: { ingredients: true },
      });
      if (!recipe) continue;
      for (const ri of recipe.ingredients) {
        const needed = Number(ri.quantity) * item.quantity;
        requiredByIngredient.set(ri.ingredientId, (requiredByIngredient.get(ri.ingredientId) ?? 0) + needed);
      }
    }

    for (const [ingredientId, qtyNeeded] of requiredByIngredient.entries()) {
      const ing = await tx.ingredient.findFirst({ where: { id: ingredientId, tenantId } });
      if (!ing) continue;

      const affected = await tx.$executeRaw`
        UPDATE "Ingredient"
        SET "reservedQty" = "reservedQty" + ${qtyNeeded}::numeric, "updatedAt" = NOW()
        WHERE id = ${ing.id} AND "tenantId" = ${tenantId}
          AND "onHandQty" - "reservedQty" >= ${qtyNeeded}::numeric`;

      if (affected === 0) {
        const fresh = await tx.ingredient.findUnique({ where: { id: ing.id } });
        const available = Number(fresh?.onHandQty ?? 0) - Number(fresh?.reservedQty ?? 0);
        throw new BadRequestException({
          code: 'INSUFFICIENT_INGREDIENT_STOCK',
          message: `Insufficient stock for ingredient "${ing.name}" (available: ${available} ${ing.unit}, needed: ${qtyNeeded} ${ing.unit}).`,
        });
      }

      await tx.stockReservation.create({
        data: {
          tenantId,
          orderId,
          ingredientId: ing.id,
          quantity: qtyNeeded,
          status: 'RESERVED',
        },
      });

      await tx.inventoryMovement.create({
        data: {
          tenantId,
          outletId,
          ingredientId: ing.id,
          orderId,
          movementType: 'RESERVE',
          deltaQty: -qtyNeeded,
          balanceAfter: Number(ing.onHandQty),
          reason: `Reserved for order ${orderId}`,
        },
      });
    }
  }

  async consumeReservationsForOrder(tx: Prisma.TransactionClient, tenantId: string, orderId: string) {
    const reservations = await tx.stockReservation.findMany({
      where: { tenantId, orderId, status: 'RESERVED' },
    });
    for (const r of reservations) {
      const qty = Number(r.quantity);
      await tx.$executeRaw`
        UPDATE "Ingredient"
        SET "onHandQty" = GREATEST(0, "onHandQty" - ${qty}::numeric),
            "reservedQty" = GREATEST(0, "reservedQty" - ${qty}::numeric),
            "updatedAt" = NOW()
        WHERE id = ${r.ingredientId}`;
      const ing = await tx.ingredient.findUnique({ where: { id: r.ingredientId } });
      if (!ing) continue;
      const newOnHand = Number(ing.onHandQty);

      await tx.stockReservation.update({
        where: { id: r.id },
        data: { status: 'CONSUMED', resolvedAt: new Date() },
      });
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          outletId: ing.outletId,
          ingredientId: ing.id,
          orderId,
          movementType: 'CONSUME',
          deltaQty: -qty,
          balanceAfter: newOnHand,
          reason: `Consumed for order ${orderId}`,
        },
      });
    }
  }

  async releaseReservationsForOrder(tx: Prisma.TransactionClient, tenantId: string, orderId: string) {
    const reservations = await tx.stockReservation.findMany({
      where: { tenantId, orderId, status: 'RESERVED' },
    });
    for (const r of reservations) {
      const qty = Number(r.quantity);
      await tx.$executeRaw`
        UPDATE "Ingredient"
        SET "reservedQty" = GREATEST(0, "reservedQty" - ${qty}::numeric), "updatedAt" = NOW()
        WHERE id = ${r.ingredientId}`;
      const ing = await tx.ingredient.findUnique({ where: { id: r.ingredientId } });
      if (!ing) continue;

      await tx.stockReservation.update({
        where: { id: r.id },
        data: { status: 'RELEASED', resolvedAt: new Date() },
      });
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          outletId: ing.outletId,
          ingredientId: ing.id,
          orderId,
          movementType: 'RELEASE',
          deltaQty: qty,
          balanceAfter: Number(ing.onHandQty),
          reason: `Released reservation for cancelled order ${orderId}`,
        },
      });
    }
  }
}
