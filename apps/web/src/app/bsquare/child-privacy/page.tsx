'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, LoadingBlock, Modal, Notice, Table, Td } from '@hnw/ui';
import { CHILD_CONSENT_INFO, type ChildConsentPurpose } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useChildPart, type ChildView } from '@/lib/bsquare';
import { BsqPage } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';

interface Privacy { consentHistory: Array<{ id: string; purpose: ChildConsentPurpose; grantedAt: string; withdrawnAt: string | null; version: string }>; access: Array<{ id: string; action: string; at: string; who: string; org: string | null }>; holdings: { growth: number; screenings: number; wellnessDays: number; checklists: number }; promises: string[] }
const ACTION: Record<string, string> = { 'bsquare.expert_viewed': 'Opened records with your share code', 'bsquare.screening_recorded': 'Recorded a screening at a school camp', 'bsquare.camp_roster_viewed': 'Viewed the camp roster (name and class)', 'bsquare.card_checked': 'Checked the BSquare card at a camp' };

function PrivacyView({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useChildPart<Privacy>(child.id, 'privacy');
  const [confirm, setConfirm] = useState(false);
  const close = useMutation({ mutationFn: () => api(`/bsq/children/${child.id}`, { method: 'DELETE' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['bsq'] }); router.push('/bsquare'); } });
  if (q.isLoading || !q.data) return <LoadingBlock rows={6} />;
  const p = q.data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        {p.promises.map((t) => <p key={t} className="flex gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900"><ShieldCheck className="h-5 w-5 shrink-0" aria-hidden />{t}</p>)}
      </div>
      <Card>
        <CardHeader title="What HNW holds" description="Encrypted where it contains health details. Kept until you close the profile." />
        <CardBody className="grid gap-3 sm:grid-cols-4">
          {[['Growth entries', p.holdings.growth], ['Screening results', p.holdings.screenings], ['Wellness days', p.holdings.wellnessDays], ['Checklists', p.holdings.checklists]].map(([l, v]) => <div key={l as string} className="rounded-2xl bg-soft p-3"><p className="text-2xl font-semibold text-navy">{v}</p><p className="text-xs text-slate-500">{l}</p></div>)}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Who else looked" description="Every time someone other than you opens or records something for your child." />
        {p.access.length ? <Table head={['When', 'Who', 'What']}>{p.access.map((a) => <tr key={a.id}><Td>{fmtDateTime(a.at)}</Td><Td>{a.who}{a.org && <span className="block text-xs text-slate-500">{a.org}</span>}</Td><Td>{ACTION[a.action] ?? a.action.replace('bsquare.', '').replace(/_/g, ' ')}</Td></tr>)}</Table> : <CardBody><p className="flex items-center gap-2 text-sm text-slate-500"><Eye className="h-4 w-4" aria-hidden /> No one else has accessed {child.firstName}’s records.</p></CardBody>}
      </Card>
      <Card>
        <CardHeader title="Consent history" action={<LinkButton size="sm" variant="secondary" href={`/bsquare/parental-consent?child=${child.id}`}>Manage consent</LinkButton>} />
        <Table head={['Purpose', 'Given', 'Withdrawn', 'Version']}>{p.consentHistory.map((c) => <tr key={c.id}><Td>{CHILD_CONSENT_INFO[c.purpose].label}</Td><Td>{fmtDateTime(c.grantedAt)}</Td><Td>{c.withdrawnAt ? fmtDateTime(c.withdrawnAt) : <Badge tone="success">Active</Badge>}</Td><Td>{c.version}</Td></tr>)}</Table>
      </Card>
      <Card>
        <CardHeader title="Your rights" />
        <CardBody className="flex flex-wrap gap-3">
          <LinkButton href={`/bsquare/reports?child=${child.id}`} variant="secondary"><Lock className="h-4 w-4" /> View & download everything</LinkButton>
          <Button variant="danger" onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /> Close {child.firstName}’s profile</Button>
        </CardBody>
      </Card>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Close ${child.firstName}’s BSquare profile?`} footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Keep it</Button><Button variant="danger" loading={close.isPending} onClick={() => close.mutate()}>Close profile</Button></>}>
        <div className="space-y-2 text-sm text-slate-600">
          <p>All consents are withdrawn, schools are unlinked, and the growth, wellness and checklist entries you added are deleted. The card stops working.</p>
          <p>Screening results recorded by doctors are kept as clinical records, as the law requires, but no one can open them through BSquare.</p>
          {close.error && <Notice tone="danger">{(close.error as ApiError).message}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

export default function ChildPrivacyPage() {
  return <BsqPage title="Child privacy" description="What’s held about your child, who has seen it, and your controls.">{(c) => c && <PrivacyView child={c} />}</BsqPage>;
}
