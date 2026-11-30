import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma.service';
import { AuthedRequest, MerchantAuthGuard, RequirePermission } from '../../common/auth.guard';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory, Suppliers & Recipes')
@ApiBearerAuth()
@UseGuards(MerchantAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  @Get('suppliers')
  @RequirePermission('inventory:read')
  listSuppliers(@Req() req: AuthedRequest) {
    return this.prisma.supplier.findMany({
      where: { tenantId: req.merchant!.tenantId },
      include: { _count: { select: { ingredients: true, purchaseOrders: true } } },
      orderBy: { name: 'asc' },
    });
  }

  @Get('suppliers/:id')
  @RequirePermission('inventory:read')
  async getSupplier(@Req() req: AuthedRequest, @Param('id') id: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId: req.merchant!.tenantId },
      include: {
        ingredients: { select: { id: true, name: true, unit: true, onHandQty: true, unitCost: true } },
        purchaseOrders: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!supplier) throw new NotFoundException({ code: 'SUPPLIER_NOT_FOUND', message: 'Supplier not found.' });
    return supplier;
  }

  @Post('suppliers')
  @RequirePermission('inventory:write')
  createSupplier(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      name: string;
      contactName?: string;
      phone?: string;
      email?: string;
      address?: string;
      gstin?: string;
      category?: string;
      notes?: string;
    },
  ) {
    return this.prisma.supplier.create({
      data: {
        tenantId: req.merchant!.tenantId,
        name: body.name,
        contactName: body.contactName,
        phone: body.phone,
        email: body.email,
        address: body.address,
        gstin: body.gstin,
        category: body.category,
        notes: body.notes,
      },
    });
  }

  @Patch('suppliers/:id')
  @RequirePermission('inventory:write')
  async updateSupplier(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      contactName?: string;
      phone?: string;
      email?: string;
      address?: string;
      gstin?: string;
      category?: string;
      notes?: string;
      isActive?: boolean;
    },
  ) {
    const existing = await this.prisma.supplier.findFirst({ where: { id, tenantId: req.merchant!.tenantId } });
    if (!existing) throw new NotFoundException({ code: 'SUPPLIER_NOT_FOUND', message: 'Supplier not found.' });
    return this.prisma.supplier.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.contactName !== undefined ? { contactName: body.contactName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
  }

  @Get('ingredients')
  @RequirePermission('inventory:read')
  listIngredients(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.inventoryService.listIngredients(req.merchant!.tenantId, outletId);
  }

  @Post('ingredients')
  @RequirePermission('inventory:write')
  async createIngredient(
    @Req() req: AuthedRequest,
    @Body() body: { outletId: string; name: string; unit: string; onHandQty?: number; reorderLevel?: number; unitCost?: number; supplierId?: string },
  ) {
    const tenantId = req.merchant!.tenantId;
    const outlet = await this.prisma.outlet.findFirst({ where: { id: body.outletId, tenantId } });
    if (!outlet) throw new NotFoundException({ code: 'OUTLET_NOT_FOUND', message: 'Outlet not found.' });

    return this.prisma.ingredient.create({
      data: {
        tenantId,
        outletId: outlet.id,
        supplierId: body.supplierId ?? null,
        name: body.name.trim(),
        unit: body.unit.trim(),
        onHandQty: body.onHandQty ?? 0,
        reorderLevel: body.reorderLevel ?? 0,
        unitCost: body.unitCost ?? 0,
      },
    });
  }

  @Post('ingredients/:id/adjust')
  @RequirePermission('inventory:write')
  adjustIngredient(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.inventoryService.adjustStock(req.merchant!.tenantId, id, body, req.merchant!.userId);
  }

  @Get('low-stock')
  @RequirePermission('inventory:read')
  lowStock(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.inventoryService.getLowStock(req.merchant!.tenantId, outletId);
  }

  @Get('movements')
  @RequirePermission('inventory:read')
  listMovements(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.prisma.inventoryMovement.findMany({
      where: {
        tenantId: req.merchant!.tenantId,
        ...(outletId ? { outletId } : {}),
      },
      include: { ingredient: { select: { name: true, unit: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Put('recipes/:menuItemId')
  @RequirePermission('inventory:write')
  async upsertRecipe(
    @Req() req: AuthedRequest,
    @Param('menuItemId') menuItemId: string,
    @Body() body: { notes?: string; ingredients: Array<{ ingredientId: string; quantity: number }> },
  ) {
    const tenantId = req.merchant!.tenantId;
    const item = await this.prisma.menuItem.findFirst({ where: { id: menuItemId, tenantId } });
    if (!item) throw new NotFoundException({ code: 'MENU_ITEM_NOT_FOUND', message: 'Menu item not found.' });

    return this.prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.upsert({
        where: { menuItemId: item.id },
        update: { notes: body.notes },
        create: { tenantId, menuItemId: item.id, notes: body.notes },
      });
      await tx.recipeIngredient.deleteMany({ where: { recipeId: recipe.id } });
      for (const ing of body.ingredients) {
        await tx.recipeIngredient.create({
          data: { recipeId: recipe.id, ingredientId: ing.ingredientId, quantity: ing.quantity },
        });
      }
      return tx.recipe.findUnique({
        where: { id: recipe.id },
        include: { ingredients: { include: { ingredient: { select: { id: true, name: true, unit: true } } } } },
      });
    });
  }

  @Get('purchase-orders')
  @RequirePermission('inventory:read')
  listPurchaseOrders(@Req() req: AuthedRequest, @Query('outletId') outletId?: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { tenantId: req.merchant!.tenantId, ...(outletId ? { outletId } : {}) },
      include: {
        supplier: { select: { id: true, name: true, gstin: true, phone: true } },
        items: { include: { ingredient: { select: { id: true, name: true, unit: true } } } },
        receipts: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Post('purchase-orders')
  @RequirePermission('inventory:write')
  async createPurchaseOrder(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      outletId: string;
      supplierId: string;
      status?: 'DRAFT' | 'PENDING_APPROVAL' | 'ORDERED';
      expectedDeliveryAt?: string;
      taxAmount?: number;
      notes?: string;
      items: Array<{ ingredientId: string; quantity: number; unitCost?: number }>;
    },
  ) {
    const tenantId = req.merchant!.tenantId;
    const subtotal = Number(body.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitCost || 0), 0).toFixed(2));
    const taxAmount = Number((body.taxAmount ?? 0).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount).toFixed(2));
    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        outletId: body.outletId,
        supplierId: body.supplierId,
        poNumber: `PO-${Date.now().toString().slice(-6)}`,
        status: body.status || 'DRAFT',
        subtotal,
        taxAmount,
        totalAmount,
        expectedDeliveryAt: body.expectedDeliveryAt ? new Date(body.expectedDeliveryAt) : null,
        notes: body.notes,
        items: {
          create: body.items.map((i) => ({
            ingredientId: i.ingredientId,
            quantity: i.quantity,
            unitCost: i.unitCost ?? 0,
          })),
        },
      },
      include: { supplier: true, items: { include: { ingredient: true } }, receipts: true },
    });
  }

  @Post('purchase-orders/:id/submit')
  @RequirePermission('inventory:write')
  async submitPurchaseOrder(@Req() req: AuthedRequest, @Param('id') id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId: req.merchant!.tenantId } });
    if (!po) throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Purchase order not found.' });
    return this.prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: 'PENDING_APPROVAL' } });
  }

  @Post('purchase-orders/:id/approve')
  @RequirePermission('inventory:write')
  async approvePurchaseOrder(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (!['TENANT_OWNER', 'RESTAURANT_MANAGER', 'PLATFORM_SUPER_ADMIN'].includes(req.merchant!.role)) {
      throw new BadRequestException({ code: 'APPROVAL_ROLE_REQUIRED', message: 'Only Owner or Manager can approve Purchase Orders.' });
    }
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId: req.merchant!.tenantId } });
    if (!po) throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Purchase order not found.' });
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'APPROVED', approvedByUserId: req.merchant!.userId, approvedAt: new Date() },
    });
  }

  @Post('purchase-orders/:id/send')
  @RequirePermission('inventory:write')
  async sendPurchaseOrder(@Req() req: AuthedRequest, @Param('id') id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId: req.merchant!.tenantId } });
    if (!po) throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Purchase order not found.' });
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: 'SENT', sentAt: new Date() },
    });
  }

  @Post('purchase-orders/:id/receive')
  @RequirePermission('inventory:write')
  async receivePurchaseOrder(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body?: {
      invoiceNumber?: string;
      notes?: string;
      items?: Array<{ itemId: string; receivedQty: number }>;
    },
  ) {
    const tenantId = req.merchant!.tenantId;
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { items: { include: { ingredient: true } } },
    });
    if (!po) throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Purchase order not found.' });
    if (po.status === 'RECEIVED') return po;

    return this.prisma.$transaction(async (tx) => {
      const receivedLines: Array<{ ingredientId: string; name: string; receivedQty: number; unitCost: number }> = [];
      let receiptTotal = 0;

      for (const item of po.items) {
        const remaining = Math.max(0, Number(item.quantity) - Number(item.receivedQty));
        const reqLine = body?.items?.find((x) => x.itemId === item.id);
        const qtyToReceive = reqLine ? Math.min(remaining, Math.max(0, Number(reqLine.receivedQty))) : remaining;
        if (qtyToReceive <= 0) continue;

        const ing = await tx.ingredient.findUnique({ where: { id: item.ingredientId } });
        if (!ing) continue;

        const nextQty = Number(ing.onHandQty) + qtyToReceive;
        await tx.ingredient.update({ where: { id: ing.id }, data: { onHandQty: nextQty } });
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQty: Number(item.receivedQty) + qtyToReceive },
        });
        await tx.inventoryMovement.create({
          data: {
            tenantId,
            outletId: po.outletId,
            ingredientId: ing.id,
            movementType: 'PURCHASE',
            deltaQty: qtyToReceive,
            balanceAfter: nextQty,
            unitCost: item.unitCost,
            reason: `Received PO ${po.poNumber}${body?.invoiceNumber ? ` (Inv: ${body.invoiceNumber})` : ''}`,
            actorUserId: req.merchant!.userId,
          },
        });
        const lineAmt = Number((qtyToReceive * Number(item.unitCost)).toFixed(2));
        receiptTotal += lineAmt;
        receivedLines.push({ ingredientId: ing.id, name: ing.name, receivedQty: qtyToReceive, unitCost: Number(item.unitCost) });
      }

      if (receivedLines.length > 0) {
        await tx.purchaseReceipt.create({
          data: {
            tenantId,
            outletId: po.outletId,
            poId: po.id,
            receiptNumber: `GRN-${Date.now().toString().slice(-6)}`,
            invoiceNumber: body?.invoiceNumber,
            receivedByUserId: req.merchant!.userId,
            notes: body?.notes,
            itemsJson: receivedLines as unknown as object,
            totalReceivedAmount: Number(receiptTotal.toFixed(2)),
          },
        });
      }

      const refreshedItems = await tx.purchaseOrderItem.findMany({ where: { poId: po.id } });
      const allReceived = refreshedItems.every((i) => Number(i.receivedQty) >= Number(i.quantity));

      return tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
          ...(allReceived ? { receivedAt: new Date() } : {}),
        },
        include: { supplier: true, items: { include: { ingredient: true } }, receipts: { orderBy: { createdAt: 'desc' } } },
      });
    });
  }
}
