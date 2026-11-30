import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { SttRouterService } from './modules/ai/stt-router';
import { attachVoiceWebSocketBridge } from './modules/ai/voice-ws.bridge';
import { PrismaService } from './common/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());

  // Attach correlation requestId
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    const id = (req.headers['x-request-id'] as string) || randomUUID();
    req.requestId = id;
    res.setHeader('X-Request-Id', id);
    next();
  });

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      // Allow any port on the host IP, localhost, or configured URLs
      if (
        origin.includes('15.135.46.255') ||
        origin.includes('sslip.io') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1')
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('VyapaarMitra API')
    .setDescription('Multi-tenant SaaS API powering Mitra AI (Customer) and Vyapaar AI (Merchant Operations)')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const swaggerEnabled = process.env.ENABLE_SWAGGER === 'true' || process.env.NODE_ENV !== 'production';
  if (swaggerEnabled) {
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT || 4000);
  const httpServer = await app.listen(port);
  attachVoiceWebSocketBridge(httpServer, app.get(SttRouterService), app.get(PrismaService));
  console.log(`VyapaarMitra API listening on http://localhost:${port}/api/v1 (WS: ws://localhost:${port}/ws/voice, Swagger: http://localhost:${port}/api/docs)`);
}

bootstrap();

