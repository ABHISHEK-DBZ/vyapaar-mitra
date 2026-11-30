import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { createHmac } from 'crypto';
import { AppModule } from '../dist/app.module';
import { prisma } from '@vyapaarmitra/database';

describe('VyapaarMitra End-to-End Acceptance & Security Suite (Tests A–H)', () => {
  let app: INestApplication;

  let ownerToken = '';
  let kitchenToken = '';
  let guestSessionToken = '';
  let createdOrderId = '';
  let paneerTikkaId = '';
  let butterNaanId = '';

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('Health & Readiness endpoints verify live PostgreSQL connectivity', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });

  it('Test A & C: Resolves Table 07 QR without signup, chats with Mitra AI in Hindi/English, and creates exactly ONE idempotent order with recipe stock reservation', async () => {
    // 1. Resolve Table 07 QR
    const qrRes = await request(app.getHttpServer())
      .post('/api/v1/qr/resolve/sg-mumbai-table-07-demo-qr-token')
      .send({ language: 'hi-IN' })
      .expect(201);

    expect(qrRes.body.data.table.code).toBe('T07');
    expect(qrRes.body.data.restaurant.isDemo).toBe(true);
    guestSessionToken = qrRes.body.data.sessionToken;

    // 2. Ask Mitra AI in Hinglish for spicy vegetarian (Auto-Language Detection)
    const discovery = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Mujhe kuch spicy vegetarian khana hai', language: 'en-IN', autoDetectLanguage: true, cart: [] })
      .expect(201);

    expect(discovery.body.data.detectedLanguage).toBe('hi-IN');
    expect(discovery.body.data.languageConfidence).toBe('HIGH');
    expect(discovery.body.data.suggestedItems.length).toBeGreaterThan(0);
    expect(discovery.body.data.suggestedItems.every((i: any) => i.isVeg)).toBe(true);

    // 2b. Verify Marathi auto-detection
    const marathiDiscovery = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'मला काहीतरी तिखट शाकाहारी खायचं आहे', language: 'en-IN', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(marathiDiscovery.body.data.detectedLanguage).toBe('mr-IN');
    expect(marathiDiscovery.body.data.languageConfidence).toBe('HIGH');

    // 3. Order Two Paneer Tikka and one Butter Naan
    const orderChat = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Two Paneer Tikka and one Butter Naan', language: 'hi-IN', cart: [] })
      .expect(201);

    const updates = orderChat.body.data.cartUpdates as Array<{ menuItemId: string; name: string; quantity: number; price: number }>;
    const pt = updates.find((u) => u.name === 'Paneer Tikka');
    const bn = updates.find((u) => u.name === 'Butter Naan');
    expect(pt?.quantity).toBe(2);
    expect(bn?.quantity).toBe(1);
    paneerTikkaId = pt!.menuItemId;
    butterNaanId = bn!.menuItemId;

    // 4. Double-tap order submission with same Idempotency-Key -> MUST create single order
    const idemKey = `test-t07-${Date.now()}`;
    const payload = {
      items: [
        { menuItemId: paneerTikkaId, quantity: 2 },
        { menuItemId: butterNaanId, quantity: 1 },
      ],
      language: 'hi-IN',
      source: 'MITRA_QR',
    };

    const firstOrder = await request(app.getHttpServer())
      .post('/api/v1/guest/orders')
      .set('X-Guest-Session', guestSessionToken)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(201);

    const duplicateOrder = await request(app.getHttpServer())
      .post('/api/v1/guest/orders')
      .set('X-Guest-Session', guestSessionToken)
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(201);

    expect(firstOrder.body.data.id).toBe(duplicateOrder.body.data.id);
    createdOrderId = firstOrder.body.data.id;

    // Verify exact DB totals (290*2 + 75 = 655; 5% tax = 32.75; total = 687.75)
    expect(Number(firstOrder.body.data.subtotal)).toBe(655);
    expect(Number(firstOrder.body.data.totalAmount)).toBe(687.75);

    // Verify stock reservations & transactional outbox event in PostgreSQL
    const reservations = await prisma.stockReservation.findMany({ where: { orderId: createdOrderId } });
    expect(reservations.length).toBeGreaterThanOrEqual(4);

    const outbox = await prisma.outboxEvent.findFirst({
      where: { eventType: 'ORDER_CREATED', payloadJson: { path: ['orderId'], equals: createdOrderId } },
    });
    expect(outbox).toBeTruthy();
  });

  it('Test D & E: Owner sees Table 07 order in KDS, progresses it to COMPLETED, queries Vyapaar AI, and executes confirmed stock restock', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@spicegarden.demo', password: 'Demo@12345' })
      .expect(201);
    ownerToken = loginRes.body.data.accessToken;

    // KDS shows new Table 07 ticket
    const kdsRes = await request(app.getHttpServer())
      .get('/api/v1/kds/tickets')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const ticket = kdsRes.body.data.find((t: any) => t.orderId === createdOrderId);
    expect(ticket).toBeTruthy();

    // Advance KDS: ACCEPTED -> PREPARING -> READY -> COMPLETED
    for (const nextStatus of ['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED']) {
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${createdOrderId}/status`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status: nextStatus })
        .expect(200);
    }

    // Verify reservations converted to CONSUMED
    const consumed = await prisma.stockReservation.findMany({ where: { orderId: createdOrderId, status: 'CONSUMED' } });
    expect(consumed.length).toBeGreaterThanOrEqual(4);

    // Guest sees updated status COMPLETED
    const guestOrder = await request(app.getHttpServer())
      .get(`/api/v1/guest/orders/${createdOrderId}`)
      .set('X-Guest-Session', guestSessionToken)
      .expect(200);
    expect(guestOrder.body.data.status).toBe('COMPLETED');

    // Vyapaar AI real DB query for Table 07
    const tableQuery = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Show orders from Table 07' })
      .expect(201);
    expect(tableQuery.body.data.reply).toContain('Table 07');

    // Vyapaar AI write confirmation flow: Add 5 kg of paneer to stock
    const beforePaneer = await prisma.ingredient.findFirst({ where: { name: 'Paneer' } });
    const stockReq = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Add 5 kg of paneer to stock' })
      .expect(201);
    expect(stockReq.body.data.pendingAction?.actionId).toBeTruthy();

    // Before confirm, stock MUST be unchanged
    const midPaneer = await prisma.ingredient.findFirst({ where: { id: beforePaneer!.id } });
    expect(Number(midPaneer!.onHandQty)).toBe(Number(beforePaneer!.onHandQty));

    // Confirm write operation
    const confirmRes = await request(app.getHttpServer())
      .post(`/api/v1/ai/vyapaar/confirm/${stockReq.body.data.pendingAction.actionId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    expect(confirmRes.body.data.newOnHandQty).toBe(Number(beforePaneer!.onHandQty) + 5000);
  });

  it('Test F: Payment correctness, simulated labelling, and HMAC webhook verification + deduplication', async () => {
    // Live PSP cannot be marked paid manually without webhook
    await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ orderId: createdOrderId, method: 'PSP_UPI', amount: 687.75 })
      .expect(400);

    // Record clearly labelled simulated UPI demo payment
    const payRes = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', `pay-test-${createdOrderId}`)
      .send({ orderId: createdOrderId, method: 'UPI_SIMULATED', amount: 687.75 })
      .expect(201);
    expect(payRes.body.data.isSimulated).toBe(true);
    expect(payRes.body.data.status).toBe('PAID');

    // Webhook signature rejection & valid deduplication
    const webhookBody = { eventId: `evt-${Date.now()}`, type: 'payment.captured', amount: 687.75 };
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('x-webhook-signature', 'invalid-sig')
      .send(webhookBody)
      .expect(401);

    const secret = process.env.PSP_WEBHOOK_SECRET || 'dev_psp_webhook_secret_replace_in_prod';
    const validSig = createHmac('sha256', secret).update(JSON.stringify(webhookBody)).digest('hex');

    const firstWh = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('x-webhook-signature', validSig)
      .send(webhookBody)
      .expect(201);
    expect(firstWh.body.data.duplicate).toBe(false);

    const replayWh = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('x-webhook-signature', validSig)
      .send(webhookBody)
      .expect(201);
    expect(replayWh.body.data.duplicate).toBe(true);
  });

  it('Test G: Multi-tenant isolation (Tenant B cannot access Spice Garden) & RBAC enforcement (Kitchen blocked from finance)', async () => {
    // 1. Register brand-new Tenant B
    const uniqueEmail = `owner-${Date.now()}@royalbiryani.test`;
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Tenant B Owner',
        email: uniqueEmail,
        password: 'StrongPassword@123',
        businessName: 'Royal Biryani House',
        outletName: 'Delhi Outlet',
        city: 'Delhi',
      })
      .expect(201);
    const tenantBToken = regRes.body.data.accessToken;

    // Tenant B cannot see Spice Garden orders or access Spice Garden order by ID
    const tenantBOrders = await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(200);
    expect(tenantBOrders.body.data.length).toBe(0);

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${createdOrderId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    // 2. Kitchen staff RBAC check
    const kitchenLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'kitchen@spicegarden.demo', password: 'Demo@12345' })
      .expect(201);
    kitchenToken = kitchenLogin.body.data.accessToken;

    await request(app.getHttpServer())
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/tenants/current')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(403);
  });

  it('Feedback System, Multi-Intent Long Speech Vyapaar AI & Purchase Order Flow', async () => {
    // 1. Guest submits multi-dimension feedback on completed order (enforces 1 per order)
    const fbRes = await request(app.getHttpServer())
      .post('/api/v1/guest/feedback')
      .set('X-Guest-Session', guestSessionToken)
      .send({
        orderId: createdOrderId,
        rating: 5,
        foodRating: 5,
        serviceRating: 4,
        orderingRating: 5,
        language: 'hi-IN',
        comment: 'Bahut badhiya Paneer Tikka!',
      })
      .expect(201);
    expect(fbRes.body.data.originalLanguage).toBe('hi-IN');

    // Merchant views feedback dashboard & updates resolution status
    const fbList = await request(app.getHttpServer())
      .get('/api/v1/feedback')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(fbList.body.data.summary.totalCount).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .patch(`/api/v1/feedback/${fbRes.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ resolutionStatus: 'RESOLVED', staffNote: 'Thanked guest' })
      .expect(200);

    // 2. Multi-intent 30-60s long-speech Vyapaar AI command
    const longSpeech = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        message:
          "Show me today's revenue, compare it with yesterday, show all pending orders, check paneer and tomato stock, tell me which items need purchase, and prepare a report.",
      })
      .expect(201);
    expect(longSpeech.body.data.toolsUsed).toContain('getSalesComparison');
    expect(longSpeech.body.data.toolsUsed).toContain('getPendingOrders');
    expect(longSpeech.body.data.toolsUsed).toContain('getInventoryAndLowStock');

    // 3. Vyapaar AI Purchase Order confirmation & receiving
    const ing = await prisma.ingredient.findFirst();
    if (ing) {
      await prisma.ingredient.update({
        where: { id: ing.id },
        data: { onHandQty: 0, reorderLevel: Math.max(100, Number(ing.reorderLevel)) },
      });
    }
    const poReq = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Create a purchase order for the low-stock ingredients.' })
      .expect(201);
    expect(poReq.body.data.pendingAction?.toolName).toBe('createLowStockPurchaseOrder');

    await request(app.getHttpServer())
      .post(`/api/v1/ai/vyapaar/confirm/${poReq.body.data.pendingAction.actionId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);

    const poList = await request(app.getHttpServer())
      .get('/api/v1/inventory/purchase-orders')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(poList.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('Exact Scenario Regression: Mitra AI Cart Actions (do plate, teen kar do, remove, view, recommend, confirm) & Vyapaar AI Navigation ("Open orders", "Open latest order", "Paanch kilo atta", RBAC)', async () => {
    // --- MITRA AI ---
    // 1. "Paneer ke options batao"
    const s1 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Paneer ke options batao', language: 'en-IN', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(s1.body.data.intent).toBe('SEARCH_MENU_ITEM');
    expect(s1.body.data.suggestedItems.some((i: any) => i.name === 'Paneer Tikka')).toBe(true);
    const sid = s1.body.data.sessionId;

    // 2. "Paneer Tikka ke do plate add kar do" -> ADD_TO_CART with qty = 2
    const s2 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Paneer Tikka ke do plate add kar do', sessionId: sid, cart: [] })
      .expect(201);
    expect(s2.body.data.intent).toBe('ADD_TO_CART');
    expect(s2.body.data.actions[0].type).toBe('ADD_TO_CART');
    expect(s2.body.data.actions[0].quantity).toBe(2);
    expect(s2.body.data.actions[0].menuItemId).toBe(paneerTikkaId);

    // 3. "Ek Butter Naan bhi add karo"
    const s3 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Ek Butter Naan bhi add karo', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 2 }] })
      .expect(201);
    expect(s3.body.data.intent).toBe('ADD_TO_CART');
    expect(s3.body.data.actions[0].quantity).toBe(1);

    // 4. "Paneer Tikka teen kar do" -> UPDATE_CART_ITEM (SET_CART_QTY = 3)
    const s4 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Paneer Tikka teen kar do', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 2 }, { menuItemId: butterNaanId, quantity: 1 }] })
      .expect(201);
    expect(s4.body.data.intent).toBe('UPDATE_CART_ITEM');
    expect(s4.body.data.actions[0].type).toBe('SET_CART_QTY');
    expect(s4.body.data.actions[0].quantity).toBe(3);

    // 5. "One Paneer Tikka remove karo" -> REMOVE_FROM_CART
    const s5 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'One Paneer Tikka remove karo', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 3 }] })
      .expect(201);
    expect(s5.body.data.intent).toBe('REMOVE_FROM_CART');
    expect(s5.body.data.actions[0].type).toBe('REMOVE_FROM_CART');

    // 6. "Cart mein kya hai?" -> VIEW_CART
    const s6 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Cart mein kya hai?', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 2 }, { menuItemId: butterNaanId, quantity: 1 }] })
      .expect(201);
    expect(s6.body.data.intent).toBe('VIEW_CART');
    expect(s6.body.data.reply).toContain('Paneer Tikka');

    // 7. "Is restaurant ki sabse achhi dish kaunsi hai?" -> GET_RECOMMENDATIONS
    const s7 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Is restaurant ki sabse achhi dish kaunsi hai?', sessionId: sid, cart: [] })
      .expect(201);
    expect(s7.body.data.intent).toBe('GET_RECOMMENDATIONS');
    expect(s7.body.data.suggestedItems.length).toBeGreaterThan(0);

    // 8. "Order confirm karo" -> PREPARE_ORDER, then "Haan" -> CONFIRM_ORDER
    const s8 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Order confirm karo', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 2 }] })
      .expect(201);
    expect(s8.body.data.intent).toBe('PREPARE_ORDER');
    expect(s8.body.data.readyToConfirm).toBe(true);

    const s9 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'Haan', sessionId: sid, cart: [{ menuItemId: paneerTikkaId, quantity: 2 }] })
      .expect(201);
    expect(s9.body.data.intent).toBe('CONFIRM_ORDER');
    expect(s9.body.data.shouldPlaceOrder).toBe(true);

    // --- VYAPAAR AI ---
    // 1. "Open orders" -> NAVIGATE to orders
    const v1 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Open orders' })
      .expect(201);
    expect(v1.body.data.intent).toBe('NAVIGATE_TO_MODULE');
    expect(v1.body.data.actions).toContainEqual(expect.objectContaining({ type: 'NAVIGATE', tab: 'orders' }));

    // 2. "Show today's received orders" -> NAVIGATE with today filter
    const v2 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: "Show today's received orders" })
      .expect(201);
    expect(v2.body.data.actions[0].filters?.date).toBe('today');

    // 3. "Open latest order" -> OPEN_RECORD + OPEN_ORDER_DETAIL
    const v3 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Open latest order' })
      .expect(201);
    expect(v3.body.data.intent).toBe('OPEN_RECORD');
    expect(v3.body.data.actions).toContainEqual(expect.objectContaining({ type: 'OPEN_ORDER_DETAIL' }));

    // 4. "Paanch kilo atta add karo" -> resolves Maida/Flour, normalizes 5 kg = 5000 g, confirms & updates DB
    const beforeFlour = await prisma.ingredient.findFirst({ where: { name: { contains: 'Flour' } } });
    const v4 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Paanch kilo atta add karo' })
      .expect(201);
    expect(v4.body.data.pendingAction?.toolName).toBe('adjustInventoryStock');

    const v4Confirm = await request(app.getHttpServer())
      .post(`/api/v1/ai/vyapaar/confirm/${v4.body.data.pendingAction.actionId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    expect(v4Confirm.body.data.newOnHandQty).toBe(Number(beforeFlour!.onHandQty) + 5000);

    // 5. Unauthorized role (Kitchen Staff) cannot navigate to expenses via Vyapaar AI
    await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ message: 'Open expenses' })
      .expect(403);
  });
});
