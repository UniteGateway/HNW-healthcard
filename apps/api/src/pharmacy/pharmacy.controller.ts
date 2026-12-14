import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  DELIVERY_MODES,
  assignRiderSchema,
  batchRecallSchema,
  cartAddSchema,
  cartQtySchema,
  commissionSchema,
  discountRuleSchema,
  handoverSchema,
  medicineSchema,
  pharmacistAnswerSchema,
  pharmacistQuestionSchema,
  pharmacyCheckoutSchema,
  pharmacyProductSchema,
  pharmacyProfileSchema,
  pharmacyRejectSchema,
  pharmacySettingsSchema,
  refillSchema,
  returnDecisionSchema,
  returnRequestSchema,
  rolesFor,
  rxFromErxSchema,
  rxReviewSchema,
  rxUploadSchema,
  stockAdjustSchema,
  stockReceiveSchema,
  type DiscountRuleInput,
  type MedicineInput,
  type PharmacyCheckoutInput,
  type PharmacyProductInput,
  type PharmacyProfileInput,
  type PharmacySettings,
  type ReturnRequestInput,
  type RxUploadInput,
  type StockReceiveInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { PharmacyService } from './pharmacy.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(300) });
const refillAction = z.object({ action: z.enum(['refilled', 'pause', 'resume']) });
const mode = (m?: string) => ((DELIVERY_MODES as readonly string[]).includes(m ?? '') ? m : 'HOME_DELIVERY') as 'HOME_DELIVERY' | 'STORE_PICKUP';

