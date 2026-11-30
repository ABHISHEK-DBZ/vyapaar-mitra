import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { RealtimeService } from '../../common/realtime.service';
import { createMenuItemSchema } from '@vyapaarmitra/validation';

@ApiTags('Menu & Catalog')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller('menu')
export class MenuController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  @Get('categories')
  @RequirePermission('menu:read')
  async listCategories(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.prisma.menuCategory.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        ...(outletId ? { outletId } : {}),
      },
      include: {
        items: {
          where: { isArchived: false },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }

  @Post('categories')
  @RequirePermission('menu:write')
  async createCategory(
    @Req() req: AuthedRequest,
    @Body() body: { outletId: string; name: string; description?: string; sortOrder?: number },
  ) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: body.outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    return this.prisma.menuCategory.create({
      data: {
        tenantId,
        outletId: outlet.id,
        name: body.name.trim(),
        description: body.description,
        sortOrder: body.sortOrder ?? 10,
      },
    });
  }

  @Get('items')
  @RequirePermission('menu:read')
  async listItems(
    @Req() req: AuthedRequest,
    @Query('outletId') outletId?: string,
    @Query('search') search?: string,
  ) {
    return this.prisma.menuItem.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        isArchived: false,
        ...(outletId ? { outletId } : {}),
        ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        recipe: { include: { ingredients: { include: { ingredient: { select: { id: true, name: true, unit: true } } } } } },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    });
  }

  @Post('items')
  @RequirePermission('menu:write')
  async createItem(@Req() req: AuthedRequest, @Body() body: unknown) {
    const parsed = createMenuItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid menu item payload.', details: parsed.error.flatten() });
    }
    const tenantId = req.merchant!.tenantId;
    const category = await this.prisma.menuCategory.findFirst({
      where: { id: parsed.data.categoryId, tenantId },
    });
    if (!category) throw new NotFoundException({ code: 'CATEGORY_NOT_FOUND', message: 'Menu category not found.' });

    return this.prisma.menuItem.create({
      data: {
        tenantId,
        outletId: category.outletId,
        categoryId: category.id,
        name: parsed.data.name,
        description: parsed.data.description,
        price: parsed.data.price,
        isVeg: parsed.data.isVeg,
        spiceLevel: parsed.data.spiceLevel,
        prepTimeMins: parsed.data.prepTimeMins,
        isAvailable: parsed.data.isAvailable,
        allergens: parsed.data.allergens,
        imageUrl: parsed.data.imageUrl || null,
      },
    });
  }

  @Patch('items/:id/availability')
  @RequirePermission('menu:write')
  async toggleAvailability(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { isAvailable: boolean },
  ) {
    const tenantId = req.merchant!.tenantId;
    const existing = await this.prisma.menuItem.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException({ code: 'MENU_ITEM_NOT_FOUND', message: 'Menu item not found.' });

    const { updated, outbox } = await this.prisma.$transaction(async (tx) => {
      const u = await tx.menuItem.update({
        where: { id: existing.id },
        data: { isAvailable: Boolean(body.isAvailable) },
      });
      const o = await tx.outboxEvent.create({
        data: {
          tenantId,
          outletId: existing.outletId,
          eventType: 'MENU_AVAILABILITY_UPDATED',
          payloadJson: { menuItemId: u.id, name: u.name, isAvailable: u.isAvailable },
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: req.merchant!.userId,
          action: 'MENU_AVAILABILITY_UPDATED',
          entityType: 'MenuItem',
          entityId: u.id,
          beforeJson: { isAvailable: existing.isAvailable },
          afterJson: { isAvailable: u.isAvailable },
        },
      });
      return { updated: u, outbox: o };
    });

    this.realtime.publish({
      id: outbox.id,
      tenantId,
      outletId: existing.outletId,
      eventType: outbox.eventType,
      payload: outbox.payloadJson as Record<string, unknown>,
      createdAt: outbox.createdAt.toISOString(),
    });

    return updated;
  }

  @Delete('items/:id')
  @RequirePermission('menu:write')
  async archiveItem(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = req.merchant!.tenantId;
    const existing = await this.prisma.menuItem.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException({ code: 'MENU_ITEM_NOT_FOUND', message: 'Menu item not found.' });
    return this.prisma.menuItem.update({
      where: { id: existing.id },
      data: { isArchived: true, isAvailable: false },
    });
  }
}
