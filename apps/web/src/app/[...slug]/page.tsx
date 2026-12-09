import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock3, Layers, ShieldCheck, UserRound } from 'lucide-react';
import { buildScreenInventory, MODULE_PHASE } from '@hnw/validation';
import { buttonClass, cn } from '@hnw/ui';
import { PageHero, moduleImage } from '@/components/visuals';

const PHASE_NAME: Record<number, string> = { 1: 'Foundation & MVP', 2: 'Commerce & Rewards', 3: 'Wealth & Community', 4: 'Advanced Features' };

/** Every planned screen has a defined route. Unbuilt screens render an honest "planned" page rather than a fake UI. */
export default async function PlannedScreen({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const route = '/' + slug.join('/');
  const inventory = buildScreenInventory();
  const screen = inventory.find((s) => s.route === route);
  if (!screen) notFound();
  const siblings = inventory.filter((s) => s.module === screen.module);
  const phase = MODULE_PHASE[screen.module];
  const live = siblings.filter((s) => s.status !== 'PLANNED').length;
  return (
    <div>
      <PageHero
        image={moduleImage(screen.module)}
        eyebrow={`${screen.id} · ${screen.moduleName}`}
        title={screen.name}
        description={`This screen is on the HNW roadmap for ${screen.role}. No data or service is offered here until it is built, verified and backed by an approved partner agreement where applicable.`}
      >
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20"><Clock3 className="h-3.5 w-3.5 text-orange-300" aria-hidden /> Coming soon</span>
          {phase && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20"><Layers className="h-3.5 w-3.5 text-orange-300" aria-hidden /> Phase {phase} · {PHASE_NAME[phase]}</span>}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20"><UserRound className="h-3.5 w-3.5 text-orange-300" aria-hidden /> {screen.role}</span>
        </div>
      </PageHero>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_340px]">
        <section aria-labelledby="mod">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="mod" className="text-xl font-bold tracking-tight text-navy">Screens in {screen.moduleName}</h2>
            <p className="text-sm text-slate-500">{live} of {siblings.length} available</p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-50"><div className="h-full rounded-full bg-gradient-to-r from-orange to-gold" style={{ width: `${Math.max(3, (live / siblings.length) * 100)}%` }} /></div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {siblings.map((s) => {
              const here = s.id === screen.id;
              const body = (
                <>
                  <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold', s.status === 'PLANNED' ? 'bg-navy-50 text-navy' : 'bg-emerald-50 text-emerald-700')}>
                    {s.status === 'PLANNED' ? s.id.slice(-3) : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-navy">{s.name}</span>
                    <span className="block text-xs text-slate-500">{s.status === 'PLANNED' ? 'Planned' : s.status === 'PARTIAL' ? 'Partly available' : 'Available'}</span>
                  </span>
                </>
              );
              const cls = cn('flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 transition', here ? 'ring-2 ring-orange' : 'ring-navy-100/60 hover:-translate-y-0.5 hover:shadow-card');
              return <li key={s.id}>{s.route.includes('[') ? <div className={cls}>{body}</div> : <Link href={s.route} aria-current={here ? 'page' : undefined} className={cls}>{body}</Link>}</li>;
            })}
          </ul>
        </section>
        <aside className="space-y-4">
          <div className="rounded-3xl bg-navy p-6 text-white shadow-card">
            <ShieldCheck className="h-8 w-8 text-orange" aria-hidden />
            <h2 className="mt-3 text-lg font-bold">Available today</h2>
            <p className="mt-1 text-sm text-white/75">The Healthcare Infrastructure Marketplace is live with verified sample providers: operation theatres, clinical staffing, hospital beds and diagnostic capacity.</p>
            <Link href="/marketplace" className={buttonClass({ variant: 'accent', className: 'mt-5 w-full' })}>Go to marketplace <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="rounded-3xl bg-white p-6 ring-1 ring-navy-100/60">
            <h2 className="font-semibold text-navy">Full product roadmap</h2>
            <p className="mt-1 text-sm text-slate-600">Track every screen across all modules, with its route and status.</p>
            <Link href="/roadmap" className={buttonClass({ variant: 'secondary', className: 'mt-4 w-full' })}>View roadmap</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
