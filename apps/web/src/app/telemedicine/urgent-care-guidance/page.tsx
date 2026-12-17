import Link from 'next/link';
import { Ambulance, HeartPulse, Phone, ShieldAlert } from 'lucide-react';
import { PageHeader, buttonClass } from '@hnw/ui';

const NOW = [
  'Chest pain or pressure, especially with sweating, breathlessness or pain spreading to the arm or jaw',
  'Difficulty breathing, blue lips, or unable to speak in full sentences',
  'Face drooping, arm weakness or slurred speech (possible stroke)',
  'Fainting, unconsciousness, a seizure (fits), or sudden confusion',
  'Severe bleeding, a serious injury or burn, a snake or animal bite',
  'Vomiting or coughing blood, black stools with dizziness',
  'Poisoning or an overdose',
  'Thoughts of harming yourself or someone else',
  'In children: fast or noisy breathing, drowsiness, not feeding, a fit, or fever in a baby under 3 months',
  'In pregnancy: heavy bleeding, severe abdominal pain, a fit, or reduced baby movements',
];
const SOON = ['High fever for more than 3 days', 'Pain that keeps getting worse', 'Symptoms after a recent operation', 'Dehydration: very little urine, dizziness on standing'];

export default function UrgentCareGuidance() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="When to seek urgent care" description="Teleconsultation is for non-emergency problems. This page is general guidance, not a diagnosis." />
      <section className="rounded-3xl bg-red-600 p-6 text-white shadow-card">
        <div className="flex items-center gap-3"><ShieldAlert className="h-6 w-6" aria-hidden /><h2 className="text-xl font-bold">Call now — do not book a teleconsultation</h2></div>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">{NOW.map((s) => <li key={s} className="rounded-xl bg-white/10 px-3 py-2">{s}</li>)}</ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <a href="tel:112" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 font-semibold text-red-700"><Phone className="h-4 w-4" aria-hidden /> Call 112 (emergency)</a>
          <a href="tel:108" className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 font-semibold ring-1 ring-white/40"><Ambulance className="h-4 w-4" aria-hidden /> Call 108 (ambulance)</a>
          <a href="tel:14416" className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 font-semibold ring-1 ring-white/40"><HeartPulse className="h-4 w-4" aria-hidden /> Tele-MANAS 14416 (mental health)</a>
        </div>
      </section>
      <section className="rounded-3xl bg-amber-50 p-6 ring-1 ring-amber-200">
        <h2 className="text-lg font-semibold text-amber-900">See a doctor in person today</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">{SOON.map((s) => <li key={s}>{s}</li>)}</ul>
        <Link href="/hospitals" className={buttonClass({ variant: 'secondary', className: 'mt-4' })}>Find a hospital OPD</Link>
      </section>
      <section className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60">
        <h2 className="text-lg font-semibold text-navy">Good for a teleconsultation</h2>
        <p className="mt-2 text-sm text-slate-600">Mild fever, cough or cold; skin rashes (by video); reviewing reports; repeat advice for a known condition; diet, sleep and lifestyle questions; follow-ups your doctor asked for. If the doctor feels you need to be examined, they will tell you to visit in person.</p>
        <Link href="/telemedicine/available-doctors?status=ONLINE" className={buttonClass({ variant: 'accent', className: 'mt-4' })}>See doctors online</Link>
      </section>
    </div>
  );
}
