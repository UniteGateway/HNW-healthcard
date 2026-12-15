'use client';
import { useQuery } from '@tanstack/react-query';
import type { MartOrderStatus, MartStore } from '@hnw/validation';
import { api } from './api';

export interface SellerLite { id: string; displayName: string; slug?: string; city: string; state?: string; ratingAvg: number; ratingCount: number; isDemo: boolean }
export interface ProductCard {
  id: string; slug: string; name: string; brand: string; category: string; store: MartStore; food: boolean; unit: string; mrpPaise: number; pricePaise: number; subscribeBps: number;
  stock: number; imageFileId: string | null; imageKey: string | null; ratingAvg: number; ratingCount: number; soldCount?: number; returnDays: number; isDemo: boolean; orgId: string;
  org?: SellerLite; offPct: number; inStock: boolean; lowStock: boolean;
}
export interface ProductDetail extends ProductCard {
  description: string; highlights: string[]; attributes: Array<{ key: string; value: string }>; gstRateBps: number; hsnCode: string; shelfLifeMonths: number | null; returnPolicy: string;
  seller: SellerLite & { dispatchDays: number; shipsTo: string; states: string[] };
  ratingDistribution: Array<{ rating: number; count: number }>; similar: ProductCard[]; wished: boolean;
  subscription: { id: string; status: string; everyDays: number; nextOn: string } | null;
}
export interface Coupon { id: string; code: string; title: string; kind: 'PERCENT' | 'FLAT'; value: number; minOrderPaise: number; maxDiscountPaise: number | null; endsAt: string | null; orgId: string | null; seller: string | null; fundedBy: 'HNW' | 'SELLER'; isDemo: boolean }
export interface CartView {
  items: Array<{ id: string; productId: string; qty: number; subscribe: boolean; problem: string | null; product: ProductCard }>;
  sellers: Array<{ orgId: string; seller: string; dispatchDays: number; goodsPaise: number; sellerCouponPaise: number; platformCouponPaise: number; shippingPaise: number; totalPaise: number; lines: Array<{ productId: string; qty: number; gross: number; subscribeDiscount: number; total: number }> }>;
  goodsPaise: number; couponPaise: number; shippingPaise: number; totalPaise: number; mrpSavingsPaise: number;
  coupon: { code: string; fundedBy: 'HNW' | 'SELLER' } | null; couponMessage: string | null; canCheckout: boolean; salesEnabled: boolean;
}
export interface OrderItem { id: string; productId: string; name: string; brand: string; unit: string; category: string; food: boolean; qty: number; unitPricePaise: number; mrpPaise: number; subscribeDiscountPaise: number; lineTotalPaise: number; sellerCouponSharePaise: number; platformCouponSharePaise: number; returnDays: number; returnedQty: number; reviewed: boolean; canReturn: boolean }
export interface MartReturn { id: string; code: string; orderId: string; itemId: string; qty: number; reason: string; details: string | null; status: string; amountPaise: number; restocked: boolean; decisionNote: string | null; decidedAt: string | null; createdAt: string }
export interface MartOrder {
  id: string; code: string; checkoutCode: string; status: MartOrderStatus; seller: { id: string; displayName: string; city: string; contactPhone: string; isDemo: boolean };
  delivery: { name: string; phone: string; line1: string; line2?: string; landmark?: string; city: string; state: string; pincode: string } | null;
  city: string | null; state: string | null; pincode: string | null;
  goodsPaise: number; sellerCouponPaise: number; platformCouponPaise: number; shippingPaise: number; totalPaise: number; refundedPaise: number;
  courier: string | null; trackingNo: string | null; expectedOn: string | null; createdAt: string; acceptedAt: string | null; packedAt: string | null; shippedAt: string | null; deliveredAt: string | null;
  cancelledAt: string | null; cancelReason: string | null; returnWindowEndsAt: string | null; settleAfter: string | null; settledAt: string | null; sellerNetPaise?: number | null; commissionBps?: number;
  canCancel: boolean; items: OrderItem[]; events: Array<{ id: string; label: string; note: string | null; at: string }>; returns: MartReturn[]; isDemo: boolean;
}
export interface Subscription { id: string; productId: string; qty: number; everyDays: number; nextOn: string; status: string; lastOrderedAt: string | null; due: boolean; product: ProductCard }

export const ORDER_TONE: Record<MartOrderStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger' | 'orange'> = { PLACED: 'info', ACCEPTED: 'info', PACKED: 'warning', SHIPPED: 'orange', DELIVERED: 'success', CANCELLED: 'neutral', REJECTED: 'danger' };
export const couponLabel = (c: Pick<Coupon, 'kind' | 'value' | 'maxDiscountPaise'>) => (c.kind === 'PERCENT' ? `${c.value / 100}% off${c.maxDiscountPaise ? `, up to ₹${c.maxDiscountPaise / 100}` : ''}` : `₹${c.value / 100} off`);

export const useMartCart = (enabled = true, coupon?: string) => useQuery({ queryKey: ['mart', 'cart', coupon ?? ''], queryFn: () => api<CartView>(`/mart/cart${coupon ? `?coupon=${encodeURIComponent(coupon)}` : ''}`), enabled });
export const useMartOrders = (enabled = true) => useQuery({ queryKey: ['mart', 'orders'], queryFn: () => api<MartOrder[]>('/mart/orders'), enabled });
export const useWishlist = (enabled = true) => useQuery({ queryKey: ['mart', 'wishlist'], queryFn: () => api<Array<{ id: string; addedAt: string; available: boolean; product: ProductCard }>>('/mart/wishlist'), enabled });

const COMPARE_KEY = 'hnw.mart.compare';
export const compareIds = (): string[] => {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(window.localStorage.getItem(COMPARE_KEY) ?? '[]'); } catch { return []; }
};
export const setCompareIds = (ids: string[]) => {
  window.localStorage.setItem(COMPARE_KEY, JSON.stringify(ids.slice(0, 4)));
  window.dispatchEvent(new Event('hnw-compare'));
};
