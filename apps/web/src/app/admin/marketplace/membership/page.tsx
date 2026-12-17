'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, FileSignature, IndianRupee, Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Input, LoadingBlock, Notice, Stat, Table } from '@hnw/ui';
import { api } from '@/lib/api';
import { isAdmin, useMe } from '@/lib/session';
import { fmtDate, formatINR, humanize } from '@/lib/format';

interface Agr { id: string; reference: string; title: string; partnerName: string; category: string; cities: string[]; startsAt: string; endsAt: string; status: string; settlementTerms: string; isDemo: boolean; org: { displayName: string; verificationStatus: string } | null; _count: { benefits: number } }
interface Benefit { id: string; title: string; limitCount: number | null; period: string; cities: string[]; selfProvided: boolean; agreement: { reference: string; status: string } | null }
interface Plan { id: string; tier: string; name: string; pricePaise: number; status: string; priceApproved: boolean; familySeats: number; benefits: Benefit[]; _count: { memberships: number } }
interface Stats { byStatus: Array<{ status: string; _count: number }>; revenuePaise: number; gstPaise: number }

const AGR_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { ACTIVE: 'success', DRAFT: 'warning', SUSPENDED: 'danger', EXPIRED: 'neutral' };

function PlanRow({ p, canEdit, superAdmin }: { p: Plan; canEdit: boolean; superAdmin: boolean }) {
  const qc = useQueryClient();
  const [price, setPrice] = useState(String(p.pricePaise / 100));
  const save = useMutation({
    mutationFn: (body: object) => api(`/admin/membership/plans/${p.id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-plans'] }),
  });
  const live = p.benefits.filter((b) => b.selfProvided || b.agreement?.status === 'ACTIVE').length;
  return (
    <tr className="align-top">
      <td className="px-4 py-3"><p className="font-semibold text-navy">{p.name}</p><p className="text-xs text-slate-500">{p.familySeats ? `${p.familySeats} family seats` : 'Individual'}</p></td>
      <td className="px-4 py-3">
        {canEdit ? (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ pricePaise: Math.round(Number(price) * 100) }); }}>
            <span className="text-slate-500">₹</span><Input aria-label={`${p.name} price`} className="h-9 w-28" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
            <Button size="sm" variant="secondary" type="submit" disabled={Number(price) * 100 === p.pricePaise || !(Number(price) >= 0)}>Save</Button>
          </form>
        ) : formatINR(p.pricePaise)}
        <div className="mt-1.5">{p.priceApproved ? <Badge tone="success">Price approved</Badge> : <Badge tone="warning">Indicative price</Badge>}</div>
      </td>
      <td className="px-4 py-3"><Badge tone={p.status === 'ACTIVE' ? 'success' : p.status === 'PROPOSED' ? 'gold' : 'neutral'}>{humanize(p.status)}</Badge></td>
      <td className="px-4 py-3 text-sm"><span className="font-semibold text-navy">{live}</span> of {p.benefits.length} live<p className="text-xs text-slate-500">{p.benefits.length - live} awaiting an active agreement</p></td>
      <td className="px-4 py-3 font-semibold text-navy">{p._count.memberships}</td>
      <td className="px-4 py-3">
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" loading={save.isPending} onClick={() => save.mutate({ priceApproved: !p.priceApproved })}>{p.priceApproved ? 'Mark indicative' : 'Approve price'}</Button>
            {p.status === 'PROPOSED' && superAdmin && <Button size="sm" variant="accent" onClick={() => confirm(`Launch ${p.name} to members?`) && save.mutate({ status: 'ACTIVE' })}>Launch tier</Button>}
            {p.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => confirm(`Stop selling ${p.name}? Existing cards stay valid.`) && save.mutate({ status: 'RETIRED' })}>Retire</Button>}
            {p.status === 'RETIRED' && <Button size="sm" variant="ghost" onClick={() => save.mutate({ status: 'ACTIVE' })}>Reinstate</Button>}
          </div>
        )}
        {save.error && <p className="mt-1 text-xs text-red-700">{(save.error as Error).message}</p>}
      </td>
    </tr>
  );
}

function AgreementRow({ a, canEdit }: { a: Agr; canEdit: boolean }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (status: string) => api(`/admin/membership/agreements/${a.id}/status`, { method: 'POST', body: { status } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-agreements'] }); qc.invalidateQueries({ queryKey: ['admin-plans'] }); },
  });
  return (
    <tr className="align-top">
      <td className="px-4 py-3"><p className="font-semibold text-navy">{a.title}</p><p className="text-xs text-slate-500">{a.reference} · {humanize(a.category)}{a.isDemo && ' · sample'}</p></td>
      <td className="px-4 py-3 text-sm">{a.org?.displayName ?? a.partnerName}{a.org && a.org.verificationStatus !== 'VERIFIED' && <p className="text-xs text-amber-700">Partner not verified</p>}</td>
      <td className="px-4 py-3 text-sm">{a.cities.length ? a.cities.join(', ') : 'All cities'}<p className="text-xs text-slate-500">{fmtDate(a.startsAt)} – {fmtDate(a.endsAt)}</p></td>
      <td className="px-4 py-3"><Badge tone={AGR_TONE[a.status] ?? 'neutral'}>{humanize(a.status)}</Badge><p className="mt-1 text-xs text-slate-500">{a._count.benefits} benefits</p></td>
      <td className="px-4 py-3">
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {a.status !== 'ACTIVE' && a.status !== 'EXPIRED' && a.org && <Button size="sm" variant="secondary" loading={set.isPending} onClick={() => set.mutate('ACTIVE')}>Activate</Button>}
            {a.status === 'ACTIVE' && <Button size="sm" variant="ghost" loading={set.isPending} onClick={() => confirm('Suspend this agreement? Its benefits stop showing to members immediately.') && set.mutate('SUSPENDED')}>Suspend</Button>}
          </div>
        )}
        {canEdit && !a.org && a.status !== 'ACTIVE' && <p className="max-w-56 text-xs text-slate-500">No signed partner linked — cannot be activated.</p>}
        {set.error && <p className="mt-1 max-w-56 text-xs text-red-700">{(set.error as Error).message}</p>}
      </td>
    </tr>
  );
}

export default function AdminMembershipPage() {
  const me = useMe().data;
  const canEdit = isAdmin(me);
  const plans = useQuery({ queryKey: ['admin-plans'], queryFn: () => api<Plan[]>('/admin/membership/plans') });
  const agrs = useQuery({ queryKey: ['admin-agreements'], queryFn: () => api<Agr[]>('/admin/membership/agreements') });
  const stats = useQuery({ queryKey: ['admin-membership-stats'], queryFn: () => api<Stats>('/admin/membership/stats') });
  const count = (s: string) => stats.data?.byStatus.find((x) => x.status === s)?._count ?? 0;
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
        <h1 className="text-3xl font-bold tracking-tight text-navy">Plans & partner agreements</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">A benefit is shown to members only when HNW provides it directly or an active, in-force partner agreement covers the member’s city. Draft agreements (for example the proposed insurance incentive) stay hidden.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<CreditCard />} accent="green" label="Active cards" value={count('ACTIVE')} />
        <Stat icon={<Users />} accent="gold" label="Awaiting activation" value={count('PAID')} hint={`${count('PENDING_PAYMENT')} awaiting payment`} />
        <Stat icon={<IndianRupee />} accent="orange" label="Membership receipts" value={formatINR(stats.data?.revenuePaise ?? 0)} hint={`incl. GST ${formatINR(stats.data?.gstPaise ?? 0)}`} />
        <Stat icon={<FileSignature />} label="Active agreements" value={agrs.data?.filter((a) => a.status === 'ACTIVE').length ?? 0} hint={`${agrs.data?.length ?? 0} in total`} />
      </div>
      <Card>
        <CardHeader title="Membership plans" description="Prices are indicative until approved. Only a super administrator can launch a proposed tier such as Elite." />
        <CardBody>
          {plans.isLoading ? <LoadingBlock rows={5} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : (
            <Table head={['Plan', 'Price (excl. GST)', 'Status', 'Benefits', 'Active cards', '']}>
              {plans.data!.map((p) => <PlanRow key={p.id} p={p} canEdit={canEdit} superAdmin={me?.platformRole === 'SUPER_ADMIN'} />)}
            </Table>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Partner agreements" description="Activating requires the partner organisation to be verified. Every change is audit-logged." />
        <CardBody>
          {agrs.isLoading ? <LoadingBlock rows={5} /> : agrs.error ? <ErrorState error={agrs.error} onRetry={() => agrs.refetch()} /> : agrs.data!.length === 0 ? <Notice>No agreements yet.</Notice> : (
            <Table head={['Agreement', 'Partner', 'Coverage', 'Status', '']}>
              {agrs.data!.map((a) => <AgreementRow key={a.id} a={a} canEdit={canEdit} />)}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
