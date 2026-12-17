'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, GraduationCap } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Tabs } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import type { Voucher, VoucherOrder } from '@/lib/corporate';
import { VoucherBadge } from '@/components/corporate-ui';
import { ConcernCard, ConcernUpdate } from '@/components/safeguarding-ui';
import { useMe } from '@/lib/session';
import type { Concern } from '@/lib/bsquare';

interface SchoolRow { id: string; name: string; city: string; verificationStatus: string; isDemo: boolean; board: string | null; safeguardingLead: string | null; students: number; linked: number; camps: number; openConcerns: number; credentials: { ok: boolean; missing: string[]; expired: string[] } }

function Schools() {
  const q = useQuery({ queryKey: ['admin', 'schools'], queryFn: () => api<{ schools: SchoolRow[] }>('/admin/schools') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <Card><CardHeader title="Schools" description="Schools see attendance and totals only. Children’s results are never available here." /><CardBody>
      {!q.data!.schools.length ? <EmptyState icon={<GraduationCap className="h-8 w-8" />} title="No schools yet" /> : (
        <Table head={['School', 'Verification', 'Students (linked)', 'Camps', 'Safeguarding']}>
          {q.data!.schools.map((s) => (
            <tr key={s.id}>
              <Td><p className="font-medium text-navy">{s.name}</p><p className="text-xs text-slate-500">{s.city}{s.board && ` · ${s.board}`}</p>{s.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
              <Td><Badge tone={s.verificationStatus === 'VERIFIED' ? 'success' : s.verificationStatus === 'PENDING' ? 'warning' : 'neutral'}>{s.verificationStatus.toLowerCase()}</Badge>{!s.credentials.ok && <p className="text-xs text-amber-700">Recognition {s.credentials.missing.length ? 'missing' : 'expired'}</p>}{s.verificationStatus === 'PENDING' && <p><Link href="/admin/marketplace/verifications" className="text-xs font-semibold text-orange-600 hover:underline">Review</Link></p>}</Td>
              <Td>{s.students} ({s.linked})</Td>
              <Td>{s.camps}</Td>
              <Td>{s.openConcerns ? <Badge tone="danger">{s.openConcerns} open</Badge> : <span className="text-slate-400">—</span>}<p className="text-xs text-slate-500">Lead: {s.safeguardingLead ?? 'not set'}</p></Td>
            </tr>
          ))}
        </Table>
      )}
    </CardBody></Card>
  );
}

function Safeguarding() {
  const q = useQuery({ queryKey: ['admin', 'safeguarding'], queryFn: () => api<{ concerns: Concern[] }>('/admin/safeguarding') });
  const [editing, setEditing] = useState<Concern | null>(null);
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      <Notice tone="warning">Details are encrypted and visible only to platform administrators and each school’s leads. Every opening is logged. Concerns of sexual abuse can’t be closed until referred to the police or SJPU (POCSO).</Notice>
      {q.data!.concerns.length ? q.data!.concerns.map((c) => <ConcernCard key={c.id} c={c} onUpdate={() => setEditing(c)} />) : <EmptyState title="No concerns reported" />}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Update ${editing.code}` : ''}>
        {editing && <ConcernUpdate concern={editing} path={`/admin/safeguarding/${editing.id}`} invalidate={['admin', 'safeguarding']} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

type Seats = { available: number; assigned: number; redeemed: number; expired: number; revoked: number };
interface Company { id: string; displayName: string; legalName: string; city: string; state: string; gstin: string | null; verificationStatus: string; isDemo: boolean; createdAt: string; employees: number; seats: Seats; spendPaise: number }
interface List { companies: Company[]; memberGifts: { orders: number; vouchers: number; totalPaise: number; byStatus: Record<string, number> } }
type AdminOrder = VoucherOrder & { buyerOrg: { id: string; displayName: string } | null; buyerUser: { name: string } };

function Vouchers({ company, onClose }: { company: Company | null; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'corp', company?.id], queryFn: () => api<Voucher[]>(`/admin/corporates/${company!.id}/vouchers`), enabled: !!company });
  const [revoking, setRevoking] = useState<Voucher | null>(null);
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/admin/corporates/vouchers/${revoking!.id}/revoke`, { body: { reason } }), onSuccess: () => { setRevoking(null); setReason(''); qc.invalidateQueries({ queryKey: ['admin', 'corp'] }); } });
  if (!company) return null;
  return (
    <Modal open onClose={onClose} title={`${company.displayName}: membership vouchers`}>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : (
        <div className="max-h-[60vh] space-y-3 overflow-y-auto text-sm">
          <p className="text-xs text-slate-500">HNW staff see voucher status only. Employees’ health information isn’t available here.</p>
          <Table head={['Voucher', 'Status', 'Expires', '']}>
            {q.data!.map((v) => (
              <tr key={v.id}>
                <Td><span className="font-mono text-xs">{v.reference}</span><p className="text-xs text-slate-500">{v.plan.name} · {v.purpose === 'GIFT' ? 'gift' : 'employee'}</p></Td>
                <Td><VoucherBadge status={v.status} />{v.revokeReason && <p className="text-xs text-slate-500">{v.revokeReason}</p>}</Td>
                <Td>{fmtDate(v.expiresAt)}</Td>
                <Td className="text-right">{(v.status === 'AVAILABLE' || v.status === 'ASSIGNED') && <Button size="sm" variant="ghost" onClick={() => setRevoking(v)}>Withdraw</Button>}</Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
      <Modal open={!!revoking} onClose={() => setRevoking(null)} title={`Withdraw ${revoking?.reference ?? ''}`} footer={<><Button variant="ghost" onClick={() => setRevoking(null)}>Cancel</Button><Button variant="danger" disabled={reason.trim().length < 5} loading={m.isPending} onClick={() => m.mutate()}>Withdraw voucher</Button></>}>
        <div className="space-y-3 text-sm">
          <Notice tone="warning">Use this when a code has leaked or been misused. The code stops working for good. Any refund to the company is handled separately through support.</Notice>
          <Field label="Reason" htmlFor="rr" required><Input id="rr" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {m.error && <p className="text-danger">{m.error instanceof ApiError ? m.error.message : 'Failed'}</p>}
        </div>
      </Modal>
    </Modal>
  );
}

export default function CorporatesSchools() {
  const qc = useQueryClient();
  const me = useMe();
  const isAdmin = ['PLATFORM_ADMIN', 'SUPER_ADMIN'].includes(me.data?.platformRole ?? '');
  const [tab, setTab] = useState<'companies' | 'orders' | 'schools' | 'safeguarding'>('companies');
  useEffect(() => { const t = new URLSearchParams(window.location.search).get('tab'); if (t === 'schools' || t === 'safeguarding' || t === 'orders') setTab(t); }, []);
  const q = useQuery({ queryKey: ['admin', 'corp', 'list'], queryFn: () => api<List>('/admin/corporates') });
  const orders = useQuery({ queryKey: ['admin', 'corp', 'orders'], queryFn: () => api<AdminOrder[]>('/admin/corporates/orders'), enabled: tab === 'orders' });
  const expire = useMutation({ mutationFn: () => api<{ expired: number }>('/admin/corporates/expire-due', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'corp'] }) });
  const [open, setOpen] = useState<Company | null>(null);
  const totals = (q.data?.companies ?? []).reduce((a, c) => ({ seats: a.seats + c.seats.available + c.seats.assigned + c.seats.redeemed + c.seats.expired + c.seats.revoked, redeemed: a.redeemed + c.seats.redeemed, spend: a.spend + c.spendPaise }), { seats: 0, redeemed: 0, spend: 0 });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Partners" title="Corporates & schools" description="Companies buying memberships for their people, member gift purchases, and BSquare schools." actions={<Button variant="secondary" loading={expire.isPending} onClick={() => expire.mutate()}>Expire overdue vouchers</Button>} />
      {expire.data && <Notice tone="success">{expire.data.expired} voucher{expire.data.expired === 1 ? '' : 's'} expired.</Notice>}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Companies" value={q.data!.companies.length} icon={<Building2 className="h-5 w-5" />} hint={`${q.data!.companies.filter((c) => c.verificationStatus === 'PENDING').length} awaiting verification`} />
            <Stat label="Corporate cards sold" value={totals.seats} accent="orange" hint={`${totals.redeemed} activated`} />
            <Stat label="Corporate sales" value={formatINR(totals.spend)} accent="green" hint="incl. GST" />
            <Stat label="Member gifts" value={q.data!.memberGifts.vouchers} accent="gold" hint={`${formatINR(q.data!.memberGifts.totalPaise)} · ${q.data!.memberGifts.byStatus.REDEEMED ?? 0} redeemed`} />
          </div>
          <Tabs value={tab} onChange={setTab} items={[{ value: 'companies', label: 'Companies', count: q.data!.companies.length }, { value: 'orders', label: 'Voucher orders' }, { value: 'schools', label: 'Schools' }, ...(isAdmin ? [{ value: 'safeguarding' as const, label: 'Safeguarding' }] : [])]} />
          {tab === 'companies' && (
            <Card><CardBody>
              {!q.data!.companies.length ? <EmptyState icon={<Building2 className="h-8 w-8" />} title="No companies yet" /> : (
                <Table head={['Company', 'Verification', 'Employees', 'Cards (activated / sent / unused)', 'Spend', '']}>
                  {q.data!.companies.map((c) => (
                    <tr key={c.id}>
                      <Td><p className="font-medium text-navy">{c.displayName}</p><p className="text-xs text-slate-500">{c.city} · GSTIN {c.gstin ?? '—'}</p>{c.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
                      <Td><Badge tone={c.verificationStatus === 'VERIFIED' ? 'success' : c.verificationStatus === 'PENDING' ? 'warning' : 'neutral'}>{c.verificationStatus.toLowerCase()}</Badge>{c.verificationStatus === 'PENDING' && <p><Link href="/admin/marketplace/verifications" className="text-xs font-semibold text-orange-600 hover:underline">Review</Link></p>}</Td>
                      <Td>{c.employees}</Td>
                      <Td>{c.seats.redeemed} / {c.seats.assigned} / {c.seats.available}{c.seats.expired + c.seats.revoked > 0 && <p className="text-xs text-slate-500">{c.seats.expired} expired · {c.seats.revoked} withdrawn</p>}</Td>
                      <Td>{formatINR(c.spendPaise)}</Td>
                      <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => setOpen(c)}>Vouchers</Button></Td>
                    </tr>
                  ))}
                </Table>
              )}
            </CardBody></Card>
          )}
          {tab === 'orders' && (
            <Card><CardBody>
              {orders.isLoading ? <LoadingBlock rows={4} /> : orders.error ? <ErrorState error={orders.error} /> : !orders.data!.length ? <EmptyState title="No voucher orders" /> : (
                <Table head={['Order', 'Buyer', 'Cards', 'Total', 'Status']}>
                  {orders.data!.map((o) => (
                    <tr key={o.id}>
                      <Td><p className="font-medium">{o.code}</p><p className="text-xs text-slate-500">{fmtDate(o.paidAt ?? o.createdAt)}{o.invoiceNumber ? ` · ${o.invoiceNumber}` : ''}</p></Td>
                      <Td>{o.buyerOrg ? o.buyerOrg.displayName : <>{o.buyerUser.name} <Badge tone="gold">gift</Badge></>}</Td>
                      <Td>{o.quantity} × {o.plan.name}</Td>
                      <Td>{formatINR(o.totalPaise)}{o.discountBps > 0 && <p className="text-xs text-slate-500">{o.discountBps / 100}% volume discount</p>}</Td>
                      <Td><Badge tone={o.status === 'SUCCEEDED' ? 'success' : o.status === 'FAILED' ? 'danger' : 'warning'}>{o.status.toLowerCase()}</Badge></Td>
                    </tr>
                  ))}
                </Table>
              )}
            </CardBody></Card>
          )}
          {tab === 'schools' && <Schools />}
          {tab === 'safeguarding' && isAdmin && <Safeguarding />}
        </>
      )}
      <Vouchers company={open} onClose={() => setOpen(null)} />
    </div>
  );
}