function sendFile(res: Response, f: { file: { name: string; mime: string }; bytes: Buffer }) {
  res.setHeader('Content-Type', f.file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${f.file.name.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.bytes);
}

@ApiTags('pharmacy')
@Controller()
export class PharmacyController {
  constructor(private readonly svc: PharmacyService) {}

  /* ---------- public ---------- */
  @Public() @Get('pharmacy/medicines')
  search(@Query() q: Record<string, string>) { return this.svc.searchMedicines({ q: q.q, category: q.category, city: q.city, page: Number(q.page) || 1 }); }

  @Public() @Get('pharmacy/categories')
  categories() { return this.svc.categories(); }

  @Public() @Get('pharmacy/medicines/:id')
  medicine(@Param('id') id: string, @Query('city') city?: string) { return this.svc.medicine(id, city); }

  @Public() @Get('pharmacy/medicines/:id/generics')
  generics(@Param('id') id: string) { return this.svc.generics(id); }

  @Public() @Get('pharmacy/stores')
  stores(@Query('city') city?: string, @Query('pincode') pincode?: string) {
    if (pincode && !/^[1-9]\d{5}$/.test(pincode)) throw new BadRequestException('Enter a 6-digit PIN code');
    return this.svc.stores({ city, pincode });
  }

  @Public() @Get('pharmacy/stores/:id')
  store(@Param('id') id: string) { return this.svc.store(id); }

  @Public() @Get('pharmacy/offers')
  offers(@Query('city') city?: string) { return this.svc.offers(city); }

  @Public() @Get('pharmacy/settings')
  async publicSettings() { const s = await this.svc.settings(); return { deliveryFeePaise: s.deliveryFeePaise, freeDeliveryAbovePaise: s.freeDeliveryAbovePaise, salesEnabled: s.salesEnabled }; }

  /* ---------- member: cart & checkout ---------- */
  @Get('pharmacy/cart')
  cart(@CurrentUser() u: AuthUser, @Query('mode') m?: string) { return this.svc.cart(u, mode(m)); }

  @Post('pharmacy/cart') @HttpCode(200)
  add(@CurrentUser() u: AuthUser, @Body(zbody(cartAddSchema)) b: z.infer<typeof cartAddSchema>) { return this.svc.addToCart(u, b); }

  @Patch('pharmacy/cart/:productId')
  qty(@CurrentUser() u: AuthUser, @Param('productId') p: string, @Body(zbody(cartQtySchema)) b: { qty: number }) { return this.svc.setCartQty(u, p, b.qty); }

  @Delete('pharmacy/cart')
  clear(@CurrentUser() u: AuthUser) { return this.svc.clearCart(u); }

  @Post('pharmacy/orders')
  checkout(@CurrentUser() u: AuthUser, @Body(zbody(pharmacyCheckoutSchema)) b: PharmacyCheckoutInput) { return this.svc.checkout(u, b); }

  @Get('pharmacy/orders')
  myOrders(@CurrentUser() u: AuthUser) { return this.svc.myOrders(u); }

  @Get('pharmacy/orders/:id')
  myOrder(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.myOrder(u, id); }

  @Post('pharmacy/orders/:id/cancel') @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reasonSchema)) b: { reason: string }) { return this.svc.cancel(u, id, b.reason); }

  @Post('pharmacy/orders/:id/reorder') @HttpCode(200)
  reorder(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.reorder(u, id); }

  @Post('pharmacy/orders/:id/returns')
  requestReturn(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(returnRequestSchema)) b: ReturnRequestInput) { return this.svc.requestReturn(u, id, b); }

  @Get('pharmacy/returns')
  myReturns(@CurrentUser() u: AuthUser) { return this.svc.myReturns(u); }

  /* ---------- member: prescriptions ---------- */
  @Get('pharmacy/rx')
  myRx(@CurrentUser() u: AuthUser) { return this.svc.myRx(u); }

  @Post('pharmacy/rx/upload')
  upload(@CurrentUser() u: AuthUser, @Body(zbody(rxUploadSchema)) b: RxUploadInput) { return this.svc.uploadRx(u, b); }

  @Post('pharmacy/rx/from-erx')
  fromErx(@CurrentUser() u: AuthUser, @Body(zbody(rxFromErxSchema)) b: { code: string }) { return this.svc.rxFromErx(u, b.code); }

  @Get('pharmacy/rx/:id')
  rx(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.rxDetail(u, id); }

  @Get('pharmacy/rx/:id/matches')
  matches(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('orgId') orgId?: string) { return this.svc.rxMatches(u, id, orgId); }

  @Get('pharmacy/rx/:id/file')
  async rxFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) { sendFile(res, await this.svc.rxFile(u, id)); }

  @Delete('pharmacy/rx/:id')
  deleteRx(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.deleteRx(u, id); }

  /* ---------- member: pharmacist questions & refills ---------- */
  @Get('pharmacy/questions')
  myQuestions(@CurrentUser() u: AuthUser) { return this.svc.myQuestions(u); }

  @Post('pharmacy/questions')
  ask(@CurrentUser() u: AuthUser, @Body(zbody(pharmacistQuestionSchema)) b: z.infer<typeof pharmacistQuestionSchema>) { return this.svc.ask(u, b); }

  @Get('pharmacy/refills')
  refills(@CurrentUser() u: AuthUser) { return this.svc.refills(u); }

  @Post('pharmacy/refills')
  addRefill(@CurrentUser() u: AuthUser, @Body(zbody(refillSchema)) b: z.infer<typeof refillSchema>) { return this.svc.addRefill(u, b); }

  @Patch('pharmacy/refills/:id')
  refill(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(refillAction)) b: z.infer<typeof refillAction>) { return this.svc.updateRefill(u, id, b.action); }

  @Delete('pharmacy/refills/:id')
  deleteRefill(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.deleteRefill(u, id); }

  /* ---------- pharmacy workspace ---------- */
  @Get('orgs/:orgId/pharmacy/overview')
  overview(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.overview(u, o); }

  @Put('orgs/:orgId/pharmacy/profile')
  saveProfile(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(pharmacyProfileSchema)) b: PharmacyProfileInput) { return this.svc.saveProfile(u, o, b); }

  @Get('orgs/:orgId/pharmacy/master')
  master(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query('q') q = '') { return this.svc.masterSearch(u, o, q); }

  @Get('orgs/:orgId/pharmacy/products')
  products(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.products(u, o); }

  @Post('orgs/:orgId/pharmacy/products')
  addProduct(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(pharmacyProductSchema)) b: PharmacyProductInput) { return this.svc.saveProduct(u, o, b); }

  @Patch('orgs/:orgId/pharmacy/products/:id')
  editProduct(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(pharmacyProductSchema)) b: PharmacyProductInput) { return this.svc.saveProduct(u, o, b, id); }

  @Post('orgs/:orgId/pharmacy/batches')
  receive(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(stockReceiveSchema)) b: StockReceiveInput) { return this.svc.receiveStock(u, o, b); }

  @Post('pharmacy/batches/:id/adjust') @HttpCode(200)
  adjust(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(stockAdjustSchema)) b: z.infer<typeof stockAdjustSchema>) { return this.svc.adjustStock(u, id, b.delta, b.reason); }

  @Post('pharmacy/batches/:id/recall') @HttpCode(200)
  recall(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(batchRecallSchema)) b: { reason: string }) { return this.svc.recallBatch(u, id, b.reason); }

  @Get('pharmacy/batches/:id/movements')
  movements(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.movements(u, id); }

  @Get('orgs/:orgId/pharmacy/discounts')
  discounts(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.discounts(u, o); }

  @Post('orgs/:orgId/pharmacy/discounts')
  addDiscount(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(discountRuleSchema)) b: DiscountRuleInput) { return this.svc.saveDiscount(u, o, b); }

  @Patch('orgs/:orgId/pharmacy/discounts/:id')
  editDiscount(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(discountRuleSchema)) b: DiscountRuleInput) { return this.svc.saveDiscount(u, o, b, id); }

  @Get('orgs/:orgId/pharmacy/orders')
  orders(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query() q: Record<string, string>) { return this.svc.orders(u, o, { status: q.status, queue: q.queue }); }

  @Get('pharmacy/staff/orders/:id')
  staffOrder(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.staffOrderDetail(u, id); }

  @Post('pharmacy/staff/orders/:id/rx-review') @HttpCode(200)
  rxReview(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rxReviewSchema)) b: z.infer<typeof rxReviewSchema>) { return this.svc.rxReview(u, id, b.decision, b.note); }

  @Post('pharmacy/staff/orders/:id/accept') @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.accept(u, id); }

  @Post('pharmacy/staff/orders/:id/pack') @HttpCode(200)
  pack(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.pack(u, id); }

  @Post('pharmacy/staff/orders/:id/dispatch') @HttpCode(200)
  dispatch(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const r = assignRiderSchema.safeParse(b);
    return this.svc.dispatch(u, id, r.success ? r.data : undefined);
  }

  @Post('pharmacy/staff/orders/:id/handover') @HttpCode(200)
  handover(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(handoverSchema)) b: { otp: string }) { return this.svc.handover(u, id, b.otp); }

  @Post('pharmacy/staff/orders/:id/reject') @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(pharmacyRejectSchema)) b: { reason: string }) { return this.svc.reject(u, id, b.reason); }

  @Get('orgs/:orgId/pharmacy/returns')
  returns(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.returns(u, o); }

  @Post('pharmacy/staff/returns/:id/decide') @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(returnDecisionSchema)) b: z.infer<typeof returnDecisionSchema>) { return this.svc.decideReturn(u, id, b); }

  @Get('orgs/:orgId/pharmacy/questions')
  questions(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.questions(u, o); }

  @Post('pharmacy/staff/questions/:id/answer') @HttpCode(200)
  answer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(pharmacistAnswerSchema)) b: { answer: string }) { return this.svc.answer(u, id, b.answer); }

  @Get('orgs/:orgId/pharmacy/reports')
  reports(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.reports(u, o); }

  /* ---------- HNW admin ---------- */
  @Get('admin/pharmacy/settings') @Can('providers.view')
  settings() { return this.svc.settings(); }

  @Put('admin/pharmacy/settings') @Can('pharmacy.manage')
  saveSettings(@CurrentUser() u: AuthUser, @Body(zbody(pharmacySettingsSchema)) b: PharmacySettings) { return this.svc.saveSettings(u, b); }

  @Get('admin/pharmacies') @Can('providers.view')
  pharmacies() { return this.svc.adminPharmacies(); }

  @Patch('admin/pharmacies/:orgId/commission') @Can('pharmacy.manage')
  commission(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(commissionSchema)) b: z.infer<typeof commissionSchema>) { return this.svc.setCommission(u, o, b.commissionBps, b.reason); }

  @Get('admin/pharmacy/orders') @Can('payments.view')
  adminOrders(@Query('status') s?: string) { return this.svc.adminOrders(s); }

  @Get('admin/medicines') @Can('providers.view')
  medicines(@Query('q') q = '', @Query('page') p?: string) { return this.svc.adminMedicines(q, Number(p) || 1); }

  @Post('admin/medicines') @Can('pharmacy.manage')
  addMedicine(@CurrentUser() u: AuthUser, @Body(zbody(medicineSchema)) b: MedicineInput) { return this.svc.saveMedicine(u, b); }

  @Patch('admin/medicines/:id') @Can('pharmacy.manage')
  editMedicine(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(medicineSchema)) b: MedicineInput) { return this.svc.saveMedicine(u, b, id); }
}
