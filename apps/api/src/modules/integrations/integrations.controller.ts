import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Put, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IntegrationProvider, IntegrationStatus } from '@vyapaarmitra/database';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { verifyHmacSignature } from '../../common/crypto.util';

@ApiTags('Integrations, Webhooks, Privacy & Audit')
@Controller()
export class IntegrationsController {
  constructor(private readonly prisma: PrismaService) {}

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('integrations:read')
  @Get('integrations')
  listIntegrations(@Req() req: AuthedRequest) {
    return this.prisma.integration.findMany({
      where: { tenantId: req.merchant!.tenantId },
      include: { syncLogs: { orderBy: { createdAt: 'desc' }, take: 5 } },
      orderBy: { provider: 'asc' },
    });
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('integrations:write')
  @Put('integrations/:provider')
  async updateIntegration(
    @Req() req: AuthedRequest,
    @Param('provider') provider: IntegrationProvider,
    @Body() body: { status: IntegrationStatus; configJson?: Record<string, unknown> },
  ) {
    const tenantId = req.merchant!.tenantId;
    if (body.status === 'CONNECTED') {
      throw new BadRequestException({
        code: 'EXTERNAL_APPROVAL_REQUIRED',
        message: 'Cannot mark integration CONNECTED without verified partner credentials and a passing sandbox handshake.',
      });
    }
    const updated = await this.prisma.integration.upsert({
      where: { tenantId_provider: { tenantId, provider } },
      update: { status: body.status, ...(body.configJson ? { configJson: body.configJson as object } : {}) },
      create: { tenantId, provider, status: body.status, configJson: (body.configJson ?? {}) as object },
    });
    await this.prisma.syncLog.create({
      data: {
        integrationId: updated.id,
        direction: 'OUTBOUND',
        status: 'UPDATED',
        summary: `Integration status set to ${body.status}`,
      },
    });
    return updated;
  }

  /**
   * Verified & Idempotent Webhook Receiver (PSP / Zomato / Swiggy)
   */
  @Post('webhooks/:provider')
  async receiveWebhook(
    @Param('provider') provider: string,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Headers('x-webhook-event-id') eventIdHeader: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const normalized = provider.toUpperCase();
    const secretMap: Record<string, string> = {
      RAZORPAY: process.env.PSP_WEBHOOK_SECRET || 'dev_psp_webhook_secret_replace_in_prod',
      ZOMATO: process.env.ZOMATO_WEBHOOK_SECRET || 'dev_zomato_webhook_secret_replace_in_prod',
      SWIGGY: process.env.SWIGGY_WEBHOOK_SECRET || 'dev_swiggy_webhook_secret_replace_in_prod',
    };
    const secret = secretMap[normalized];
    if (!secret) {
      throw new BadRequestException({ code: 'UNKNOWN_PROVIDER', message: `Unsupported webhook provider: ${provider}` });
    }

    const rawBody = JSON.stringify(payload ?? {});
    const isValid = verifyHmacSignature(rawBody, signature, secret);
    if (!isValid) {
      throw new UnauthorizedException({ code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Webhook signature verification failed.' });
    }

    const externalEventId = eventIdHeader || String(payload?.eventId || '');
    if (!externalEventId) {
      throw new BadRequestException({ code: 'EVENT_ID_REQUIRED', message: 'Webhook event ID is required for idempotency.' });
    }

    const existing = await this.prisma.webhookEvent.findUnique({
      where: { provider_externalEventId: { provider: normalized, externalEventId } },
    });
    if (existing) {
      return { accepted: true, duplicate: true, eventId: existing.id };
    }

    const created = await this.prisma.webhookEvent.create({
      data: {
        provider: normalized,
        externalEventId,
        signatureValid: true,
        payloadJson: payload as object,
        status: 'VERIFIED_QUEUED',
      },
    });

    return { accepted: true, duplicate: false, eventId: created.id };
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @RequirePermission('audit:read')
  @Get('audit-logs')
  listAuditLogs(@Req() req: AuthedRequest) {
    return this.prisma.auditLog.findMany({
      where: { tenantId: req.merchant!.tenantId },
      include: { user: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @Get('notifications')
  listNotifications(@Req() req: AuthedRequest) {
    return this.prisma.notification.findMany({
      where: { tenantId: req.merchant!.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @Post('privacy/requests')
  createPrivacyRequest(
    @Req() req: AuthedRequest,
    @Body() body: { requester: string; requestType: 'ACCESS' | 'CORRECTION' | 'DELETION' | 'CONSENT_WITHDRAWAL'; details?: string },
  ) {
    return this.prisma.privacyRequest.create({
      data: {
        tenantId: req.merchant!.tenantId,
        requester: body.requester,
        requestType: body.requestType,
        details: body.details,
      },
    });
  }

  @ApiBearerAuth()
  @UseGuards(MerchantAuthGuard)
  @Get('privacy/requests')
  listPrivacyRequests(@Req() req: AuthedRequest) {
    return this.prisma.privacyRequest.findMany({
      where: { tenantId: req.merchant!.tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
