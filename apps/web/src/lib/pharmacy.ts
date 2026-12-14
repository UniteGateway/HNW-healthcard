'use client';
import { useQuery } from '@tanstack/react-query';
import type { DeliveryMode, DrugSchedule, PharmacyOrderStatus, RxReviewStatus } from '@hnw/validation';
import { api } from './api';

export interface Medicine { id: string; name: string; genericName: string; strength: string; form: string; packSize: string; manufacturer: string; schedule: DrugSchedule; category: string; mrpPaise: number; description: string | null; isDemo: boolean }
export interface MedicineHit extends Medicine { rxRequired: boolean; onlineSale: boolean; fromPaise: number | null; pharmacies: number }
export interface StoreLite { id: string; displayName: string; slug?: string; city: string; state?: string; addressLine: string; pincode: string; contactPhone: string; ratingAvg?: number; ratingCount?: number; isDemo: boolean }
export interface Offer { productId: string; pricePaise: number; mrpPaise: number; inStock: boolean; lowStock: boolean; org: StoreLite; homeDelivery: boolean; storePickup: boolean }
export interface MedicineDetail extends MedicineHit { offers: Offer[]; alternatives: number }
export interface Store extends StoreLite { products: number; homeDelivery: boolean; storePickup: boolean; openingHours: string | null; deliveryEstimate: string | null; deliversHere: boolean | null; samePincode: boolean | null }
export interface Discount { id: string; name: string; percentBps: number; appliesTo: string; category: string | null; minOrderPaise: number; endsAt: string | null; org: { id: string; displayName: string; city: string } }
export interface CartLine { productId: string; qty: number; pricePaise: number; mrpPaise: number; stock: number; discountPaise: number; lineTotal: number; offer: { id: string; name: string; percentBps: number } | null; medicine: { id: string; name: string; strength: string; packSize: string; form: string; genericName: string; schedule: DrugSchedule; rxRequired: boolean } }
export interface Cart {
  org: (StoreLite & { homeDelivery: boolean; storePickup: boolean; servicePincodes: string[]; deliveryEstimate: string | null }) | null;
  lines: CartLine[]; rxRequired: boolean; problems: string[]; salesEnabled: boolean;
  totals: { grossPaise: number; discountPaise: number; goodsPaise: number; deliveryFeePaise: number; totalPaise: number };
}
export interface Rx {
  id: string; code: string; source: 'HNW_ERX' | 'UPLOAD'; hasFile: boolean; doctorName: string; doctorRegNo: string | null; patientName: string; issuedOn: string; createdAt?: string; expired: boolean; isDemo?: boolean;
  erx: { code: string; validUntil: string; consultCode?: string; items: Array<{ name: string; strength?: string; dose: string; frequency: string; durationDays: number; list?: string }> } | null;
  orders?: Array<{ id: string; code: string; status: PharmacyOrderStatus; rxStatus: RxReviewStatus; rxNote: string | null; pharmacy: string }>;
}
export interface OrderItem { id: string; medicineId: string; name: string; strength: string; packSize: string; schedule: DrugSchedule; rxRequired: boolean; qty: number; unitPricePaise: number; mrpPaise: number; discountPaise: number; lineTotalPaise: number; returnedQty: number; batches: Array<{ batchId?: string; batchNo: string; expiresOn: string; qty: number }> }
export interface OrderReturn { id: string; code: string; status: string; reason: string; amountPaise: number; decisionNote: string | null; createdAt: string; items: Array<{ itemId: string; qty: number }> }
export interface Order {
  id: string; code: string; status: PharmacyOrderStatus; rxStatus: RxReviewStatus; rxNote: string | null; rxReviewedAt: string | null; mode: DeliveryMode;
  org: { id: string; displayName: string; city: string; addressLine: string; contactPhone: string; isDemo: boolean };
  delivery: { patientName: string; phone: string; line1?: string; line2?: string; landmark?: string; city?: string; state?: string; pincode?: string; notes?: string } | null;
  grossPaise: number; discountPaise: number; deliveryFeePaise: number; totalPaise: number; refundedPaise: number;
  paidAt: string | null; confirmedAt: string | null; packedAt: string | null; dispatchedAt: string | null; deliveredAt: string | null; cancelledAt: string | null; cancelReason: string | null; createdAt: string;
  rider: { name: string; phone: string } | null; otp: string | null; rx: (Rx & { patientName: string }) | null; items: OrderItem[];
  events: Array<{ label: string; note: string | null; at: string }>; returns: OrderReturn[]; canCancel: boolean; canReturn: boolean; returnDaysLeft: number | null; isDemo: boolean; iAmPharmacist?: boolean;
}
export interface OrderLite { id: string; code: string; status: PharmacyOrderStatus; rxStatus: RxReviewStatus; mode: DeliveryMode; totalPaise: number; refundedPaise: number; createdAt: string; deliveredAt: string | null; org: { id: string; displayName: string; city: string }; items: string[]; isDemo: boolean }
export interface MyReturn { id: string; code: string; status: string; reason: string; note: string | null; amountPaise: number; decisionNote: string | null; createdAt: string; decidedAt: string | null; order: { id: string; code: string; pharmacy: string }; items: Array<{ name: string; qty: number }> }
export interface Question { id: string; org: { id: string; displayName: string }; medicine: { id: string; name: string; strength: string } | null; question: string; answer: { text: string; by: string } | null; createdAt: string; answeredAt: string | null }
export interface Refill { id: string; medicine: Medicine; orgId: string | null; everyDays: number; nextDueAt: string; active: boolean; due: boolean }

export const ORDER_TONE: Record<PharmacyOrderStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger' | 'orange'> = {
  PLACED: 'info', CONFIRMED: 'info', PACKED: 'warning', OUT_FOR_DELIVERY: 'orange', READY_FOR_PICKUP: 'orange', DELIVERED: 'success', CANCELLED: 'neutral', REJECTED: 'danger',
};
export const RXR_TONE: Record<RxReviewStatus, 'neutral' | 'warning' | 'success' | 'danger'> = { NOT_REQUIRED: 'neutral', PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger' };
export const RXR_LABEL: Record<RxReviewStatus, string> = { NOT_REQUIRED: 'No prescription needed', PENDING: 'Pharmacist checking prescription', APPROVED: 'Prescription approved', REJECTED: 'Prescription not accepted' };

export const useCart = (enabled = true, mode: DeliveryMode = 'HOME_DELIVERY') => useQuery({ queryKey: ['pharmacy', 'cart', mode], queryFn: () => api<Cart>(`/pharmacy/cart?mode=${mode}`), enabled });
export const useMyOrders = (enabled = true) => useQuery({ queryKey: ['pharmacy', 'orders'], queryFn: () => api<OrderLite[]>('/pharmacy/orders'), enabled });
export const useMyRx = (enabled = true) => useQuery({ queryKey: ['pharmacy', 'rx'], queryFn: () => api<Rx[]>('/pharmacy/rx'), enabled });
export const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;
