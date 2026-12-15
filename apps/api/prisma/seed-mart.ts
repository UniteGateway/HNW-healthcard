/**
 * HNWmart sample data: 20 fictional sellers, 200 products across the four stores, HNW and seller coupons, and
 * delivered orders from sample members that back every review (only buyers can review). Idempotent: skipped when
 * the first sample seller exists. Every name is fictional and marked Sample; registration numbers are placeholders.
 */
import * as bcrypt from 'bcryptjs';
import type { Organization, PrismaClient, User } from '@prisma/client';
import { MART_CATEGORIES, martCategory, martSettlement, settleAfter, taxableValue } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;

type T = [name: string, unit: string, mrp: number, highlights: string[], attrs: Array<[string, string]>, hsn: string];
/** Product templates per category. Plain descriptions only: ingredients, use and care, never health claims. */
const TEMPLATES: Record<string, T[]> = {
  'Organic staples': [
    ['Cold-pressed Groundnut Oil', '1 litre', 420, ['Wood-pressed', 'Single-origin groundnuts'], [['Type', 'Cold pressed'], ['Pack', 'PET bottle']], '1508'],
    ['Unpolished Toor Dal', '1 kg', 210, ['Unpolished', 'Sun dried'], [['Variety', 'Toor'], ['Certification', 'Organic (sample)']], '0713'],
    ['Brown Basmati Rice', '1 kg', 190, ['Aged 12 months', 'Long grain'], [['Variety', 'Basmati'], ['Grain', 'Brown']], '1006'],
    ['Whole Wheat Atta', '5 kg', 380, ['Stone ground', 'Sharbati wheat'], [['Mill', 'Chakki'], ['Pack', 'Cotton bag']], '1101'],
    ['Jaggery Powder', '500 g', 140, ['No added colour', 'Made from sugarcane'], [['Form', 'Powder']], '1701'],
  ],
  'Organic snacks & drinks': [
    ['Roasted Makhana', '100 g', 199, ['Slow roasted', 'Lightly salted'], [['Flavour', 'Himalayan salt']], '2008'],
    ['Ragi Cookies', '200 g', 160, ['Made with finger millet', 'No maida'], [['Sweetener', 'Jaggery']], '1905'],
    ['Kokum Sherbet Concentrate', '500 ml', 230, ['Dilute 1:5', 'From Konkan kokum'], [['Servings', '15']], '2202'],
    ['Trail Mix', '250 g', 320, ['Almonds, cashews, raisins', 'No added sugar'], [['Pack', 'Resealable']], '0813'],
  ],
  'Natural personal care': [
    ['Neem & Tulsi Soap', '3 × 100 g', 210, ['Cold-process soap', 'Plant oils'], [['Skin type', 'All']], '3401'],
    ['Aloe Vera Gel', '150 ml', 249, ['Plant-based gel', 'Fragrance free'], [['Use', 'Skin and hair']], '3304'],
    ['Herbal Hair Oil', '200 ml', 280, ['Coconut and bhringraj oils', 'Mild fragrance'], [['Hair type', 'All']], '3305'],
    ['Bamboo Toothbrush', 'Pack of 4', 199, ['Soft bristles', 'Compostable handle'], [['Bristles', 'Soft']], '9603'],
  ],
  'Protein & sports nutrition': [
    ['Whey Protein Concentrate', '1 kg', 2499, ['24 g protein per scoop', 'Unflavoured'], [['Servings', '30'], ['Flavour', 'Unflavoured']], '2106'],
    ['Plant Protein Blend', '500 g', 1499, ['Pea and brown rice protein', 'Chocolate flavour'], [['Servings', '16']], '2106'],
    ['Peanut Butter Crunchy', '1 kg', 449, ['Roasted peanuts', 'No added sugar'], [['Texture', 'Crunchy']], '2008'],
    ['Electrolyte Drink Mix', '20 sachets', 399, ['Mix one sachet in 500 ml water', 'Lemon flavour'], [['Servings', '20']], '2106'],
    ['Oats Protein Bar', 'Box of 6', 360, ['10 g protein per bar', 'Dark chocolate'], [['Bars', '6']], '1904'],
  ],
  'Healthy snacks': [
    ['Baked Multigrain Chips', '150 g', 120, ['Baked, not fried', 'Five grains'], [['Flavour', 'Peri peri']], '1905'],
    ['Seed Mix', '200 g', 260, ['Pumpkin, sunflower, flax, chia', 'Roasted'], [['Pack', 'Jar']], '1207'],
    ['Dates & Nut Bites', '250 g', 299, ['Sweetened only with dates', '12 pieces'], [['Pieces', '12']], '2008'],
    ['Millet Muesli', '500 g', 340, ['Jowar, bajra and oats', 'With almonds'], [['Pack', 'Zip pouch']], '1904'],
  ],
  'Teas & superfoods': [
    ['Darjeeling Green Tea', '100 g', 350, ['First flush', 'Loose leaf'], [['Cups', '50']], '0902'],
    ['Masala Chai Blend', '250 g', 220, ['Assam tea with spices', 'Cardamom and ginger'], [['Cups', '100']], '0902'],
    ['Moringa Leaf Powder', '100 g', 199, ['Shade dried leaves', 'Add to smoothies or dals'], [['Form', 'Powder']], '1211'],
    ['Chia Seeds', '250 g', 230, ['Raw seeds', 'Soak before use'], [['Origin', 'India']], '1207'],
    ['Haldi Doodh Mix', '200 g', 260, ['Turmeric with black pepper and spices', 'Mix in warm milk'], [['Servings', '40']], '0910'],
  ],
  'Fitness equipment': [
    ['Adjustable Dumbbell Set', '2 × 10 kg', 3999, ['Chrome handles', 'Spin-lock collars'], [['Weight', '20 kg total'], ['Warranty', '1 year']], '9506'],
    ['Resistance Band Set', '5 bands', 899, ['Five resistance levels', 'Door anchor included'], [['Levels', '5']], '9506'],
    ['Skipping Rope', '1 unit', 349, ['Ball-bearing handles', 'Adjustable length'], [['Length', 'Up to 3 m']], '9506'],
    ['Kettlebell', '8 kg', 1799, ['Cast iron', 'Flat base'], [['Weight', '8 kg']], '9506'],
    ['Push-up Bars', 'Pair', 599, ['Non-slip base', 'Foam grips'], [['Material', 'Steel']], '9506'],
  ],
  'Yoga & recovery': [
    ['Yoga Mat 6 mm', '1 unit', 999, ['Non-slip surface', 'Carry strap'], [['Size', '183 × 61 cm'], ['Thickness', '6 mm']], '9506'],
    ['Foam Roller', '1 unit', 799, ['High-density foam', '33 cm long'], [['Firmness', 'Medium']], '9506'],
    ['Yoga Blocks', 'Pair', 499, ['EVA foam', 'Bevelled edges'], [['Size', '23 × 15 × 7.5 cm']], '9506'],
    ['Cotton Meditation Cushion', '1 unit', 1199, ['Buckwheat filling', 'Removable cover'], [['Height', '15 cm']], '9404'],
  ],
  Activewear: [
    ['Dry-fit Training T-shirt', 'Size S–XXL', 799, ['Quick-dry fabric', 'Regular fit'], [['Fabric', 'Polyester'], ['Fit', 'Regular']], '6109'],
    ['Running Shorts', 'Size S–XXL', 699, ['Inner lining', 'Zip pocket'], [['Fabric', 'Polyester blend']], '6203'],
    ['Sports Socks', 'Pack of 3', 399, ['Cushioned sole', 'Ankle length'], [['Pack', '3 pairs']], '6115'],
    ['High-waist Leggings', 'Size S–XL', 1099, ['Four-way stretch', 'Side pocket'], [['Fabric', 'Nylon-spandex']], '6104'],
  ],
  'Home & hygiene': [
    ['Plant-based Dishwash Liquid', '1 litre', 249, ['From plant surfactants', 'Lemon fragrance'], [['Pack', 'Refill pouch']], '3402'],
    ['Steel Water Bottle', '1 litre', 599, ['Double wall', 'Keeps drinks cold for 24 hours'], [['Material', 'Stainless steel']], '7323'],
    ['Cotton Bath Towel', '1 unit', 699, ['500 GSM cotton', 'Quick drying'], [['Size', '140 × 70 cm']], '6302'],
    ['Herbal Floor Cleaner', '1 litre', 220, ['Neem and citronella', 'Safe for stone floors'], [['Use', 'Floors']], '3402'],
  ],
  'Baby & mother care': [
    ['Cotton Baby Wipes', 'Pack of 3 × 72', 449, ['99% water', 'Fragrance free'], [['Count', '216 wipes']], '3401'],
    ['Muslin Swaddle Set', 'Pack of 3', 899, ['Soft muslin cotton', '120 × 120 cm'], [['Pieces', '3']], '6209'],
    ['Baby Massage Oil', '200 ml', 299, ['Coconut and almond oils', 'Mild'], [['Volume', '200 ml']], '3304'],
  ],
};

