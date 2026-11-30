import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { prisma } from '@vyapaarmitra/database';

const POLL_INTERVAL_MS = 3000;
const MAX_ATTEMPTS = 5;

async function processOutboxBatch() {
  const events = await prisma.outboxEvent.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: 25,
  });

  for (const ev of events) {
    try {
      // Create merchant notification for critical operational events
      if (ev.eventType === 'ORDER_CREATED') {
        const p = ev.payloadJson as { orderNumber?: string; tableLabel?: string; totalAmount?: number };
        await prisma.notification.create({
          data: {
            tenantId: ev.tenantId,
            outletId: ev.outletId,
            title: `New Order ${p.orderNumber ?? ''}`,
            message: `${p.tableLabel ?? 'Counter'} placed an order of ₹${Number(p.totalAmount ?? 0).toFixed(2)}.`,
            severity: 'INFO',
          },
        });
      } else if (ev.eventType === 'INVENTORY_UPDATED') {
        const p = ev.payloadJson as { name?: string; isLowStock?: boolean; onHandQty?: number };
        if (p.isLowStock) {
          await prisma.notification.create({
            data: {
              tenantId: ev.tenantId,
              outletId: ev.outletId,
              title: `Low Stock Alert: ${p.name ?? 'Ingredient'}`,
              message: `${p.name ?? 'Ingredient'} is at or below reorder level (${p.onHandQty ?? 0}).`,
              severity: 'WARNING',
            },
          });
        }
      }

      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), attempts: ev.attempts + 1 },
      });
    } catch (err) {
      const nextAttempts = ev.attempts + 1;
      await prisma.outboxEvent.update({
        where: { id: ev.id },
        data: {
          attempts: nextAttempts,
          status: nextAttempts >= MAX_ATTEMPTS ? 'DEAD_LETTER' : 'PENDING',
          lastError: err instanceof Error ? err.message : 'Unknown worker error',
        },
      });
    }
  }
}

async function startWorker() {
  console.log('VyapaarMitra Outbox & Background Worker started.');
  const timer = setInterval(() => {
    processOutboxBatch().catch((err) => console.error('Worker batch error:', err));
  }, POLL_INTERVAL_MS);

  const shutdown = async () => {
    clearInterval(timer);
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startWorker();
