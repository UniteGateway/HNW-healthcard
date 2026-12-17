'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Globe, Landmark, Mail, Phone } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { GRIEVANCE_ESCALATION, PARTNER_KIND_LABEL, PRODUCT_CATEGORY_LABEL, type PartnerKind, type ProductCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { WealthPage } from '@/components/wealth-ui';

interface P { id: string; name: string; city: string; state: string; isDemo: boolean; kind: PartnerKind; regulator: string; registrationNo: string; grievanceOfficer: string; grievanceEmail: string; grievancePhone: string; website: string | null; about: string | null; categories: ProductCategory[]; products: number }

function Body() {
  const q = useQuery({ queryKey: ['wealth', 'partners'], queryFn: () => api<P[]>('/wealth/partners') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<Landmark className="h-8 w-8" />} title="No partners yet" description="Verified banks, insurers and advisers will appear here." />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {q.data!.map((p) => (
        <Card key={p.id}><CardBody className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-navy text-white"><Landmark className="h-6 w-6" /></span>
              <div><h2 className="font-semibold text-navy">{p.name}</h2><p className="text-sm text-slate-500">{PARTNER_KIND_LABEL[p.kind]} · {p.city}</p></div>
            </div>
            {p.isDemo && <Badge tone="neutral">Sample</Badge>}
          </div>
          {p.about && <p className="text-sm text-slate-600">{p.about}</p>}
          <p className="flex items-center gap-1.5 text-sm"><BadgeCheck className="h-4 w-4 text-emerald-600" /> <span className="font-medium">{p.regulator}</span> <span className="text-slate-500">{p.registrationNo}</span></p>
          <div className="flex flex-wrap gap-1.5">{p.categories.map((c) => <Badge key={c} tone="gold">{PRODUCT_CATEGORY_LABEL[c]}</Badge>)}</div>
          <div className="rounded-2xl bg-soft p-3 text-sm">
            <p className="font-medium text-navy">Grievance officer: {p.grievanceOfficer}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600"><span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {p.grievanceEmail}</span><span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {p.grievancePhone}</span>{p.website && <span className="inline-flex items-center gap-1"><Globe className="h-3.5 w-3.5" /> {p.website.replace(/^https?:\/\//, '')}</span>}</p>
            <p className="mt-2 text-xs text-slate-500">{GRIEVANCE_ESCALATION[p.regulator as keyof typeof GRIEVANCE_ESCALATION]}</p>
          </div>
          <p className="text-sm text-slate-600">{p.products} live {p.products === 1 ? 'product' : 'products'} on HNW</p>
        </CardBody></Card>
      ))}
    </div>
  );
}

export default function BankDirectory() {
  return <WealthPage open title="Banks, insurers & advisers" description="Every partner is checked by HNW against its regulator licence before any product goes live."><Body /></WealthPage>;
}
