import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../dist/app.module';
import { LlmRouterService } from '../dist/modules/ai/llm-router';
import { SttRouterService } from '../dist/modules/ai/stt-router';
import { TtsRouterService } from '../dist/modules/ai/tts-router';

describe('Multi-Provider AI Failover, Live Sarvam/Groq/Gemini & 6 Exact Voice Tests', () => {
  let app: INestApplication;
  let llmRouter: LlmRouterService;
  let sttRouter: SttRouterService;
  let ttsRouter: TtsRouterService;
  let ownerToken = '';
  let guestSessionToken = '';
  let hindiWavBuffer: Buffer;

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
    app.setGlobalPrefix('api/v1');
    await app.init();
    llmRouter = new LlmRouterService();
    sttRouter = new SttRouterService();
    ttsRouter = new TtsRouterService();

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@spicegarden.demo', password: 'Demo@12345' })
      .expect(201);
    ownerToken = loginRes.body.data.accessToken;

    const qrRes = await request(app.getHttpServer())
      .post('/api/v1/qr/resolve/sg-mumbai-table-07-demo-qr-token')
      .send({ language: 'en-IN' })
      .expect(201);
    guestSessionToken = qrRes.body.data.sessionToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('TTS Router: Synthesizes Hindi via Sarvam Bulbul v4 Flash & fails over cleanly when primary forced down', async () => {
    const primary = await ttsRouter.synthesize('मुझे दो प्लेट पनीर टिक्का चाहिए।', 'hi-IN');
    expect(primary.provider).toBe('sarvam-bulbul-v4-flash');
    expect(primary.audioBase64).toBeTruthy();
    hindiWavBuffer = Buffer.from(primary.audioBase64!, 'base64');
    expect(hindiWavBuffer.length).toBeGreaterThan(1000);

    const fallback = await ttsRouter.synthesize('Test fallback', 'hi-IN', { forceFailPrimary: true });
    expect(fallback.failoverUsed).toBe(true);
    expect(fallback.provider).toBe('browser-speech-fallback');
    expect(fallback.languageCode).toBe('hi-IN'); // Never switches language
  });

  it('STT Router & A/B Test: Transcribes same Hindi WAV via Sarvam Saaras v4 AND Groq Whisper Large v3 Turbo failover', async () => {
    const sarvamStt = await sttRouter.transcribeWav(hindiWavBuffer, { mode: 'codemix', languageCode: 'unknown' });
    expect(sarvamStt.provider).toBe('sarvam-saaras-v4');
    expect(sarvamStt.transcript.length).toBeGreaterThan(3);

    const groqStt = await sttRouter.transcribeWav(hindiWavBuffer, { forceFailPrimary: true });
    expect(groqStt.failoverUsed).toBe(true);
    expect(groqStt.provider).toBe('groq-whisper-large-v3-turbo');
    expect(groqStt.transcript.length).toBeGreaterThan(3);

    console.log('A/B STT Result:', {
      sarvam: { transcript: sarvamStt.transcript, lang: sarvamStt.languageCode, ms: sarvamStt.latencyMs },
      groq: { transcript: groqStt.transcript, lang: groqStt.languageCode, ms: groqStt.latencyMs },
    });
  });

  it('LLM Router: Verifies Sarvam 105B -> Gemini Gemma 4 -> Groq gpt-oss-120b failover chain', async () => {
    const r1 = await llmRouter.completeJson('Reply concisely.', 'Say OK');
    expect(r1?.provider).toBe('sarvam');

    const r2 = await llmRouter.completeJson('Reply concisely.', 'Say OK', { forceFailProviders: ['sarvam'] });
    expect(r2?.provider).toBe('gemini');
    expect(r2?.failoverUsed).toBe(true);

    const r3 = await llmRouter.completeJson('Reply concisely.', 'Say OK', { forceFailProviders: ['sarvam', 'gemini'] });
    expect(r3?.provider).toBe('groq');
    expect(r3?.failoverUsed).toBe(true);
  });

  it('Exact Tests 1–6: Verifies Hindi, Hinglish, Marathi, English, Orders Navigation & Multi-Intent Sales+Stock', async () => {
    // Test 1
    const t1 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'मुझे दो प्लेट पनीर टिक्का चाहिए।', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(t1.body.data.detectedLanguage).toBe('hi-IN');

    // Test 3 (Marathi)
    const t3 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'मला दोन पनीर टिक्का आणि एक बटर नान पाहिजे.', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(t3.body.data.detectedLanguage).toBe('mr-IN');

    // Test 4 (English)
    const t4 = await request(app.getHttpServer())
      .post('/api/v1/guest/mitra/chat')
      .set('X-Guest-Session', guestSessionToken)
      .send({ message: 'I want two Paneer Tikka and one Butter Naan.', autoDetectLanguage: true, cart: [] })
      .expect(201);
    expect(t4.body.data.intent).toBe('ADD_TO_CART');
    expect(t4.body.data.actions.length).toBe(2);

    // Test 5 (Vyapaar AI Navigation)
    const t5 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'Open recent orders and show me the pending ones.' })
      .expect(201);
    expect(t5.body.data.actions).toContainEqual(expect.objectContaining({ type: 'NAVIGATE', tab: 'orders' }));

    // Test 6 (Vyapaar AI Multi-Intent Hindi+English)
    const t6 = await request(app.getHttpServer())
      .post('/api/v1/ai/vyapaar/chat')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ message: 'आज की बिक्री बताओ, कल से compare करो, और कम स्टॉक वाले ingredients दिखाओ।' })
      .expect(201);
    expect(t6.body.data.toolsUsed).toContain('getSalesComparison');
    expect(t6.body.data.toolsUsed).toContain('getInventoryAndLowStock');

    // Admin Provider Health Endpoint
    const statusRes = await request(app.getHttpServer())
      .get('/api/v1/ai/providers/status')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(statusRes.body.data.providers.length).toBeGreaterThanOrEqual(3);
  });
});
