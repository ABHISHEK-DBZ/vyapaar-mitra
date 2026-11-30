import { PrismaClient, SpiceLevel, UserRole, IntegrationProvider, IntegrationStatus } from '@prisma/client';
import { randomBytes, scryptSync } from 'crypto';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

async function main() {
  console.log('Seeding VyapaarMitra database with Spice Garden — Demo Restaurant...');

  // 1. Default Plans
  const starterPlan = await prisma.plan.upsert({
    where: { code: 'GROWTH_INR' },
    update: {},
    create: {
      code: 'GROWTH_INR',
      name: 'Growth (Multi-Outlet + Mitra & Vyapaar AI)',
      monthlyInr: 2499,
      maxOutlets: 5,
      maxStaff: 50,
      featuresJson: { mitraAi: true, vyapaarAi: true, kds: true, inventory: true },
    },
  });

  // 2. Demo Tenant: Spice Garden — Demo Restaurant
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'spice-garden-demo' },
    update: {},
    create: {
      name: 'Spice Garden — Demo Restaurant',
      slug: 'spice-garden-demo',
      vertical: 'RESTAURANT',
      isDemo: true,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      settings: {
        create: {
          defaultTaxRatePercent: 5.0,
          gstin: '27DEMO0000A1Z5',
          fssaiLicense: '11524000000000-DEMO',
          invoicePrefix: 'SG-INV',
          orderPrefix: 'SG',
          supportedLanguages: ['en-IN', 'hi-IN', 'mr-IN'],
        },
      },
      subscriptions: {
        create: {
          planId: starterPlan.id,
          status: 'ACTIVE',
        },
      },
    },
  });

  // 3. Demo Users (Local development credentials — clearly documented)
  const demoUsers = [
    { email: 'owner@spicegarden.demo', name: 'Rajesh Sharma (Owner)', role: UserRole.TENANT_OWNER },
    { email: 'manager@spicegarden.demo', name: 'Priya Nair (Manager)', role: UserRole.RESTAURANT_MANAGER },
    { email: 'cashier@spicegarden.demo', name: 'Amit Kulkarni (Cashier)', role: UserRole.CASHIER },
    { email: 'kitchen@spicegarden.demo', name: 'Chef Vikram (Kitchen)', role: UserRole.KITCHEN_STAFF },
  ];

  const createdUsers: Record<string, string> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        fullName: u.name,
        passwordHash: hashPassword('Demo@12345'),
      },
    });
    createdUsers[u.email] = user.id;
  }

  // 4. Restaurant & Two Outlets (Mumbai & Pune)
  let restaurant = await prisma.restaurant.findFirst({ where: { tenantId: tenant.id } });
  if (!restaurant) {
    restaurant = await prisma.restaurant.create({
      data: {
        tenantId: tenant.id,
        name: 'Spice Garden — Demo Restaurant',
        description: 'Authentic North Indian, Tandoor & Coastal vegetarian and non-vegetarian dining (Demo Tenant).',
        cuisineType: 'North Indian & Tandoor',
        isDemo: true,
      },
    });
  }

  let mumbaiOutlet = await prisma.outlet.findFirst({
    where: { tenantId: tenant.id, name: 'Spice Garden — Bandra West, Mumbai' },
  });
  if (!mumbaiOutlet) {
    mumbaiOutlet = await prisma.outlet.create({
      data: {
        tenantId: tenant.id,
        restaurantId: restaurant.id,
        name: 'Spice Garden — Bandra West, Mumbai',
        address: '14 Pali Hill Road, Bandra West, Mumbai',
        city: 'Mumbai',
        state: 'Maharashtra',
        phone: '+91-22-0000-0101',
        taxRatePct: 5.0,
        isDemo: true,
      },
    });
  }

  let puneOutlet = await prisma.outlet.findFirst({
    where: { tenantId: tenant.id, name: 'Spice Garden — Koregaon Park, Pune' },
  });
  if (!puneOutlet) {
    puneOutlet = await prisma.outlet.create({
      data: {
        tenantId: tenant.id,
        restaurantId: restaurant.id,
        name: 'Spice Garden — Koregaon Park, Pune',
        address: 'Lane 6, Koregaon Park, Pune',
        city: 'Pune',
        state: 'Maharashtra',
        phone: '+91-20-0000-0202',
        taxRatePct: 5.0,
        isDemo: true,
      },
    });
  }

  // Memberships
  for (const u of demoUsers) {
    await prisma.membership.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId: createdUsers[u.email] } },
      update: {},
      create: {
        tenantId: tenant.id,
        userId: createdUsers[u.email],
        role: u.role,
        outletId: u.role === UserRole.TENANT_OWNER ? null : mumbaiOutlet.id,
      },
    });
  }

  // 5. Dining Tables (Table 01 .. Table 10) with deterministic demo QR token for Table 07
  const tables: Record<string, string> = {};
  for (let i = 1; i <= 10; i++) {
    const code = `T${String(i).padStart(2, '0')}`;
    const label = `Table ${String(i).padStart(2, '0')}`;
    const table = await prisma.diningTable.upsert({
      where: { outletId_code: { outletId: mumbaiOutlet.id, code } },
      update: {},
      create: {
        tenantId: tenant.id,
        outletId: mumbaiOutlet.id,
        code,
        label,
        capacity: i % 2 === 0 ? 4 : 6,
      },
    });
    tables[code] = table.id;

    const existingQr = await prisma.qrCode.findFirst({ where: { tableId: table.id, isActive: true } });
    if (!existingQr) {
      const token =
        code === 'T07'
          ? 'sg-mumbai-table-07-demo-qr-token'
          : `sg-mumbai-${code.toLowerCase()}-${randomBytes(8).toString('hex')}`;
      await prisma.qrCode.create({
        data: {
          tenantId: tenant.id,
          outletId: mumbaiOutlet.id,
          tableId: table.id,
          token,
          isActive: true,
        },
      });
    }
  }

  // Kitchen Station
  let mainKitchen = await prisma.kitchenStation.findFirst({ where: { outletId: mumbaiOutlet.id } });
  if (!mainKitchen) {
    mainKitchen = await prisma.kitchenStation.create({
      data: { tenantId: tenant.id, outletId: mumbaiOutlet.id, name: 'Main Tandoor & Curry Kitchen' },
    });
  }

  // 6. Suppliers & 15+ Ingredients
  let freshDairy = await prisma.supplier.findFirst({ where: { tenantId: tenant.id, name: 'Sahyadri Fresh Dairy (Demo)' } });
  if (!freshDairy) {
    freshDairy = await prisma.supplier.create({
      data: {
        tenantId: tenant.id,
        name: 'Sahyadri Fresh Dairy (Demo)',
        contactName: 'Suresh Patil',
        phone: '+91-98000-00001',
        isDemo: true,
      },
    });
  }
  let mandiProduce = await prisma.supplier.findFirst({ where: { tenantId: tenant.id, name: 'Vashi Agro Produce (Demo)' } });
  if (!mandiProduce) {
    mandiProduce = await prisma.supplier.create({
      data: {
        tenantId: tenant.id,
        name: 'Vashi Agro Produce (Demo)',
        contactName: 'Meena Deshmukh',
        phone: '+91-98000-00002',
        isDemo: true,
      },
    });
  }

  const ingredientDefs = [
    { name: 'Paneer', unit: 'g', onHand: 8000, reorder: 2000, cost: 0.45, supplierId: freshDairy.id },
    { name: 'Capsicum', unit: 'g', onHand: 3000, reorder: 800, cost: 0.12, supplierId: mandiProduce.id },
    { name: 'Onion', unit: 'g', onHand: 12000, reorder: 3000, cost: 0.05, supplierId: mandiProduce.id },
    { name: 'Tomato', unit: 'g', onHand: 10000, reorder: 2500, cost: 0.06, supplierId: mandiProduce.id },
    { name: 'Tandoori Masala Spices', unit: 'g', onHand: 1500, reorder: 500, cost: 0.9, supplierId: mandiProduce.id },
    { name: 'Refined Flour (Maida)', unit: 'g', onHand: 15000, reorder: 4000, cost: 0.05, supplierId: mandiProduce.id },
    { name: 'Butter', unit: 'g', onHand: 1200, reorder: 1500, cost: 0.65, supplierId: freshDairy.id }, // Low stock demo!
    { name: 'Fresh Cream', unit: 'ml', onHand: 900, reorder: 1200, cost: 0.35, supplierId: freshDairy.id }, // Low stock demo!
    { name: 'Basmati Rice', unit: 'g', onHand: 18000, reorder: 5000, cost: 0.14, supplierId: mandiProduce.id },
    { name: 'Black Lentils (Urad Dal)', unit: 'g', onHand: 6000, reorder: 1500, cost: 0.18, supplierId: mandiProduce.id },
    { name: 'Chicken Boneless', unit: 'g', onHand: 7000, reorder: 2000, cost: 0.38, supplierId: mandiProduce.id },
    { name: 'Curd / Yogurt', unit: 'g', onHand: 4500, reorder: 1000, cost: 0.12, supplierId: freshDairy.id },
    { name: 'Garlic & Ginger Paste', unit: 'g', onHand: 2200, reorder: 600, cost: 0.25, supplierId: mandiProduce.id },
    { name: 'Cashew Nuts', unit: 'g', onHand: 600, reorder: 800, cost: 1.1, supplierId: mandiProduce.id }, // Low stock demo!
    { name: 'Milk', unit: 'ml', onHand: 10000, reorder: 3000, cost: 0.07, supplierId: freshDairy.id },
    { name: 'Assam Tea Leaves', unit: 'g', onHand: 1200, reorder: 400, cost: 0.55, supplierId: mandiProduce.id },
  ];

  const ingredientMap: Record<string, string> = {};
  for (const ing of ingredientDefs) {
    let row = await prisma.ingredient.findFirst({ where: { outletId: mumbaiOutlet.id, name: ing.name } });
    if (!row) {
      row = await prisma.ingredient.create({
        data: {
          tenantId: tenant.id,
          outletId: mumbaiOutlet.id,
          supplierId: ing.supplierId,
          name: ing.name,
          unit: ing.unit,
          onHandQty: ing.onHand,
          reorderLevel: ing.reorder,
          unitCost: ing.cost,
          storageLoc: 'Main Cold & Dry Store',
          isDemo: true,
        },
      });
    }
    ingredientMap[ing.name] = row.id;
  }

  // 7. 5 Menu Categories & 25 Menu Items
  const categoryDefs = [
    { name: 'Starters & Tandoor', sortOrder: 1 },
    { name: 'Main Course (Veg)', sortOrder: 2 },
    { name: 'Main Course (Non-Veg)', sortOrder: 3 },
    { name: 'Breads & Rice', sortOrder: 4 },
    { name: 'Beverages & Desserts', sortOrder: 5 },
  ];

  const catMap: Record<string, string> = {};
  for (const c of categoryDefs) {
    let cat = await prisma.menuCategory.findFirst({ where: { outletId: mumbaiOutlet.id, name: c.name } });
    if (!cat) {
      cat = await prisma.menuCategory.create({
        data: { tenantId: tenant.id, outletId: mumbaiOutlet.id, name: c.name, sortOrder: c.sortOrder },
      });
    }
    catMap[c.name] = cat.id;
  }

  const menuDefs = [
    // Starters & Tandoor (6)
    { cat: 'Starters & Tandoor', name: 'Paneer Tikka', price: 290, isVeg: true, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Char-grilled cottage cheese marinated in hung curd, Kashmiri chilli and tandoori spices.', tags: ['paneer', 'spicy', 'tandoor', 'bestseller'] },
    { cat: 'Starters & Tandoor', name: 'Hara Bhara Kabab', price: 240, isVeg: true, spice: SpiceLevel.MEDIUM, allergens: ['Nuts'], desc: 'Crisp spinach, green peas and potato patties stuffed with spiced cashews.', tags: ['snack', 'veg'] },
    { cat: 'Starters & Tandoor', name: 'Crispy Corn Pepper Salt', price: 220, isVeg: true, spice: SpiceLevel.SPICY, allergens: [], desc: 'Golden fried sweet corn tossed with crushed pepper, scallions and chilli.', tags: ['snack', 'spicy'] },
    { cat: 'Starters & Tandoor', name: 'Tandoori Mushroom', price: 270, isVeg: true, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Button mushrooms roasted in clay oven with ajwain and smoked butter.', tags: ['tandoor', 'spicy'] },
    { cat: 'Starters & Tandoor', name: 'Chicken Tikka', price: 340, isVeg: false, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Juicy boneless chicken thighs charred in the tandoor with classic spices.', tags: ['chicken', 'spicy', 'bestseller'] },
    { cat: 'Starters & Tandoor', name: 'Malai Broccoli', price: 280, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy', 'Nuts'], desc: 'Broccoli florets marinated in cream cheese, cardamom and cashew paste.', tags: ['mild', 'tandoor'] },

    // Main Course Veg (6)
    { cat: 'Main Course (Veg)', name: 'Kadai Paneer', price: 320, isVeg: true, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Cottage cheese cubes tossed with bell peppers, onions and freshly pounded kadai masala.', tags: ['paneer', 'spicy', 'curry'] },
    { cat: 'Main Course (Veg)', name: 'Paneer Butter Masala', price: 330, isVeg: true, spice: SpiceLevel.MEDIUM, allergens: ['Dairy', 'Nuts'], desc: 'Silky tomato-cashew gravy finished with butter, fenugreek and soft paneer.', tags: ['paneer', 'curry', 'bestseller'] },
    { cat: 'Main Course (Veg)', name: 'Paneer Masala', price: 310, isVeg: true, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Homestyle spiced onion-tomato gravy with tender paneer cubes.', tags: ['paneer', 'spicy'] },
    { cat: 'Main Course (Veg)', name: 'Dal Makhani', price: 280, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy'], desc: 'Slow-simmered whole black lentils finished with white butter and cream.', tags: ['dal', 'bestseller'] },
    { cat: 'Main Course (Veg)', name: 'Dal Tadka', price: 220, isVeg: true, spice: SpiceLevel.MEDIUM, allergens: [], desc: 'Yellow lentils tempered with cumin, roasted garlic and red chillies.', tags: ['dal'] },
    { cat: 'Main Course (Veg)', name: 'Veg Kolhapuri', price: 290, isVeg: true, spice: SpiceLevel.EXTRA_SPICY, allergens: ['Sesame'], desc: 'Mixed seasonal vegetables in fiery Kolhapuri roasted coconut-chilli gravy.', tags: ['spicy', 'maharashtrian'] },

    // Main Course Non-Veg (3)
    { cat: 'Main Course (Non-Veg)', name: 'Butter Chicken', price: 380, isVeg: false, spice: SpiceLevel.MILD, allergens: ['Dairy', 'Nuts'], desc: 'Tandoori chicken simmered in rich tomato, butter and kasuri methi gravy.', tags: ['chicken', 'bestseller'] },
    { cat: 'Main Course (Non-Veg)', name: 'Chicken Kolhapuri', price: 370, isVeg: false, spice: SpiceLevel.EXTRA_SPICY, allergens: ['Sesame'], desc: 'Fiery Maharashtrian chicken curry with roasted spices.', tags: ['chicken', 'spicy'] },
    { cat: 'Main Course (Non-Veg)', name: 'Mutton Rogan Josh', price: 460, isVeg: false, spice: SpiceLevel.SPICY, allergens: ['Dairy'], desc: 'Kashmiri slow-braised lamb curry infused with fennel and saffron.', tags: ['mutton', 'spicy'] },

    // Breads & Rice (5)
    { cat: 'Breads & Rice', name: 'Butter Naan', price: 75, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Gluten', 'Dairy'], desc: 'Soft clay-oven leavened flatbread brushed with melted butter.', tags: ['naan', 'bread', 'bestseller'] },
    { cat: 'Breads & Rice', name: 'Garlic Naan', price: 90, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Gluten', 'Dairy'], desc: 'Tandoori naan topped with roasted minced garlic and fresh coriander.', tags: ['naan', 'bread'] },
    { cat: 'Breads & Rice', name: 'Tandoori Roti', price: 45, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Gluten'], desc: 'Crisp whole-wheat flatbread baked in the clay tandoor.', tags: ['roti', 'bread'] },
    { cat: 'Breads & Rice', name: 'Jeera Rice', price: 190, isVeg: true, spice: SpiceLevel.MILD, allergens: [], desc: 'Fragrant aged basmati rice tempered with whole cumin seeds and ghee.', tags: ['rice'] },
    { cat: 'Breads & Rice', name: 'Veg Hyderabadi Biryani', price: 310, isVeg: true, spice: SpiceLevel.SPICY, allergens: ['Dairy', 'Nuts'], desc: 'Layered saffron basmati rice and spiced vegetables dum-cooked with mint.', tags: ['rice', 'biryani', 'spicy'] },

    // Beverages & Desserts (5)
    { cat: 'Beverages & Desserts', name: 'Masala Chai', price: 60, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy'], desc: 'Freshly brewed Assam tea with crushed ginger and green cardamom.', tags: ['chai', 'drink'] },
    { cat: 'Beverages & Desserts', name: 'Sweet Lassi', price: 110, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy'], desc: 'Chilled Punjabi churned yogurt drink topped with malai.', tags: ['drink'] },
    { cat: 'Beverages & Desserts', name: 'Fresh Lime Soda', price: 95, isVeg: true, spice: SpiceLevel.MILD, allergens: [], desc: 'Zesty fresh lime with soda (sweet, salted or mixed).', tags: ['drink'] },
    { cat: 'Beverages & Desserts', name: 'Gulab Jamun (2 pcs)', price: 130, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy', 'Gluten'], desc: 'Warm khoya dumplings soaked in rose-cardamom syrup.', tags: ['dessert'] },
    { cat: 'Beverages & Desserts', name: 'Rasmalai', price: 160, isVeg: true, spice: SpiceLevel.MILD, allergens: ['Dairy', 'Nuts'], desc: 'Soft chenna discs steeped in chilled saffron-pistachio milk.', tags: ['dessert'] },
  ];

  const menuMap: Record<string, string> = {};
  for (const item of menuDefs) {
    let row = await prisma.menuItem.findFirst({ where: { outletId: mumbaiOutlet.id, name: item.name } });
    if (!row) {
      row = await prisma.menuItem.create({
        data: {
          tenantId: tenant.id,
          outletId: mumbaiOutlet.id,
          categoryId: catMap[item.cat],
          name: item.name,
          description: item.desc,
          price: item.price,
          isVeg: item.isVeg,
          spiceLevel: item.spice,
          allergens: item.allergens,
          tags: item.tags,
          isAvailable: true,
          isDemo: true,
        },
      });
    }
    menuMap[item.name] = row.id;
  }

  // 8. Recipe Mappings (Paneer Tikka, Kadai Paneer, Butter Naan, Dal Makhani, Chicken Tikka)
  const recipeMappings: Record<string, Array<{ ing: string; qty: number }>> = {
    'Paneer Tikka': [
      { ing: 'Paneer', qty: 200 },
      { ing: 'Capsicum', qty: 50 },
      { ing: 'Onion', qty: 50 },
      { ing: 'Tandoori Masala Spices', qty: 10 },
      { ing: 'Curd / Yogurt', qty: 40 },
    ],
    'Kadai Paneer': [
      { ing: 'Paneer', qty: 180 },
      { ing: 'Capsicum', qty: 60 },
      { ing: 'Onion', qty: 70 },
      { ing: 'Tomato', qty: 80 },
    ],
    'Paneer Butter Masala': [
      { ing: 'Paneer', qty: 180 },
      { ing: 'Tomato', qty: 100 },
      { ing: 'Butter', qty: 30 },
      { ing: 'Fresh Cream', qty: 30 },
    ],
    'Butter Naan': [
      { ing: 'Refined Flour (Maida)', qty: 90 },
      { ing: 'Butter', qty: 15 },
    ],
    'Dal Makhani': [
      { ing: 'Black Lentils (Urad Dal)', qty: 120 },
      { ing: 'Butter', qty: 25 },
      { ing: 'Fresh Cream', qty: 30 },
    ],
    'Chicken Tikka': [
      { ing: 'Chicken Boneless', qty: 220 },
      { ing: 'Curd / Yogurt', qty: 40 },
      { ing: 'Tandoori Masala Spices', qty: 12 },
    ],
  };

  for (const [dishName, ingredients] of Object.entries(recipeMappings)) {
    const menuItemId = menuMap[dishName];
    if (!menuItemId) continue;
    const recipe = await prisma.recipe.upsert({
      where: { menuItemId },
      update: {},
      create: { tenantId: tenant.id, menuItemId, notes: `Standard recipe for ${dishName}` },
    });
    for (const ri of ingredients) {
      const ingredientId = ingredientMap[ri.ing];
      if (!ingredientId) continue;
      await prisma.recipeIngredient.upsert({
        where: { recipeId_ingredientId: { recipeId: recipe.id, ingredientId } },
        update: { quantity: ri.qty },
        create: { recipeId: recipe.id, ingredientId, quantity: ri.qty },
      });
    }
  }

  // 9. Expense Categories & Sample Expenses
  const expCatNames = ['Raw Ingredients', 'Utilities & Gas', 'Staff Welfare', 'Packaging', 'Maintenance'];
  const expCatMap: Record<string, string> = {};
  for (const name of expCatNames) {
    const c = await prisma.expenseCategory.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: { tenantId: tenant.id, name },
    });
    expCatMap[name] = c.id;
  }

  const existingExpenses = await prisma.expense.count({ where: { tenantId: tenant.id } });
  if (existingExpenses === 0) {
    await prisma.expense.createMany({
      data: [
        {
          tenantId: tenant.id,
          outletId: mumbaiOutlet.id,
          categoryId: expCatMap['Raw Ingredients'],
          amount: 4250,
          description: 'Morning paneer, milk and butter delivery (Demo)',
          paymentMethod: 'UPI',
          reference: 'DEMO-EXP-001',
          isDemo: true,
        },
        {
          tenantId: tenant.id,
          outletId: mumbaiOutlet.id,
          categoryId: expCatMap['Utilities & Gas'],
          amount: 1950,
          description: 'Commercial LPG cylinder refill (Demo)',
          paymentMethod: 'CASH',
          reference: 'DEMO-EXP-002',
          isDemo: true,
        },
      ],
    });
  }

  // 10. Sample Integrations (Explicitly NOT_CONFIGURED / SANDBOX)
  const defaultIntegrations = [
    { provider: IntegrationProvider.ZOMATO, status: IntegrationStatus.APPLICATION_PENDING, configJson: { note: 'Awaiting official Zomato POS Partner credentials.' } },
    { provider: IntegrationProvider.SWIGGY, status: IntegrationStatus.NOT_CONFIGURED, configJson: { note: 'Requires authorized Swiggy merchant/partner API onboarding.' } },
    { provider: IntegrationProvider.RAZORPAY, status: IntegrationStatus.SANDBOX, configJson: { mode: 'SIMULATED_LOCAL', note: 'Live settlement requires merchant KYC and Razorpay live keys.' } },
    { provider: IntegrationProvider.WHATSAPP_BUSINESS, status: IntegrationStatus.NOT_CONFIGURED, configJson: { note: 'Requires approved Meta WhatsApp Business Cloud API account.' } },
  ];

  for (const integ of defaultIntegrations) {
    await prisma.integration.upsert({
      where: { tenantId_provider: { tenantId: tenant.id, provider: integ.provider } },
      update: {},
      create: {
        tenantId: tenant.id,
        outletId: mumbaiOutlet.id,
        provider: integ.provider,
        status: integ.status,
        configJson: integ.configJson,
      },
    });
  }

  // 11. Sample Paid Order for Initial Dashboard Metrics (Clearly marked isDemo: true)
  const existingOrders = await prisma.order.count({ where: { tenantId: tenant.id } });
  if (existingOrders === 0) {
    const sampleOrder = await prisma.order.create({
      data: {
        tenantId: tenant.id,
        outletId: mumbaiOutlet.id,
        tableId: tables['T02'],
        orderNumber: 'SG-1001',
        source: 'MITRA_QR',
        fulfillmentType: 'DINE_IN',
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        subtotal: 760,
        taxAmount: 38,
        totalAmount: 798,
        customerName: 'Ananya Verma (Demo Guest)',
        language: 'en-IN',
        isDemo: true,
        items: {
          create: [
            { menuItemId: menuMap['Paneer Butter Masala'], itemName: 'Paneer Butter Masala', unitPrice: 330, quantity: 1, lineTotal: 330 },
            { menuItemId: menuMap['Dal Makhani'], itemName: 'Dal Makhani', unitPrice: 280, quantity: 1, lineTotal: 280 },
            { menuItemId: menuMap['Butter Naan'], itemName: 'Butter Naan', unitPrice: 75, quantity: 2, lineTotal: 150 },
          ],
        },
        statusHistory: {
          create: [
            { toStatus: 'PENDING', note: 'Demo order placed via Mitra QR' },
            { fromStatus: 'PENDING', toStatus: 'COMPLETED', note: 'Served and billed' },
          ],
        },
        kitchenTicket: {
          create: {
            tenantId: tenant.id,
            outletId: mumbaiOutlet.id,
            stationId: mainKitchen.id,
            status: 'COMPLETED',
            completedAt: new Date(),
          },
        },
        bill: {
          create: {
            tenantId: tenant.id,
            outletId: mumbaiOutlet.id,
            billNumber: 'SG-INV-1001',
            subtotal: 760,
            taxRatePct: 5,
            taxAmount: 38,
            totalAmount: 798,
            status: 'PAID',
            payments: {
              create: {
                tenantId: tenant.id,
                outletId: mumbaiOutlet.id,
                method: 'CASH',
                status: 'PAID',
                amount: 798,
                isSimulated: false,
                paidAt: new Date(),
              },
            },
          },
        },
      },
    });
    console.log(`Seeded sample completed demo order: ${sampleOrder.orderNumber}`);
  }

  console.log('Seed complete! Demo credentials (local dev only):');
  console.log('  Owner:   owner@spicegarden.demo / Demo@12345');
  console.log('  Manager: manager@spicegarden.demo / Demo@12345');
  console.log('  Cashier: cashier@spicegarden.demo / Demo@12345');
  console.log('  Kitchen: kitchen@spicegarden.demo / Demo@12345');
  console.log('  Table 07 Demo QR URL: http://localhost:3001/t/sg-mumbai-table-07-demo-qr-token');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
