import { Body, Controller, Get, NotFoundException, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';

@ApiTags('Feedback & Ratings')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission('dashboard:read')
  async listFeedback(
    @Req() req: AuthedRequest,
    @Query('outletId') outletId?: string,
    @Query('status') status?: string,
    @Query('maxRating') maxRating?: string,
  ) {
    const tenantId = req.merchant!.tenantId;
    const all = await this.prisma.feedback.findMany({
      where: {
        tenantId,
        ...(outletId ? { outletId } : {}),
        ...(status ? { resolutionStatus: status } : {}),
        ...(maxRating ? { rating: { lte: Number(maxRating) } } : {}),
      },
      include: {
        order: { select: { orderNumber: true, totalAmount: true, table: { select: { label: true } } } },
        customer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const totalCount = all.length;
    const avgRating = totalCount > 0 ? Number((all.reduce((s, f) => s + f.rating, 0) / totalCount).toFixed(2)) : 0;
    const distribution = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: all.filter((f) => f.rating === star).length,
    }));
    const lowRatingAlerts = all.filter((f) => f.rating <= 2 && f.resolutionStatus !== 'RESOLVED');

    return {
      summary: {
        totalCount,
        avgRating,
        lowRatingAlertCount: lowRatingAlerts.length,
        distribution,
      },
      items: all,
    };
  }

  @Patch(':id')
  @RequirePermission('orders:write')
  async updateFeedback(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { resolutionStatus?: 'OPEN' | 'IN_REVIEW' | 'RESOLVED'; staffNote?: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const existing = await this.prisma.feedback.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException({ code: 'FEEDBACK_NOT_FOUND', message: 'Feedback record not found.' });

    const updated = await this.prisma.feedback.update({
      where: { id: existing.id },
      data: {
        ...(body.resolutionStatus ? { resolutionStatus: body.resolutionStatus } : {}),
        ...(body.staffNote !== undefined ? { staffNote: body.staffNote } : {}),
        ...(body.resolutionStatus === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: req.merchant!.userId,
        action: 'FEEDBACK_UPDATED',
        entityType: 'Feedback',
        entityId: updated.id,
        afterJson: body as object,
      },
    });

    return updated;
  }
}
