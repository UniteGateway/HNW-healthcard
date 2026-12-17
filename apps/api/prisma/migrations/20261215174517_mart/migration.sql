-- CreateEnum
CREATE TYPE "MartOrderStatus" AS ENUM ('PLACED', 'ACCEPTED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REJECTED');

-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'FSSAI_LICENCE';

-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'SELLER';

-- CreateTable
CREATE TABLE "SellerProfile" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "tagline" TEXT,
    "about" TEXT,
    "dispatchDays" INTEGER NOT NULL DEFAULT 2,
    "shipsTo" TEXT NOT NULL DEFAULT 'ALL_INDIA',
    "states" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "returnAddress" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartProduct" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "food" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attributes" JSONB NOT NULL DEFAULT '[]',
    "unit" TEXT NOT NULL,
    "mrpPaise" INTEGER NOT NULL,
    "pricePaise" INTEGER NOT NULL,
    "gstRateBps" INTEGER NOT NULL,
    "hsnCode" TEXT NOT NULL,
    "returnDays" INTEGER NOT NULL DEFAULT 0,
    "subscribeBps" INTEGER NOT NULL DEFAULT 0,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "shelfLifeMonths" INTEGER,
    "imageFileId" TEXT,
    "imageKey" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "takenDownAt" TIMESTAMP(3),
    "takedownReason" TEXT,
    "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "soldCount" INTEGER NOT NULL DEFAULT 0,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MartProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartStockMove" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "orderId" TEXT,
    "actorUserId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartStockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartCartItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "subscribe" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartWishlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartWishlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartCoupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orgId" TEXT,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "minOrderPaise" INTEGER NOT NULL DEFAULT 0,
    "maxDiscountPaise" INTEGER,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "usageLimit" INTEGER,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartCoupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartCheckout" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "couponId" TEXT,
    "couponPaise" INTEGER NOT NULL DEFAULT 0,
    "gateway" TEXT,
    "gatewayRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "status" "MartOrderStatus" NOT NULL DEFAULT 'PLACED',
    "deliveryCipher" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "goodsPaise" INTEGER NOT NULL,
    "sellerCouponPaise" INTEGER NOT NULL DEFAULT 0,
    "platformCouponPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL,
    "taxablePaise" INTEGER NOT NULL,
    "commissionBps" INTEGER NOT NULL,
    "tcsBps" INTEGER NOT NULL,
    "tdsBps" INTEGER NOT NULL,
    "courier" TEXT,
    "trackingNo" TEXT,
    "expectedOn" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "packedAt" TIMESTAMP(3),
    "shippedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "refundedPaise" INTEGER NOT NULL DEFAULT 0,
    "settleAfter" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "sellerNetPaise" INTEGER,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MartOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartOrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "food" BOOLEAN NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPricePaise" INTEGER NOT NULL,
    "mrpPaise" INTEGER NOT NULL,
    "subscribeDiscountPaise" INTEGER NOT NULL DEFAULT 0,
    "lineTotalPaise" INTEGER NOT NULL,
    "gstRateBps" INTEGER NOT NULL,
    "hsnCode" TEXT NOT NULL,
    "returnDays" INTEGER NOT NULL,
    "returnedQty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MartOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartOrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "note" TEXT,
    "actorUserId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartOrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartReturn" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "amountPaise" INTEGER NOT NULL,
    "restocked" BOOLEAN NOT NULL DEFAULT false,
    "decisionNote" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartReview" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sellerReply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "hiddenReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "everyDays" INTEGER NOT NULL,
    "nextOn" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastOrderedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MartCouponUse" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MartCouponUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SellerProfile_orgId_key" ON "SellerProfile"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "MartProduct_slug_key" ON "MartProduct"("slug");

-- CreateIndex
CREATE INDEX "MartProduct_orgId_idx" ON "MartProduct"("orgId");

-- CreateIndex
CREATE INDEX "MartProduct_store_category_idx" ON "MartProduct"("store", "category");

-- CreateIndex
CREATE INDEX "MartStockMove_productId_at_idx" ON "MartStockMove"("productId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "MartCartItem_userId_productId_key" ON "MartCartItem"("userId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "MartWishlist_userId_productId_key" ON "MartWishlist"("userId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "MartCoupon_code_key" ON "MartCoupon"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MartCheckout_code_key" ON "MartCheckout"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MartCheckout_userId_idempotencyKey_key" ON "MartCheckout"("userId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "MartOrder_code_key" ON "MartOrder"("code");

-- CreateIndex
CREATE INDEX "MartOrder_orgId_status_idx" ON "MartOrder"("orgId", "status");

-- CreateIndex
CREATE INDEX "MartOrder_userId_createdAt_idx" ON "MartOrder"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MartReturn_code_key" ON "MartReturn"("code");

-- CreateIndex
CREATE INDEX "MartReturn_orderId_idx" ON "MartReturn"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "MartReview_itemId_key" ON "MartReview"("itemId");

-- CreateIndex
CREATE INDEX "MartReview_productId_createdAt_idx" ON "MartReview"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "MartReview_orgId_idx" ON "MartReview"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "MartSubscription_userId_productId_key" ON "MartSubscription"("userId", "productId");

-- CreateIndex
CREATE INDEX "MartCouponUse_couponId_userId_idx" ON "MartCouponUse"("couponId", "userId");

-- AddForeignKey
ALTER TABLE "SellerProfile" ADD CONSTRAINT "SellerProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartProduct" ADD CONSTRAINT "MartProduct_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartStockMove" ADD CONSTRAINT "MartStockMove_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MartProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartCartItem" ADD CONSTRAINT "MartCartItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartCartItem" ADD CONSTRAINT "MartCartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MartProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartWishlist" ADD CONSTRAINT "MartWishlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartWishlist" ADD CONSTRAINT "MartWishlist_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MartProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartCoupon" ADD CONSTRAINT "MartCoupon_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartCheckout" ADD CONSTRAINT "MartCheckout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartCheckout" ADD CONSTRAINT "MartCheckout_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "MartCoupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartOrder" ADD CONSTRAINT "MartOrder_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "MartCheckout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartOrder" ADD CONSTRAINT "MartOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartOrder" ADD CONSTRAINT "MartOrder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartOrderItem" ADD CONSTRAINT "MartOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MartOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartOrderEvent" ADD CONSTRAINT "MartOrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MartOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartReturn" ADD CONSTRAINT "MartReturn_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MartOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartReturn" ADD CONSTRAINT "MartReturn_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MartOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartReview" ADD CONSTRAINT "MartReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MartProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartReview" ADD CONSTRAINT "MartReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartReview" ADD CONSTRAINT "MartReview_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MartOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartSubscription" ADD CONSTRAINT "MartSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MartSubscription" ADD CONSTRAINT "MartSubscription_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MartProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
