'use client';
import { ShieldCheck } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { CHILD_CONSENT_INFO } from '@hnw/validation';
import { useSchool } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

interface Summary { classes: Array<{ classSection: string; total: number; linked: number; screening: number; declined: number }>; consentVersion: string }

function Bar({ value, total }: { value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return <div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-navy-50" role="img" aria-label={`${pct}%`}><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div><span className="text-xs text-slate-500">{pct}%</span></div>;
}

export default function SchoolConsentPage() {
  const { org } = useSchoolOrg();
  const q = useSchool<Summary>(org.id, 'consents');
  const totals = q.data?.classes.reduce((a, c) => ({ total: a.total + c.total, linked: a.linked + c.linked, screening: a.screening + c.screening }), { total: 0, linked: 0, screening: 0 });
  return (
    <div className="space-y-6">
      <SchoolHeader title="Parental consent" description="Consent is given by parents in their own HNW account. The school can see whether it’s in place, not change it." />
      <div className="grid gap-4 md:grid-cols-2">
        {(['SCHOOL_SCREENING', 'SCHOOL_COMMUNICATIONS'] as const).map((p) => <Card key={p}><CardBody className="space-y-1"><p className="flex items-center gap-2 font-semibold text-navy"><ShieldCheck className="h-4 w-4 text-emerald-600" />{CHILD_CONSENT_INFO[p].label}</p><p className="text-sm text-slate-600">{CHILD_CONSENT_INFO[p].text}</p></CardBody></Card>)}
      </div>
      <Card>
        <CardHeader title="By class" description={q.data ? `Consent wording version ${q.data.consentVersion}` : undefined} />
        {q.isLoading ? <CardBody><LoadingBlock rows={5} /></CardBody> : q.error ? <CardBody><ErrorState error={q.error} onRetry={() => q.refetch()} /></CardBody> : (
          <Table head={['Class', 'Students', 'Linked by parent', 'Screening consent', 'Declined']}>
            {q.data!.classes.map((c) => <tr key={c.classSection}><Td className="font-medium">{c.classSection}</Td><Td>{c.total}</Td><Td>{c.linked}<Bar value={c.linked} total={c.total} /></Td><Td>{c.screening}<Bar value={c.screening} total={c.total} /></Td><Td>{c.declined}</Td></tr>)}
            {totals && <tr className="bg-soft font-semibold"><Td>All</Td><Td>{totals.total}</Td><Td>{totals.linked}</Td><Td>{totals.screening}</Td><Td>—</Td></tr>}
          </Table>
        )}
      </Card>
      <Notice tone="info">Only students whose parent consented can be marked present at a screening camp. Parents can withdraw at any time; it takes effect immediately.</Notice>
    </div>
  );
}
