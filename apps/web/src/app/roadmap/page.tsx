'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { buildScreenInventory, MASTER_MODULES, MODULE_PHASE } from '@hnw/validation';
import { Badge, Card, Input, PageHeader, Select, Table, Td } from '@hnw/ui';

export default function RoadmapPage() {
  const inventory = useMemo(() => buildScreenInventory(), []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [mod, setMod] = useState('');
  const rows = inventory.filter((s) => (!status || s.status === status) && (!mod || s.module === mod) && (!q || `${s.name} ${s.route} ${s.moduleName}`.toLowerCase().includes(q.toLowerCase())));
  const count = (st: string) => inventory.filter((s) => s.status === st).length;
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader
        eyebrow="Product roadmap"
        title="Screen inventory"
        description="Every planned HNW screen with its route and status. A screen is only marked implemented when it is backed by working APIs and tests."
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Card className="p-4"><p className="text-xs text-slate-500">Total screens</p><p className="text-2xl font-semibold text-navy">{inventory.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Implemented</p><p className="text-2xl font-semibold text-success">{count('IMPLEMENTED')}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Partial</p><p className="text-2xl font-semibold text-warning">{count('PARTIAL')}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Planned</p><p className="text-2xl font-semibold text-slate-500">{count('PLANNED')}</p></Card>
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
  );
}
