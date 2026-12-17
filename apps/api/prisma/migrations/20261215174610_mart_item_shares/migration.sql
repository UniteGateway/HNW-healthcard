-- AlterTable
ALTER TABLE "MartOrderItem" ADD COLUMN     "platformCouponSharePaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sellerCouponSharePaise" INTEGER NOT NULL DEFAULT 0;
