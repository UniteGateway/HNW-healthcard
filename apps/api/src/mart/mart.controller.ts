import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Res, Delete } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  SUBSCRIBE_EVERY_DAYS,
  commissionSchema,
  martCartAddSchema,
  martCartQtySchema,
  martCheckoutSchema,
  martCouponSchema,
  martProductSchema,
  martRejectSchema,
  martReplySchema,
  martReturnDecisionSchema,
  martReturnSchema,
  martReviewSchema,
  martSettingsSchema,
  martShipSchema,
  martStockSchema,
  martStoreProfileSchema,
  martSubscriptionSchema,
  martTakedownSchema,
  rolesFor,
  type MartCheckoutInput,
  type MartCouponInput,
  type MartProductInput,
  type MartReturnInput,
  type MartSettings,
  type MartStoreProfileInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { MartService } from './mart.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(300) });
const wishSchema = z.object({ productId: z.string().min(1) });
const subAction = z.object({ action: z.enum(['pause', 'resume', 'cancel', 'skip', 'order']), qty: z.coerce.number().int().min(1).max(10).optional(), everyDays: z.coerce.number().int().refine((v) => (SUBSCRIBE_EVERY_DAYS as readonly number[]).includes(v)).optional() });
const imageSchema = z.object({ name: z.string().trim().min(1).max(120), mime: z.enum(['image/png', 'image/jpeg']), base64: z.string().min(10).max(3_000_000) });
const num = (v?: string) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);

@ApiTags('hnwmart')
@Controller()
export class MartController {
  constructor(private readonly svc: MartService) {}

  /* ---------- public ---------- */
  @Public() @Get('mart/home')
  home(@CurrentUser() u?: AuthUser) { return this.svc.home(u); }

  @Public() @Get('mart/categories')
  categories() { return this.svc.categories(); }

  @Public() @Get('mart/products')
  search(@Query() q: Record<string, string>) {
    return this.svc.search({ q: q.q, store: q.store, category: q.category, orgId: q.seller, sort: q.sort, minPaise: num(q.min), maxPaise: num(q.max), inStock: q.inStock === '1', page: num(q.page) });
  }

  @Public() @Get('mart/compare')
  compare(@Query('ids') ids = '') { return this.svc.compare(ids.split(',')); }

  @Public() @Get('mart/products/:id')
  product(@Param('id') id: string, @CurrentUser() u?: AuthUser) { return this.svc.product(id, u); }

  @Public() @Get('mart/products/:id/reviews')
  reviews(@Param('id') id: string, @Query('page') page?: string) { return this.svc.reviews(id, num(page) ?? 1); }

  @Public() @Get('mart/sellers/:orgId')
  storefront(@Param('orgId') orgId: string) { return this.svc.storefront(orgId); }

  @Public() @Get('mart/coupons')
  coupons() { return this.svc.coupons(); }

  @Public() @Get('mart/settings')
  settings() { return this.svc.publicSettings(); }

