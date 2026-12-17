'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { buildScreenInventory, MASTER_MODULES, MODULE_PHASE } from '@hnw/validation';
import { CheckCircle2, CircleDashed, Clock3, LayoutGrid } from 'lucide-react';
import { Badge, Input, Select, Stat, Table, Td } from '@hnw/ui';
import { IMG, PageHero } from '@/components/visuals';

export default function RoadmapPage() {
  const inventory = useMemo(() => buildScreenInventory(), []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [mod, setMod] = useState('');
  const rows = inventory.filter((s) => (!status || s.status === status) && (!mod || s.module === mod) && (!q || `${s.name} ${s.route} ${s.moduleName}`.toLowerCase().includes(q.toLowerCase())));
  const count = (st: string) => inventory.filter((s) => s.status === st).length;
  return (
    <div>
      <PageHero image={IMG.familyGenerations} size="sm" eyebrow="Product roadmap" title="Screen inventory" description="Every planned HNW screen with its route and status. A screen is only marked implemented when it is backed by working APIs and tests." />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total screens" value={inventory.length} icon={<LayoutGrid />} />
        <Stat label="Implemented" value={count('IMPLEMENTED')} icon={<CheckCircle2 />} accent="green" />
        <Stat label="Partial" value={count('PARTIAL')} icon={<CircleDashed />} accent="gold" />
        <Stat label="Planned" value={count('PLANNED')} icon={<Clock3 />} accent="orange" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Search screens" placeholder="Search screens or routes" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select aria-label="Module" value={mod} onChange={(e) => setMod(e.target.value)} className="max-w-xs">
          <option value="">All modules</option>
          {MASTER_MODULES.map((m) => { const id = `M${String(m.no).padStart(2, '0')}`; return <option key={id} value={id}>{id} · {m.name}</option>; })}
          <option value="M29">M29 · Healthcare Infrastructure Marketplace</option>
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[180px]">
          <option value="">All statuses</option><option>IMPLEMENTED</option><option>PARTIAL</option><option>PLANNED</option>
        </Select>
      </div>
      <Table head={['ID', 'Module', 'Screen', 'Role', 'Route', 'Phase', 'Status']}>
        {rows.map((s) => (
          <tr key={s.id}>
            <Td className="font-mono text-xs">{s.id}</Td>
            <Td>{s.moduleName}</Td>
            <Td className="font-medium text-navy">{s.name}</Td>
            <Td className="text-xs">{s.role}</Td>
            <Td className="font-mono text-xs">{s.route.includes('[') ? s.route : <Link className="underline" href={s.route}>{s.route}</Link>}</Td>
            <Td>{s.module === 'M29' ? 1 : MODULE_PHASE[s.module]}</Td>
            <Td><Badge tone={s.status === 'IMPLEMENTED' ? 'success' : s.status === 'PARTIAL' ? 'warning' : 'neutral'}>{s.status.toLowerCase()}</Badge></Td>
          </tr>
        ))}
      </Table>
      </div>
    </div>
  );
}
