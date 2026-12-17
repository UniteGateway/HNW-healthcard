import Link from 'next/link';
import { Phone, Siren } from 'lucide-react';
import { EMERGENCY_NUMBERS } from '@hnw/validation';

export default function EmergencyDirectory() {
  const urgent = EMERGENCY_NUMBERS.filter((n) => n.urgent);
  const other = EMERGENCY_NUMBERS.filter((n) => !n.urgent);
  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-red-700 p-6 text-white shadow-card sm:p-8">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-red-100"><Siren className="h-4 w-4" /> Emergency</p>
        <h1 className="mt-2 text-3xl font-bold">Call now — don&apos;t book online</h1>
        <p className="mt-2 max-w-2xl text-red-50">For chest pain, breathing difficulty, severe bleeding, a stroke, an accident or unconsciousness, call straight away. HNW cannot guarantee emergency beds or theatres.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {urgent.map((n) => (
            <a key={n.number} href={`tel:${n.number}`} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/30 transition hover:bg-white/20">
              <p className="text-4xl font-bold tracking-tight">{n.number}</p><p className="font-semibold">{n.name}</p><p className="text-sm text-red-50">{n.detail}</p>
            </a>
          ))}
        </div>
      </div>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-navy">Helplines</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {other.map((n) => (
            <a key={n.number} href={`tel:${n.number}`} className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-navy-50 text-navy"><Phone className="h-5 w-5" /></span>
              <span><span className="block text-lg font-semibold text-navy">{n.number} · {n.name}</span><span className="text-sm text-slate-600">{n.detail}</span></span>
            </a>
          ))}
        </div>
      </section>
      <p className="text-sm text-slate-500">Numbers are for India and can vary by state. Save the nearest hospital&apos;s emergency number too. <Link href="/hospitals" className="font-semibold text-orange-600 underline">Find a hospital</Link></p>
    </div>
  );
}