  @Public() @Get('mart/images/:productId')
  async image(@Param('productId') id: string, @Res() res: Response) {
    const f = await this.svc.image(id);
    res.setHeader('Content-Type', f.file.mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(f.bytes);
  }

  /* ---------- member ---------- */
  @Get('mart/cart')
  cart(@CurrentUser() u: AuthUser, @Query('coupon') coupon?: string) { return this.svc.cart(u, coupon); }

  @Post('mart/cart') @HttpCode(200)
  add(@CurrentUser() u: AuthUser, @Body(zbody(martCartAddSchema)) b: z.infer<typeof martCartAddSchema>) { return this.svc.addToCart(u, b); }

  @Patch('mart/cart/:productId')
  qty(@CurrentUser() u: AuthUser, @Param('productId') p: string, @Body(zbody(martCartQtySchema.extend({ subscribe: z.boolean().optional() }))) b: { qty: number; subscribe?: boolean }) { return this.svc.setCartQty(u, p, b.qty, b.subscribe); }

  @Delete('mart/cart')
  clear(@CurrentUser() u: AuthUser) { return this.svc.clearCart(u); }

  @Get('mart/wishlist')
  wishlist(@CurrentUser() u: AuthUser) { return this.svc.wishlist(u); }

  @Post('mart/wishlist') @HttpCode(200)
  wish(@CurrentUser() u: AuthUser, @Body(zbody(wishSchema)) b: { productId: string }) { return this.svc.wish(u, b.productId); }

  @Delete('mart/wishlist/:productId')
  unwish(@CurrentUser() u: AuthUser, @Param('productId') p: string) { return this.svc.unwish(u, p); }

  @Post('mart/checkout')
  checkout(@CurrentUser() u: AuthUser, @Body(zbody(martCheckoutSchema)) b: MartCheckoutInput) { return this.svc.checkout(u, b); }

  @Get('mart/checkouts/:code')
  checkoutDetail(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.checkoutDetail(u, code); }

  @Get('mart/orders')
  myOrders(@CurrentUser() u: AuthUser, @Query('status') status?: string) { return this.svc.myOrders(u, status); }

  @Get('mart/orders/:id')
  myOrder(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.myOrder(u, id); }

  @Post('mart/orders/:id/cancel') @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reasonSchema)) b: { reason: string }) { return this.svc.cancel(u, id, b.reason); }

  @Post('mart/orders/:id/received') @HttpCode(200)
  received(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.memberReceived(u, id); }

  @Post('mart/orders/:id/returns')
  requestReturn(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martReturnSchema)) b: MartReturnInput) { return this.svc.requestReturn(u, id, b); }

  @Get('mart/returns')
  myReturns(@CurrentUser() u: AuthUser) { return this.svc.myReturns(u); }

  @Get('mart/my-reviews')
  reviewable(@CurrentUser() u: AuthUser) { return this.svc.reviewable(u); }

  @Post('mart/reviews')
  review(@CurrentUser() u: AuthUser, @Body(zbody(martReviewSchema)) b: z.infer<typeof martReviewSchema>) { return this.svc.review(u, b); }

  @Get('mart/subscriptions')
  subscriptions(@CurrentUser() u: AuthUser) { return this.svc.subscriptions(u); }

  @Post('mart/subscriptions')
  subscribe(@CurrentUser() u: AuthUser, @Body(zbody(martSubscriptionSchema)) b: z.infer<typeof martSubscriptionSchema>) { return this.svc.subscribe(u, b); }

  @Patch('mart/subscriptions/:id')
  updateSub(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(subAction)) b: z.infer<typeof subAction>) { return this.svc.updateSubscription(u, id, b.action, { qty: b.qty, everyDays: b.everyDays }); }

  @Get('mart/recommendations')
  recommendations(@CurrentUser() u: AuthUser) { return this.svc.recommendations(u); }

  @Get('mart/payments')
  payments(@CurrentUser() u: AuthUser) { return this.svc.payments(u); }

  /* ---------- seller workspace ---------- */
  @Get('orgs/:orgId/mart/overview')
  overview(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.overview(u, orgId); }

  @Get('orgs/:orgId/mart/profile')
  profile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.profile(u, orgId); }

  @Put('orgs/:orgId/mart/profile')
  saveProfile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(martStoreProfileSchema)) b: MartStoreProfileInput) { return this.svc.saveProfile(u, orgId, b); }

  @Get('orgs/:orgId/mart/products')
  products(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('q') q?: string) { return this.svc.products(u, orgId, q); }

  @Post('orgs/:orgId/mart/products')
  addProduct(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(martProductSchema)) b: MartProductInput) { return this.svc.saveProduct(u, orgId, b); }

  @Get('mart/seller/products/:id')
  productForEdit(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.productForEdit(u, id); }

  @Put('orgs/:orgId/mart/products/:id')
  editProduct(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(martProductSchema)) b: MartProductInput) { return this.svc.saveProduct(u, orgId, b, id); }

  @Post('orgs/:orgId/mart/images')
  upload(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(imageSchema)) b: z.infer<typeof imageSchema>) { return this.svc.uploadImage(u, orgId, b); }

  @Post('mart/seller/products/:id/stock') @HttpCode(200)
  stock(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martStockSchema)) b: { delta: number; reason: string }) { return this.svc.adjustStock(u, id, b.delta, b.reason); }

  @Get('mart/seller/products/:id/moves')
  moves(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.stockMoves(u, id); }

  @Get('orgs/:orgId/mart/orders')
  sellerOrders(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('status') status?: string, @Query('queue') queue?: string) { return this.svc.sellerOrders(u, orgId, { status, queue }); }

  @Get('mart/seller/orders/:id')
  sellerOrder(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.sellerOrderDetail(u, id); }

  @Post('mart/seller/orders/:id/accept') @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.accept(u, id); }

  @Post('mart/seller/orders/:id/pack') @HttpCode(200)
  pack(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.pack(u, id); }

  @Post('mart/seller/orders/:id/ship') @HttpCode(200)
  ship(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martShipSchema)) b: z.infer<typeof martShipSchema>) { return this.svc.ship(u, id, b); }

  @Post('mart/seller/orders/:id/delivered') @HttpCode(200)
  delivered(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.sellerDelivered(u, id); }

  @Post('mart/seller/orders/:id/reject') @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martRejectSchema)) b: { reason: string }) { return this.svc.reject(u, id, b.reason); }

  @Get('orgs/:orgId/mart/returns')
  sellerReturns(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.sellerReturns(u, orgId); }

  @Post('mart/seller/returns/:id/decide') @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martReturnDecisionSchema)) b: z.infer<typeof martReturnDecisionSchema>) { return this.svc.decideReturn(u, id, b); }

  @Get('orgs/:orgId/mart/coupons')
  sellerCoupons(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.sellerCoupons(u, orgId); }

  @Post('orgs/:orgId/mart/coupons')
  addCoupon(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(martCouponSchema)) b: MartCouponInput) { return this.svc.saveCoupon(u, orgId, b); }

  @Put('orgs/:orgId/mart/coupons/:id')
  editCoupon(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(martCouponSchema)) b: MartCouponInput) { return this.svc.saveCoupon(u, orgId, b, id); }

  @Get('orgs/:orgId/mart/settlements')
  settlements(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.settlements(u, orgId); }

  @Get('orgs/:orgId/mart/analytics')
  analytics(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.analytics(u, orgId); }

  @Get('orgs/:orgId/mart/reviews')
  sellerReviews(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.sellerReviews(u, orgId); }

  @Post('mart/seller/reviews/:id/reply') @HttpCode(200)
  reply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martReplySchema)) b: { reply: string }) { return this.svc.reply(u, id, b.reply); }

  /* ---------- admin ---------- */
  @Can('providers.view') @Get('admin/mart/settings')
  adminSettings() { return this.svc.settings(); }

  @Can('mart.manage') @Put('admin/mart/settings')
  saveSettings(@CurrentUser() u: AuthUser, @Body(zbody(martSettingsSchema)) b: MartSettings) { return this.svc.saveSettings(u, b); }

  @Can('providers.view') @Get('admin/sellers')
  sellers() { return this.svc.adminSellers(); }

  @Can('mart.manage') @Patch('admin/sellers/:orgId/commission')
  commission(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(commissionSchema)) b: { commissionBps: number; reason: string }) { return this.svc.setCommission(u, orgId, b.commissionBps, b.reason); }

  @Can('providers.view') @Get('admin/mart/products')
  adminProducts(@Query() q: Record<string, string>) { return this.svc.adminProducts({ q: q.q, status: q.status, page: num(q.page) }); }

  @Can('mart.manage') @Post('admin/mart/products/:id/takedown') @HttpCode(200)
  takedown(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martTakedownSchema)) b: { reason: string }) { return this.svc.takedown(u, id, b.reason); }

  @Can('mart.manage') @Post('admin/mart/products/:id/restore') @HttpCode(200)
  restore(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martTakedownSchema)) b: { reason: string }) { return this.svc.takedown(u, id, b.reason, true); }

  @Can('mart.manage') @Post('admin/mart/reviews/:id/hide') @HttpCode(200)
  hideReview(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reasonSchema)) b: { reason: string }) { return this.svc.hideReview(u, id, b.reason); }

  @Can('payments.view') @Get('admin/mart/orders')
  adminOrders(@Query('status') status?: string) { return this.svc.adminOrders(status); }

  @Can('mart.manage') @Post('admin/mart/settle-due') @HttpCode(200)
  settleDue(@CurrentUser() u: AuthUser) { return this.svc.settleDue(u); }

  @Can('providers.view') @Get('admin/mart/coupons')
  adminCoupons() { return this.svc.adminCoupons(); }

  @Can('mart.manage') @Post('admin/mart/coupons')
  addHnwCoupon(@CurrentUser() u: AuthUser, @Body(zbody(martCouponSchema)) b: MartCouponInput) { return this.svc.saveCoupon(u, null, b); }

  @Can('mart.manage') @Put('admin/mart/coupons/:id')
  editHnwCoupon(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(martCouponSchema)) b: MartCouponInput) {
    if (!id) throw new BadRequestException('Coupon id missing');
    return this.svc.saveCoupon(u, null, b, id);
  }
}
