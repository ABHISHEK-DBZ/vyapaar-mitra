import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaService } from './common/prisma.service';
import { RealtimeService } from './common/realtime.service';
import { GlobalExceptionFilter, ResponseEnvelopeInterceptor } from './common/http-envelope';
import { GuestSessionGuard, MerchantAuthGuard } from './common/auth.guard';
import { HealthController } from './modules/health/health.controller';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { TenantsController } from './modules/tenants/tenants.controller';
import { MenuController } from './modules/menu/menu.controller';
import { InventoryController } from './modules/inventory/inventory.controller';
import { InventoryService } from './modules/inventory/inventory.service';
import { OrdersController } from './modules/orders/orders.controller';
import { OrdersService } from './modules/orders/orders.service';
import { BillingController } from './modules/billing/billing.controller';
import { ReportsController } from './modules/reports/reports.controller';
import { GuestController } from './modules/guest/guest.controller';
import { RealtimeController } from './modules/realtime/realtime.controller';
import { AiController } from './modules/ai/ai.controller';
import { AiService } from './modules/ai/ai.service';
import { SttRouterService } from './modules/ai/stt-router';
import { LlmRouterService } from './modules/ai/llm-router';
import { TtsRouterService } from './modules/ai/tts-router';
import { IntegrationsController } from './modules/integrations/integrations.controller';
import { FeedbackController } from './modules/feedback/feedback.controller';

@Module({
  controllers: [
    HealthController,
    AuthController,
    TenantsController,
    MenuController,
    InventoryController,
    OrdersController,
    BillingController,
    ReportsController,
    GuestController,
    RealtimeController,
    AiController,
    IntegrationsController,
    FeedbackController,
  ],
  providers: [
    PrismaService,
    RealtimeService,
    MerchantAuthGuard,
    GuestSessionGuard,
    AuthService,
    InventoryService,
    OrdersService,
    SttRouterService,
    LlmRouterService,
    TtsRouterService,
    AiService,
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule {}
