'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import { ORG_REQUIRED_CREDENTIALS, CREDENTIAL_LABELS, providerRegistrationSchema } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';

type Form = z.input<typeof providerRegistrationSchema>;
const TYPES = [
  ['HOSPITAL', 'Hospital / nursing home — OTs, beds, staff, equipment'],
  ['DIAGNOSTIC_LAB', 'Diagnostic laboratory / imaging centre'],
  ['EQUIPMENT_OWNER', 'Medical equipment owner / rental company'],
  ['STAFFING_AGENCY', 'Healthcare staffing agency'],
  ['DOCTOR_PRACTICE', 'Individual doctor (independent practice)'],
  ['PHARMACY', 'Retail pharmacy / chemist — sell medicines to HNW members'],
  ['SELLER', 'HNWmart seller — organic food, nutrition, fitness and everyday products'],
  ['CORPORATE', 'Company — buy HNW memberships for employees or as gifts'],
  ['BLOOD_BANK', 'Licensed blood centre — show tested stock, receive requests, schedule donors and drives'],
  ['KIOSK_OPERATOR', 'Health kiosk operator or franchise partner — run HNW screening kiosks with calibrated devices and sell memberships'],
  ['FINANCIAL_PARTNER', 'Bank, NBFC, insurer or SEBI/AMFI-registered adviser — offer regulated loans, insurance and investments to consenting members'],
  ['SCHOOL', 'School — BSquare health camps, parent consent and notices (no access to children’s results)'],
] as const;

function RegisterForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const pre = TYPES.find(([v]) => v === sp.get('type'))?.[0] ?? 'HOSPITAL';
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, watch, formState } = useForm<Form>({ resolver: zodResolver(providerRegistrationSchema), defaultValues: { type: pre } });
  const type = watch('type');
  const e = formState.errors;
  const submit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const org = await api<{ id: string }>('/providers', { method: 'POST', body: v });
      await qc.invalidateQueries({ queryKey: ['me'] });
      router.push(`/partner/${org.id}/verification`);
    } catch (x) {
      setErr((x as Error).message);
    }
  });
  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_320px]" noValidate>
      <Card className="space-y-4 p-6">
        <Field label="Provider type" htmlFor="type" required><Select id="type" {...register('type')}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Legal name" htmlFor="legalName" required error={e.legalName?.message}><Input id="legalName" {...register('legalName')} /></Field>
          <Field label="Display name" htmlFor="displayName" required error={e.displayName?.message}><Input id="displayName" {...register('displayName')} /></Field>
          <Field label="GSTIN" htmlFor="gstin" hint="Optional for individual doctors" error={e.gstin?.message}><Input id="gstin" {...register('gstin')} /></Field>
          <Field label="Contact email" htmlFor="contactEmail" required error={e.contactEmail?.message}><Input id="contactEmail" type="email" {...register('contactEmail')} /></Field>
          <Field label="Contact mobile" htmlFor="contactPhone" required error={e.contactPhone?.message}><Input id="contactPhone" inputMode="tel" {...register('contactPhone')} /></Field>
          <Field label="PIN code" htmlFor="pincode" required error={e.pincode?.message}><Input id="pincode" inputMode="numeric" {...register('pincode')} /></Field>
        </div>
        <Field label="Address" htmlFor="addressLine" required error={e.addressLine?.message}><Input id="addressLine" {...register('addressLine')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City" htmlFor="city" required error={e.city?.message}><Input id="city" {...register('city')} /></Field>
          <Field label="State" htmlFor="state" required error={e.state?.message}><Input id="state" {...register('state')} /></Field>
        </div>
        <Field label="About" htmlFor="description"><Textarea id="description" rows={3} {...register('description')} /></Field>
        {err && <Notice tone="danger">{err}</Notice>}
        <Button type="submit" loading={formState.isSubmitting}>Create workspace</Button>
      </Card>
      <aside className="space-y-4">
        <Notice title="What happens next">You become the owner of a draft workspace. Upload the mandatory licences, then submit for HNW verification. Listings can only go live after verification.</Notice>
        <Card className="p-5">
          <h3 className="font-semibold text-navy">Mandatory documents</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{ORG_REQUIRED_CREDENTIALS[type as keyof typeof ORG_REQUIRED_CREDENTIALS]?.map((c) => <li key={c}>{CREDENTIAL_LABELS[c]}</li>)}</ul>
          {type === 'SELLER' && <p className="mt-2 text-sm text-slate-700">Then upload your business registration and GST certificate under Verification. Food and nutrition sellers also add an FSSAI licence. Medicines are sold only through HNW Pharmacy.</p>}
          {type === 'CORPORATE' && <p className="mt-2 text-sm text-slate-700">Then upload your certificate of incorporation (or other business registration) and GST certificate under Verification. Once HNW verifies them you can buy memberships for your employees from the corporate dashboard. You will never see employees' health information.</p>}
          {type === 'SCHOOL' && <p className="mt-2 text-sm text-slate-700">Then add your recognition or board affiliation certificate and UDISE+ code under Verification. Once HNW verifies them you can invite families and plan health camps. Schools never see an individual child’s health results.</p>}
          {type === 'KIOSK_OPERATOR' && <p className="mt-2 text-sm text-slate-700">Then add your business and GST registration under Verification, and your kiosks and their calibrated devices in the kiosk portal. HNW approves each kiosk before it can screen members. Screening is never a diagnosis, and you earn a flat fee per visit — nothing tied to doctor referrals.</p>}
          {type === 'FINANCIAL_PARTNER' && <p className="mt-2 text-sm text-slate-700">Then add your regulator licence or registration (RBI, IRDAI, SEBI or AMFI) and your grievance officer under Verification. HNW reviews every product before members see it. You only ever receive a member’s details after they consent — never their medical records.</p>}
          {type === 'BLOOD_BANK' && <p className="mt-2 text-sm text-slate-700">Then upload your blood centre licence (Form 28C or 28E under the Drugs and Cosmetics Rules) and bio-medical waste authorisation under Verification. Blood is never sold on HNW: you show only your processing charges, paid at your centre.</p>}
          {type === 'PHARMACY' && <p className="mt-2 text-sm text-slate-700">Then add your registered pharmacist (State Pharmacy Council registration). Only they can approve prescriptions. Any existing licensed pharmacy can join.</p>}
          <p className="mt-2 text-xs text-slate-500">Further documents are required per listing (e.g. AERB for radiation equipment, registrations for each professional).</p>
        </Card>
      </aside>
    </form>
  );
}

export default function RegisterProvider() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Provider portal" title="Register a provider" description="Join the HNW infrastructure marketplace as a verified provider." />
      <Suspense><RequireAuth>{() => <RegisterForm />}</RequireAuth></Suspense>
    </div>
  );
}