const SELLERS: Array<{ name: string; city: string; state: string; pincode: string; categories: string[]; fssai: boolean; status?: 'PENDING' }> = [
  { name: 'Green Basket Organics', city: 'Pune', state: 'Maharashtra', pincode: '411045', categories: ['Organic staples', 'Organic snacks & drinks', 'Teas & superfoods'], fssai: true },
  { name: 'Sahyadri Farm Collective', city: 'Nashik', state: 'Maharashtra', pincode: '422005', categories: ['Organic staples', 'Organic snacks & drinks'], fssai: true },
  { name: 'Peak Nutrition Co', city: 'Mumbai', state: 'Maharashtra', pincode: '400076', categories: ['Protein & sports nutrition', 'Healthy snacks'], fssai: true },
  { name: 'Nilgiri Leaf Traders', city: 'Coimbatore', state: 'Tamil Nadu', pincode: '641002', categories: ['Teas & superfoods'], fssai: true },
  { name: 'Ironside Fitness Supplies', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', categories: ['Fitness equipment', 'Yoga & recovery'], fssai: false },
  { name: 'FlexFlow Sports', city: 'Hyderabad', state: 'Telangana', pincode: '500081', categories: ['Activewear', 'Yoga & recovery'], fssai: false },
  { name: 'Pure Roots Naturals', city: 'Jaipur', state: 'Rajasthan', pincode: '302001', categories: ['Natural personal care', 'Home & hygiene'], fssai: false },
  { name: 'Little Sprout Baby Store', city: 'Ahmedabad', state: 'Gujarat', pincode: '380015', categories: ['Baby & mother care', 'Natural personal care'], fssai: false },
  { name: 'Millet Mantra Foods', city: 'Hyderabad', state: 'Telangana', pincode: '500034', categories: ['Healthy snacks', 'Organic snacks & drinks'], fssai: true },
  { name: 'Konkan Pantry', city: 'Ratnagiri', state: 'Maharashtra', pincode: '415612', categories: ['Organic snacks & drinks', 'Organic staples'], fssai: true },
  { name: 'Strong Life Nutrition', city: 'Delhi', state: 'Delhi', pincode: '110017', categories: ['Protein & sports nutrition'], fssai: true },
  { name: 'Asana Living', city: 'Rishikesh', state: 'Uttarakhand', pincode: '249201', categories: ['Yoga & recovery', 'Teas & superfoods'], fssai: true },
  { name: 'Eco Home Essentials', city: 'Chennai', state: 'Tamil Nadu', pincode: '600017', categories: ['Home & hygiene'], fssai: false },
  { name: 'Stride Activewear', city: 'Tiruppur', state: 'Tamil Nadu', pincode: '641604', categories: ['Activewear'], fssai: false },
  { name: 'Daily Greens Market', city: 'Bengaluru', state: 'Karnataka', pincode: '560011', categories: ['Organic staples', 'Healthy snacks'], fssai: true },
  { name: 'Home Gym Hub', city: 'Pune', state: 'Maharashtra', pincode: '411014', categories: ['Fitness equipment'], fssai: false },
  { name: 'Herbal Hearth', city: 'Kochi', state: 'Kerala', pincode: '682016', categories: ['Natural personal care', 'Teas & superfoods'], fssai: true },
  { name: 'Mama & Me Care', city: 'Kolkata', state: 'West Bengal', pincode: '700019', categories: ['Baby & mother care', 'Home & hygiene'], fssai: false },
  { name: 'Fuel Up Snacks', city: 'Indore', state: 'Madhya Pradesh', pincode: '452010', categories: ['Healthy snacks', 'Protein & sports nutrition'], fssai: true },
  { name: 'Trail Ready Outfitters', city: 'Dehradun', state: 'Uttarakhand', pincode: '248001', categories: ['Activewear', 'Fitness equipment'], fssai: false, status: 'PENDING' },
];

const REVIEW_TEXT: Array<[number, string, string]> = [
  [5, 'Exactly as described', 'Packed well and arrived on time. Will order again. (sample review)'],
  [5, 'Great quality', 'Good quality for the price. The family liked it. (sample review)'],
  [4, 'Good, delivery a bit slow', 'Product is good. Took a day longer than expected. (sample review)'],
  [4, 'Value for money', 'Does the job and the packaging was neat. (sample review)'],
  [3, 'Okay', 'Average. Expected a little more for the price. (sample review)'],
  [5, 'Regular buy now', 'Third time buying this. Consistent quality. (sample review)'],
];

const rnd = (seed: number) => () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function seedMart(prisma: PrismaClient) {
  if (await prisma.organization.findFirst({ where: { type: 'SELLER', displayName: `${SELLERS[0].name} (Sample)` } })) return { skipped: true };
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const now = new Date();
  const r = rnd(7);

  const sellers: Array<{ org: Organization; owner: User; def: (typeof SELLERS)[number] }> = [];
  let productCount = 0;
  for (const [i, s] of SELLERS.entries()) {
    const email = i === 0 ? `seller@${DOMAIN}` : `seller${i + 1}@${DOMAIN}`;
    const owner = await prisma.user.upsert({ where: { email }, create: { email, name: i === 0 ? 'Kavya Kulkarni (Sample)' : `Seller ${i + 1} (Sample)`, passwordHash: hash, phone: `98300${String(10000 + i).slice(-5)}`, city: s.city, isDemo: true }, update: {} });
    const name = `${s.name} (Sample)`;
    const verified = s.status !== 'PENDING';
    const org = await prisma.organization.create({
      data: {
        type: 'SELLER', legalName: `${s.name} LLP (fictional)`, displayName: name, slug: slug(name), contactEmail: email, contactPhone: `98300${String(20000 + i).slice(-5)}`,
        addressLine: `Unit ${3 + i}, Sample Industrial Estate`, city: s.city, state: s.state, pincode: s.pincode, verificationStatus: verified ? 'VERIFIED' : 'PENDING', verifiedAt: verified ? new Date(now.getTime() - (90 - i) * DAY) : null, platformFeeBps: 1000, isDemo: true,
        description: `Independent seller of ${s.categories.join(', ').toLowerCase()}. Sample seller for demonstration.`,
        members: { create: { userId: owner.id, role: 'OWNER' } },
        sellerProfile: { create: { tagline: i === 0 ? 'Farm-fresh staples from Maharashtra growers' : `Quality ${s.categories[0].toLowerCase()}`, about: `We work directly with small producers and pack every order by hand. Sample storefront text.`, dispatchDays: 1 + (i % 3), shipsTo: i === 9 ? 'LISTED_STATES' : 'ALL_INDIA', states: i === 9 ? ['Maharashtra', 'Goa', 'Karnataka'] : [], returnAddress: `Unit ${3 + i}, Sample Industrial Estate, ${s.city} ${s.pincode}` } },
        credentials: {
          create: [
            { type: 'BUSINESS_REGISTRATION', number: `SAMPLE-LLPIN-${4000 + i}`, issuingAuthority: 'Registrar of Companies (sample)', issuedAt: new Date(now.getTime() - 700 * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
            { type: 'GST_REGISTRATION', number: `SAMPLE-GST-${5000 + i}`, issuingAuthority: 'GSTN (sample)', issuedAt: new Date(now.getTime() - 650 * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
            ...(s.fssai ? [{ type: 'FSSAI_LICENCE' as const, number: `SAMPLE-FSSAI-${10000000 + i}`, issuingAuthority: 'FSSAI (sample)', issuedAt: new Date(now.getTime() - 300 * DAY), expiresAt: new Date(now.getTime() + 1500 * DAY), status: verified ? ('VERIFIED' as const) : ('PENDING' as const), isDemo: true }] : []),
          ],
        },
      },
    });
    // Ten products per seller from their categories.
    const pool = s.categories.flatMap((c) => TEMPLATES[c].map((t) => ({ c, t })));
    for (let k = 0; k < 10; k++) {
      const { c, t } = pool[(k + i) % pool.length];
      const [pname, unit, mrp, highlights, attrs, hsn] = t;
      const cat = martCategory(c)!;
      const variant = k >= pool.length ? ` – ${['Value pack', 'Family pack', 'Gift pack', 'Trial pack'][k % 4]}` : '';
      const mrpPaise = Math.round(mrp * (variant ? 1.8 : 1) * (0.9 + r() * 0.25)) * 100;
      const price = Math.round((mrpPaise * (0.72 + r() * 0.26)) / 100) * 100;
      const brand = s.name.split(' ')[0] + (i % 2 ? ' Naturals' : '');
      const full = `${pname}${variant}`;
      await prisma.martProduct.create({
        data: {
          orgId: org.id, slug: `${slug(brand + ' ' + full)}-${i + 1}${k}`, name: `${full} (Sample)`, brand, category: c, store: cat.store, food: cat.food,
          description: `${pname} from ${s.name}. ${highlights.join('. ')}. Sample product listing for demonstration; not a real product.`,
          highlights, attributes: attrs.map(([key, value]) => ({ key, value })), unit, mrpPaise, pricePaise: Math.min(price, mrpPaise), gstRateBps: cat.gstRateBps, hsnCode: hsn,
          returnDays: cat.returnDays, subscribeBps: cat.food && k % 3 === 0 ? 1000 : 0, stock: k === 7 ? 3 : k === 9 && i % 4 === 0 ? 0 : 12 + Math.floor(r() * 80),
          shelfLifeMonths: cat.food ? 6 + Math.floor(r() * 12) : null, imageKey: cat.store.toLowerCase(), isDemo: true, createdAt: new Date(now.getTime() - (60 - k * 5 - i) * DAY),
        },
      });
      productCount++;
    }
    sellers.push({ org, owner, def: s });
  }

  await prisma.martCoupon.createMany({
    data: [
      { code: 'WELCOME10', title: '10% off your first HNWmart order (HNW-funded)', kind: 'PERCENT', value: 1000, minOrderPaise: 49900, maxDiscountPaise: 15000, perUserLimit: 1, isDemo: true },
      { code: 'WELLNESS100', title: '₹100 off orders over ₹999 (HNW-funded)', kind: 'FLAT', value: 10000, minOrderPaise: 99900, perUserLimit: 2, usageLimit: 500, endsAt: new Date(now.getTime() + 30 * DAY), isDemo: true },
      { code: 'GREEN50', orgId: sellers[0].org.id, title: '₹50 off Green Basket orders over ₹399', kind: 'FLAT', value: 5000, minOrderPaise: 39900, perUserLimit: 3, isDemo: true },
      { code: 'FIT15', orgId: sellers[4].org.id, title: '15% off fitness gear, up to ₹500', kind: 'PERCENT', value: 1500, minOrderPaise: 99900, maxDiscountPaise: 50000, perUserLimit: 1, isDemo: true },
    ],
  });

  // Delivered orders from sample members back every review: only buyers can review.
  const members = await prisma.user.findMany({ where: { email: { startsWith: 'member' }, isDemo: true }, include: { addresses: true }, orderBy: { email: 'asc' }, take: 40 });
  const demoMember = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` }, include: { addresses: true } });
  let seq = 0;
  let orders = 0;
  let reviews = 0;
  const makeOrder = async (m: (typeof members)[number], sellerIdx: number, picks: Array<{ productId: string; qty: number }>, status: 'DELIVERED' | 'SHIPPED' | 'PLACED', placedAt: Date, settle: boolean) => {
    const { org } = sellers[sellerIdx];
    seq++;
    const prods = await prisma.martProduct.findMany({ where: { id: { in: picks.map((p) => p.productId) } } });
    const items = picks.map(({ productId, qty }) => {
      const p = prods.find((x) => x.id === productId)!;
      return { productId: p.id, name: p.name, brand: p.brand, unit: p.unit, category: p.category, food: p.food, qty, unitPricePaise: p.pricePaise, mrpPaise: p.mrpPaise, lineTotalPaise: p.pricePaise * qty, gstRateBps: p.gstRateBps, hsnCode: p.hsnCode, returnDays: p.returnDays };
    });
    const goods = items.reduce((s, x) => s + x.lineTotalPaise, 0);
    const taxable = items.reduce((s, x) => s + taxableValue(x.lineTotalPaise, x.gstRateBps), 0);
    const code = `HNW-MO-${String(900000 + seq)}`;
    const delivered = status === 'DELIVERED';
    const deliveredAt = delivered ? new Date(placedAt.getTime() + 3 * DAY) : null;
    const after = deliveredAt ? settleAfter(deliveredAt, items.map((x) => x.returnDays)) : null;
    const s = martSettlement({ sellerValuePaise: goods, shippingPaise: 0, taxablePaise: taxable, commissionBps: 1000, tcsBps: 50, tdsBps: 10 });
    const doSettle = delivered && settle && after! <= now;
    const co = await prisma.martCheckout.create({ data: { code: `HNW-MC-${String(900000 + seq)}`, userId: m.id, totalPaise: goods, gateway: 'sandbox', gatewayRef: `sbx_pay_mart_seed_${seq}`, paidAt: placedAt, idempotencyKey: `seed-mart-${seq}`, isDemo: true, createdAt: placedAt } });
    const a = m.addresses[0];
    const o = await prisma.martOrder.create({
      data: {
        code, checkoutId: co.id, userId: m.id, orgId: org.id, status, isDemo: true, createdAt: placedAt,
        deliveryCipher: encryptJson({ name: m.name, phone: m.phone ?? '9876500000', line1: `${10 + seq}, Sample Residency`, city: a?.city ?? m.city ?? 'Pune', state: a?.state ?? 'Maharashtra', pincode: a?.pincode ?? '411045' }),
        city: a?.city ?? m.city ?? 'Pune', state: a?.state ?? 'Maharashtra', pincode: a?.pincode ?? '411045',
        goodsPaise: goods, totalPaise: goods, taxablePaise: taxable, commissionBps: 1000, tcsBps: 50, tdsBps: 10,
        acceptedAt: status !== 'PLACED' ? new Date(placedAt.getTime() + 2 * 3_600_000) : null,
        packedAt: status !== 'PLACED' ? new Date(placedAt.getTime() + 8 * 3_600_000) : null,
        shippedAt: status !== 'PLACED' ? new Date(placedAt.getTime() + DAY) : null,
        courier: status !== 'PLACED' ? 'Sample Express Couriers' : null,
        trackingNo: status !== 'PLACED' ? `SXC${700000 + seq}` : null,
        expectedOn: status === 'SHIPPED' ? new Date(now.getTime() + 2 * DAY) : null,
        deliveredAt, settleAfter: after, settledAt: doSettle ? after : null, sellerNetPaise: doSettle ? s.sellerNet : null,
        items: { create: items },
        events: {
          create: [
            { label: 'Order placed', at: placedAt, actorUserId: m.id },
            ...(status !== 'PLACED' ? [{ label: 'Accepted by the seller', at: new Date(placedAt.getTime() + 2 * 3_600_000) }, { label: 'Packed', at: new Date(placedAt.getTime() + 8 * 3_600_000) }, { label: 'Shipped', note: `Sample Express Couriers · SXC${700000 + seq}`, at: new Date(placedAt.getTime() + DAY) }] : []),
            ...(delivered ? [{ label: 'Delivered', note: 'Confirmed by the seller from the courier’s delivery record.', at: deliveredAt! }] : []),
            ...(doSettle ? [{ label: 'Seller paid', note: 'Return window closed', at: after! }] : []),
          ],
        },
      },
      include: { items: true },
    });
    for (const it of items) await prisma.martProduct.update({ where: { id: it.productId }, data: { soldCount: { increment: it.qty } } });
    await prisma.ledgerTransaction.create({ data: { kind: 'MART_COLLECTED', memo: `${co.code} HNWmart checkout`, createdAt: placedAt, entries: { create: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: goods }, { account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: org.id, creditPaise: goods }] } } });
    if (doSettle) {
      await prisma.ledgerTransaction.create({
        data: {
          kind: 'MART_SETTLED', memo: `${code} settled after return window`, createdAt: after!,
          entries: { create: [{ account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: org.id, debitPaise: goods }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: org.id, creditPaise: s.sellerNet }, { account: 'REVENUE:PLATFORM_COMMISSION', creditPaise: s.platformFee }, { account: 'LIABILITY:GST_OUTPUT_ON_COMMISSION', creditPaise: s.gst }, { account: 'LIABILITY:GST_TCS_PAYABLE', creditPaise: s.tcs }, { account: 'LIABILITY:TDS_194O_PAYABLE', creditPaise: s.tds }].filter((e) => (e.creditPaise ?? 0) + (e.debitPaise ?? 0) > 0) },
        },
      });
    }
    orders++;
    return o;
  };

  // Other sample members: delivered and settled orders, each with a review.
  const others = members.filter((m) => m.email !== `member@${DOMAIN}`);
  for (let n = 0; n < 48; n++) {
    const m = others[n % others.length];
    const si = n % 19; // the pending seller (index 19) has no orders
    const prods = await prisma.martProduct.findMany({ where: { orgId: sellers[si].org.id, stock: { gt: 0 } }, orderBy: { createdAt: 'asc' }, take: 4 });
    const p = prods[n % prods.length];
    const o = await makeOrder(m, si, [{ productId: p.id, qty: 1 + (n % 2) }], 'DELIVERED', new Date(now.getTime() - (20 + (n % 30)) * DAY), true);
    const [rating, title, body] = REVIEW_TEXT[n % REVIEW_TEXT.length];
    await prisma.martReview.create({ data: { productId: p.id, orgId: sellers[si].org.id, userId: m.id, itemId: o.items[0].id, rating, title, body, isDemo: true, createdAt: new Date(o.deliveredAt!.getTime() + 2 * DAY), ...(n % 5 === 0 ? { sellerReply: 'Thank you for shopping with us! (sample reply)', repliedAt: new Date(o.deliveredAt!.getTime() + 3 * DAY) } : {}) } });
    reviews++;
  }

  // The demo member: a settled order, a delivered one still in its return window, one in transit, one just placed.
  if (demoMember) {
    const g = await prisma.martProduct.findMany({ where: { orgId: sellers[0].org.id, stock: { gt: 5 } }, orderBy: { createdAt: 'asc' }, take: 6 });
    const fit = await prisma.martProduct.findMany({ where: { orgId: sellers[4].org.id, stock: { gt: 5 } }, orderBy: { createdAt: 'asc' }, take: 3 });
    await makeOrder(demoMember, 0, [{ productId: g[0].id, qty: 1 }, { productId: g[1].id, qty: 2 }], 'DELIVERED', new Date(now.getTime() - 16 * DAY), true);
    await makeOrder(demoMember, 4, [{ productId: fit[0].id, qty: 1 }], 'DELIVERED', new Date(now.getTime() - 5 * DAY), true);
    await makeOrder(demoMember, 0, [{ productId: g[2].id, qty: 1 }], 'SHIPPED', new Date(now.getTime() - 2 * DAY), false);
    await makeOrder(demoMember, 0, [{ productId: g[3].id, qty: 2 }], 'PLACED', new Date(now.getTime() - 3 * 3_600_000), false);
    const sub = g.find((p) => p.subscribeBps > 0) ?? g[0];
    await prisma.martSubscription.create({ data: { userId: demoMember.id, productId: sub.id, qty: 1, everyDays: 30, nextOn: new Date(now.getTime() + 2 * DAY), lastOrderedAt: new Date(now.getTime() - 28 * DAY) } });
    for (const p of [g[4], fit[1], fit[2]]) if (p) await prisma.martWishlist.create({ data: { userId: demoMember.id, productId: p.id } });
  }

  // Ratings from the sample reviews.
  for (const s of sellers) {
    const prods = await prisma.martProduct.findMany({ where: { orgId: s.org.id }, select: { id: true } });
    for (const p of prods) {
      const a = await prisma.martReview.aggregate({ where: { productId: p.id, hidden: false }, _avg: { rating: true }, _count: true });
      if (a._count) await prisma.martProduct.update({ where: { id: p.id }, data: { ratingAvg: Math.round((a._avg.rating ?? 0) * 10) / 10, ratingCount: a._count } });
    }
    const a = await prisma.martReview.aggregate({ where: { orgId: s.org.id, hidden: false }, _avg: { rating: true }, _count: true });
    await prisma.organization.update({ where: { id: s.org.id }, data: { ratingAvg: Math.round((a._avg.rating ?? 0) * 10) / 10, ratingCount: a._count } });
  }
  void MART_CATEGORIES;
  return { sellers: sellers.length, products: productCount, orders, reviews };
}
