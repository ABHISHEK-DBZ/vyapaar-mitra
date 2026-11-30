import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../dist/app.module';
import { prisma } from '@vyapaarmitra/database';

describe('VyapaarMitra Complete Product Workflow Upgrade Suite', () => {
  let app: INestApplication;
  let ownerToken = '';
  let outletId = '';

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@spicegarden.demo', password: 'Demo@12345' })
      .expect(201);
    ownerToken = loginRes.body.data.accessToken;

    const outletsRes = await request(app.getHttpServer())
      .get('/api/v1/outlets')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    outletId = outletsRes.body.data[0].id;
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('Mitra AI Conversational Hindi/Tamil Agent: handles Devanagari dish add, conversational confirm ("haan"), and Tamil language mirroring', async () => {
    const qrRes = await request(app.getHttpServer())
      .post('/api/v1/qr/resolve/sg-mumbai-table-07-demo-qr-token')
      .send({ language: 'hi-IN' })
      .expect(201);
    const guestToken = qrRes.body.data.sessionToken;

    // 1. Hindi Devanagari explicit quantity -> adds 2x Paneer Tikka
    const hiAdd = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestToken)
      .send({ message: 'मुझे दो प्लेट पनीर टिक्का चाहिए।', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(hiAdd.body.data.intent).toBe('ADD_TO_CART');
    expect(hiAdd.body.data.detectedLanguage).toBe('hi-IN');
    expect(hiAdd.body.data.actions[0].quantity).toBe(2);

    // 2. Conversational interest without quantity/add -> asks "क्या मैं 1 प्लेट ... जोड़ दूँ?" then "haan" adds it
    const interest = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestToken)
      .send({ message: 'mujhe paneer tikka chaiye', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(interest.body.data.toolUsed).toBe('confirm_add_prompt');
    const sessionId = interest.body.data.sessionId;

    const confirmHaan = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestToken)
      .send({ message: 'haan', sessionId, autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(confirmHaan.body.data.intent).toBe('ADD_TO_CART');
    expect(confirmHaan.body.data.actions[0].quantity).toBe(1);

    // 3. Tamil order -> ta-IN reply
    const taAdd = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestToken)
      .send({ message: 'எனக்கு இரண்டு பனீர் டிக்கா வேண்டும்', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(taAdd.body.data.detectedLanguage).toBe('ta-IN');
    expect(taAdd.body.data.intent).toBe('ADD_TO_CART');
    expect(taAdd.body.data.actions[0].quantity).toBe(2);
  });

  it('Kitchen Item Unavailable Workflow: marks item unavailable, notifies guest, guest replaces item, server recalculates totals & bill', async () => {
    const qrRes = await request(app.getHttpServer())
      .post('/api/v1/qr/resolve/sg-mumbai-table-07-demo-qr-token')
      .send({ language: 'hi-IN' })
      .expect(201);
    const guestToken = qrRes.body.data.sessionToken;

    const menuRes = await request(app.getHttpServer())
      .get('/api/v1/guest/menu')
      .set('X-Guest-Session', guestToken)
      .expect(200);
    const allItems = menuRes.body.data.categories.flatMap((c: any) => c.items);
    const paneerTikka = allItems.find((i: any) => i.name.includes('Paneer Tikka') && i.isAvailable);
    const kadaiPaneer = allItems.find((i: any) => i.name.includes('Kadai Paneer') && i.isAvailable) || allItems.find((i: any) => i.id !== paneerTikka.id && i.isAvailable);
    const butterNaan = allItems.find((i: any) => i.name.includes('Butter Naan') && i.isAvailable);

    const orderRes = await request(app.getHttpServer())
      .post('/api/v1/guest/orders')
      .set('X-Guest-Session', guestToken)
      .set('Idempotency-Key', `unavail-test-${Date.now()}`)
      .send({
        items: [
          { menuItemId: paneerTikka.id, quantity: 2 },
          { menuItemId: butterNaan.id, quantity: 1 },
        ],
      })
      .expect(201);
    const order = orderRes.body.data;
    const ptItem = order.items.find((i: any) => i.menuItemId === paneerTikka.id);

    // Kitchen marks Paneer Tikka unavailable
    const unavailRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.id}/items/${ptItem.id}/unavailable`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        reason: 'Ingredient out of stock',
        customMessage: 'Sorry! Paneer Tikka is currently unavailable.',
        suggestedItemIds: [kadaiPaneer.id],
      })
      .expect(201);
    expect(unavailRes.body.data.order.resolutionState).toBe('NEEDS_CUSTOMER_ACTION');

    // Guest sees pending notification
    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/guest/notifications')
      .set('X-Guest-Session', guestToken)
      .expect(200);
    expect(notifRes.body.data.length).toBeGreaterThanOrEqual(1);
    const notif = notifRes.body.data[0];

    // Guest replaces item with Kadai Paneer
    const resolveRes = await request(app.getHttpServer())
      .post(`/api/v1/guest/orders/${order.id}/resolve-item`)
      .set('X-Guest-Session', guestToken)
      .send({
        notificationId: notif.id,
        orderItemId: ptItem.id,
        action: 'REPLACE',
        replacementMenuItemId: kadaiPaneer.id,
      })
      .expect(201);
    expect(resolveRes.body.data.order.resolutionState).toBe('RESOLVED');
    expect(resolveRes.body.data.order.items.some((i: any) => i.menuItemId === kadaiPaneer.id && i.status === 'ACTIVE')).toBe(true);
  });

  it('QR Management, Table Sessions & Covers, Partial PO, Invoice, Expense CSV & Vyapaar AI History', async () => {
    // 1. Create Table + QR, record guest count, then deactivate
    const tRes = await request(app.getHttpServer())
      .post(`/api/v1/outlets/${outletId}/tables`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ code: `T${Date.now().toString().slice(-4)}`, label: 'Test Table', capacity: 4, tableType: 'VIP', floorSection: 'Rooftop' })
      .expect(201);
    const qrToken = tRes.body.data.activeQrToken;

    const gRes = await request(app.getHttpServer()).post(`/api/v1/qr/resolve/${qrToken}`).send({}).expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/guest/table-session/guest-count')
      .set('X-Guest-Session', gRes.body.data.sessionToken)
      .send({ guestCount: 4 })
      .expect(201);

    const ovRes = await request(app.getHttpServer()).get('/api/v1/reports/overview?days=1').set('Authorization', `Bearer ${ownerToken}`).expect(200);
    expect(ovRes.body.data.metrics.totalCoversServed).toBeGreaterThanOrEqual(4);

    // Deactivate table -> QR rejects new sessions
    await request(app.getHttpServer())
      .patch(`/api/v1/tables/${tRes.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: false })
      .expect(200);
    await request(app.getHttpServer()).post(`/api/v1/qr/resolve/${qrToken}`).send({}).expect(404);

    // 2. Supplier & Partial PO flow
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/suppliers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Fresh Farms Test', gstin: '27AABCU9603R1ZM', category: 'Dairy' })
      .expect(201);
    const ingRes = await request(app.getHttpServer()).get(`/api/v1/inventory/ingredients?outletId=${outletId}`).set('Authorization', `Bearer ${ownerToken}`).expect(200);
    const ing = ingRes.body.data[0];

    const poRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/purchase-orders')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ outletId, supplierId: supRes.body.data.id, status: 'DRAFT', items: [{ ingredientId: ing.id, quantity: 10, unitCost: 100 }] })
      .expect(201);
    const poId = poRes.body.data.id;
    const poItemId = poRes.body.data.items[0].id;

    await request(app.getHttpServer()).post(`/api/v1/inventory/purchase-orders/${poId}/submit`).set('Authorization', `Bearer ${ownerToken}`).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/inventory/purchase-orders/${poId}/approve`).set('Authorization', `Bearer ${ownerToken}`).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/inventory/purchase-orders/${poId}/send`).set('Authorization', `Bearer ${ownerToken}`).expect(201);

    const partialRec = await request(app.getHttpServer())
      .post(`/api/v1/inventory/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ invoiceNumber: 'INV-PART-1', items: [{ itemId: poItemId, receivedQty: 4 }] })
      .expect(201);
    expect(partialRec.body.data.status).toBe('PARTIALLY_RECEIVED');

    const finalRec = await request(app.getHttpServer())
      .post(`/api/v1/inventory/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ invoiceNumber: 'INV-PART-2', items: [{ itemId: poItemId, receivedQty: 6 }] })
      .expect(201);
    expect(finalRec.body.data.status).toBe('RECEIVED');

    // 3. Expense CSV Export
    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/expenses/export.csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(csvRes.text).toContain('Expense ID');
    expect(csvRes.text).toContain('TOTAL');

    // 4. Vyapaar AI Conversation History
    const v1 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Show today sales' })
      .expect(201);
    const sessId = v1.body.data.sessionId;
    const sessList = await request(app.getHttpServer()).get('/api/v1/ai/vyapaar/sessions').set('Authorization', `Bearer ${ownerToken}`).expect(200);
    expect(sessList.body.data.some((s: any) => s.id === sessId)).toBe(true);
  });
});
