import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaService } from './common/prisma.service';
import { AuditService } from './common/audit.service';
import { NotificationsService } from './common/notifications.service';
import { Public } from './common/auth.decorators';
import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { RealtimeGateway } from './realtime/realtime.gateway';
import { ComplianceService } from './providers/compliance.service';
import { ProvidersService } from './providers/providers.service';
import { ProvidersController } from './providers/providers.controller';
import { AvailabilityService } from './resources/availability.service';
import { ResourcesService } from './resources/resources.service';
import { ResourcesController } from './resources/resources.controller';
import { MarketplaceService } from './marketplace/marketplace.service';
import { MarketplaceController } from './marketplace/marketplace.controller';
import { LedgerService } from './finance/ledger.service';
import { InvoiceService } from './finance/invoice.service';
import { FinanceService } from './finance/finance.service';
import { PAYMENT_GATEWAY, gatewayFactory } from './finance/payment-gateway';
import { BookingsService } from './bookings/bookings.service';
import { BookingsController } from './bookings/bookings.controller';
import { AnalyticsService } from './analytics/analytics.service';
import { AnalyticsController } from './analytics/analytics.controller';
import { AdminService } from './admin/admin.service';
import { SuperAdminController } from './superadmin/superadmin.controller';
import { SuperAdminService } from './superadmin/superadmin.service';
import { FraudService } from './superadmin/fraud.service';
import { SiteController } from './site/site.controller';
import { PracticeController } from './practice/practice.controller';
import { PracticeService } from './practice/practice.service';
import { PharmacyController } from './pharmacy/pharmacy.controller';
import { PharmacyService } from './pharmacy/pharmacy.service';
import { MartController } from './mart/mart.controller';
import { MartService } from './mart/mart.service';
import { RewardsController } from './rewards/rewards.controller';
import { RewardsService } from './rewards/rewards.service';
import { BloodController } from './blood/blood.controller';
import { BloodService } from './blood/blood.service';
import { BsquareController } from './bsquare/bsquare.controller';
import { BsquareService } from './bsquare/bsquare.service';
import { WellnessController } from './wellness/wellness.controller';
import { WellnessService } from './wellness/wellness.service';
import { CommunityController } from './community/community.controller';
import { WealthController } from './wealth/wealth.controller';
import { WealthService } from './wealth/wealth.service';
import { FinancePartnerService } from './wealth/finance-partner.service';
import { KioskController } from './kiosk/kiosk.controller';
import { HospitalStayController } from './hospital-stay/hospital-stay.controller';
import { HospitalStayService } from './hospital-stay/hospital-stay.service';
import { KioskService } from './kiosk/kiosk.service';
import { CommunityService } from './community/community.service';
import { SchoolService } from './bsquare/school.service';
import { CorporateController } from './corporate/corporate.controller';
import { CorporateService } from './corporate/corporate.service';
import { SiteService } from './site/site.service';
import { AdminController } from './admin/admin.controller';
import { MembershipService } from './membership/membership.service';
import { MembershipController } from './membership/membership.controller';
import { OpdService } from './opd/opd.service';
import { TeleController } from './tele/tele.controller';
import { TeleService } from './tele/tele.service';
import { LegalController } from './legal/legal.controller';
import { LegalService } from './legal/legal.service';
import { VIDEO_PROVIDER, videoFactory } from './tele/video-provider';
import { LabsController } from './labs/labs.controller';
import { LabsService } from './labs/labs.service';
import { AgentsController } from './agents/agents.controller';
import { AgentsService } from './agents/agents.service';
import { AiController } from './ai/ai.controller';
import { AiService } from './ai/ai.service';
import { IotService } from './ai/iot.service';
import { RecordsService } from './labs/records.service';
import { SecurityController } from './security/security.controller';
import { SecurityService } from './security/security.service';
import { SupportController } from './support/support.controller';
import { SupportService } from './support/support.service';
import { PrivacyController } from './privacy/privacy.controller';
import { PrivacyService } from './privacy/privacy.service';
import { BLOB_STORE, StorageService, blobStoreFactory } from './storage/storage.service';
import { OpdController } from './opd/opd.controller';
import { AccountService } from './account/account.service';
import { AccountController } from './account/account.controller';
import { SMS_GATEWAY, smsFactory } from './account/sms-gateway';

@Controller()
class HealthController {
  constructor(private readonly prisma: PrismaService) {}
  @Public()
  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { ok: true, service: 'hnw-api', time: new Date().toISOString() };
  }
}

import { MemberController } from './member/member.controller';
import { MemberAccountService } from './member/member-account.service';
import { FamilyService } from './member/family.service';
import { PasskeyService } from './member/passkey.service';
import { InsightsService } from './member/insights.service';
import { EMAIL_GATEWAY, emailFactory } from './member/email-gateway';

@Module({
  imports: [
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: process.env.NODE_ENV === 'test' ? 10_000 : 300 }]),
  ],
  controllers: [AiController, AgentsController, 
    LegalController,
    HealthController,
    LabsController,
    SecurityController,
    SupportController,
    PrivacyController,
    AuthController,
    ProvidersController,
    ResourcesController,
    MarketplaceController,
    BookingsController,
    AnalyticsController,
    AdminController,
    SuperAdminController, SiteController, PracticeController, PharmacyController, MartController, RewardsController, CorporateController, BloodController, BsquareController, WellnessController, CommunityController,
    WealthController,
    KioskController,
    HospitalStayController,
    MembershipController,
    OpdController,
    TeleController,
    AccountController,
    MemberController,
  ],
  providers: [
    RewardsService,
    CorporateService, BloodService, BsquareService, SchoolService, WellnessService, CommunityService,
    WealthService,
    FinancePartnerService,
    KioskService,
    HospitalStayService,
    PrismaService,
    AuditService,
    NotificationsService,
    AuthService,
    RealtimeGateway,
    ComplianceService,
    ProvidersService,
    AvailabilityService,
    ResourcesService,
    MarketplaceService,
    LedgerService,
    InvoiceService,
    { provide: PAYMENT_GATEWAY, useFactory: gatewayFactory },
    FinanceService,
    BookingsService,
    AnalyticsService,
    AdminService,
    SuperAdminService, SiteService, PracticeService, PharmacyService, MartService,
    FraudService,
    MembershipService,
    OpdService,
    TeleService,
    LegalService,
    { provide: VIDEO_PROVIDER, useFactory: videoFactory },
    { provide: BLOB_STORE, useFactory: blobStoreFactory },
    StorageService,
    LabsService, AiService, AgentsService, IotService,
    RecordsService,
    SecurityService,
    SupportService,
    PrivacyService,
    AccountService,
    { provide: SMS_GATEWAY, useFactory: smsFactory },
    { provide: EMAIL_GATEWAY, useFactory: emailFactory },
    MemberAccountService,
    FamilyService,
    PasskeyService,
    InsightsService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
