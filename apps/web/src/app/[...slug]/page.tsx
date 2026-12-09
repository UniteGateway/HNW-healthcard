import Link from 'next/link';
import { notFound } from 'next/navigation';
import { buildScreenInventory, MODULE_PHASE } from '@hnw/validation';

/** Every planned screen has a defined route. Unbuilt screens render an honest "planned" page rather than a fake UI. */
export default async function PlannedScreen({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const route = '/' + slug.join('/');
  const screen = buildScreenInventory().find((s) => s.route === route);
  if (!screen) notFound();
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-orange">{screen.id} · {screen.moduleName}</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-navy">{screen.name}</h1>
      <p className="mt-3 text-slate-600">
        This screen is on the HNW roadmap (phase {MODULE_PHASE[screen.module] ?? '—'}) for <strong>{screen.role}</strong> and is not yet available.
        No data or service is offered here until it is built, verified and backed by an approved partner agreement where applicable.
      </p>
      <div className="mt-8 flex justify-center gap-3 text-sm">
        <Link href="/roadmap" className="rounded-full bg-navy px-4 py-2 font-medium text-white">View roadmap</Link>
        <Link href="/marketplace" className="rounded-full bg-white px-4 py-2 font-medium text-navy ring-1 ring-navy-100">Go to marketplace</Link>
      </div>
    </div>
  );
}
