import Image from 'next/image';
import type { ReactNode } from 'react';
import { cn } from '@hnw/ui';

/** Royalty-free photography (Pexels License) — see /public/images/CREDITS.md. */
export const IMG = {
  heroFamily: '/images/hero-family.webp',
  familyGenerations: '/images/family-generations.webp',
  familyHome: '/images/family-home.webp',
  hospital: '/images/hospital.webp',
  telemedicine: '/images/telemedicine.webp',
  labs: '/images/labs.webp',
  pharmacy: '/images/pharmacy.webp',
  hnwmart: '/images/hnwmart.webp',
  wealth: '/images/wealth.webp',
  ot: '/images/operation-theatre.webp',
  doctor: '/images/doctor.webp',
  doctorClinic: '/images/doctor-clinic.webp',
  bed: '/images/hospital-bed.webp',
  imaging: '/images/imaging.webp',
  ct: '/images/ct-scanner.webp',
  nursing: '/images/home-nursing.webp',
  wellness: '/images/wellness.webp',
  children: '/images/children.webp',
  community: '/images/community.webp',
  bloodDonation: '/images/blood-donation.webp',
  donorCheck: '/images/donor-check.webp',
} as const;

export const VERTICAL_IMAGE: Record<string, string> = {
  OPERATION_THEATRE: IMG.ot,
  MEDICAL_STAFFING: IMG.doctor,
  HOSPITAL_BED: IMG.bed,
  DIAGNOSTIC_CAPACITY: IMG.ct,
};

export const KIND_IMAGE: Record<string, string> = {
  OT_SUITE: IMG.ot,
  STAFF_PROFESSIONAL: IMG.doctor,
  BED_POOL: IMG.bed,
  LAB_TEST_CAPACITY: IMG.labs,
  EQUIPMENT_TIME: IMG.ct,
  EQUIPMENT_RENTAL: IMG.imaging,
};

export const ORG_IMAGE: Record<string, string> = {
  HOSPITAL: IMG.hospital,
  DIAGNOSTIC_LAB: IMG.labs,
  EQUIPMENT_OWNER: IMG.ct,
  STAFFING_AGENCY: IMG.nursing,
  DOCTOR_PRACTICE: IMG.doctorClinic,
  BLOOD_BANK: IMG.bloodDonation,
  HNW: IMG.familyGenerations,
};

/** Image for a resource: home-care staff from agencies get the home-nursing photo. */
export function resourceImage(kind: string, vertical?: string, orgType?: string) {
  if (kind === 'STAFF_PROFESSIONAL' && orgType === 'STAFFING_AGENCY') return IMG.nursing;
  return KIND_IMAGE[kind] ?? (vertical ? VERTICAL_IMAGE[vertical] : undefined) ?? IMG.hospital;
}

const MODULE_IMAGE: Record<string, string> = {
  M01: IMG.familyGenerations, M02: IMG.familyHome, M03: IMG.heroFamily, M04: IMG.familyHome, M05: IMG.hospital, M06: IMG.telemedicine,
  M07: IMG.labs, M08: IMG.pharmacy, M09: IMG.hospital, M10: IMG.hnwmart, M11: IMG.hnwmart, M12: IMG.wealth, M13: IMG.wellness,
  M14: IMG.children, M15: IMG.community, M16: IMG.hospital, M17: IMG.doctorClinic, M18: IMG.labs, M19: IMG.pharmacy, M20: IMG.hospital,
  M21: IMG.hnwmart, M22: IMG.wealth, M23: IMG.familyGenerations, M24: IMG.children, M25: IMG.doctor, M26: IMG.familyGenerations,
  M27: IMG.telemedicine, M28: IMG.familyHome, M29: IMG.ot,
};
export const moduleImage = (m: string) => MODULE_IMAGE[m] ?? IMG.familyGenerations;

/** Full-bleed photographic page hero with a navy gradient wash for legible white text. */
export function PageHero({ image, eyebrow, title, description, children, className, size = 'md', priority }: { image: string; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; children?: ReactNode; className?: string; size?: 'sm' | 'md' | 'lg'; priority?: boolean }) {
  return (
    <section className={cn('relative isolate overflow-hidden bg-navy-900 text-white', className)}>
      <Image src={image} alt="" fill priority={priority} sizes="100vw" className="-z-20 object-cover object-center" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900 via-navy-900/85 to-navy-900/30" />
      <div aria-hidden className="absolute -bottom-24 -left-24 -z-10 h-72 w-72 rounded-full bg-orange/25 blur-3xl" />
      <div className={cn('mx-auto max-w-7xl px-4 sm:px-6', size === 'sm' ? 'py-10' : size === 'lg' ? 'py-20 sm:py-24' : 'py-14 sm:py-16')}>
        <div className="max-w-2xl animate-fade-up">
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">{eyebrow}</p>}
          <h1 className={cn('mt-2 font-bold tracking-tight', size === 'sm' ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-[2.6rem] sm:leading-[1.1]')}>{title}</h1>
          {description && <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/80">{description}</p>}
        </div>
        {children && <div className="mt-7">{children}</div>}
      </div>
    </section>
  );
}

/** Dashboard welcome banner: photo on the right, greeting and quick actions on the left. */
export function WelcomeBanner({ image, eyebrow, title, description, actions, aside }: { image: string; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-navy-800 text-white shadow-card">
      <Image src={image} alt="" fill sizes="(min-width: 1024px) 900px, 100vw" className="-z-20 object-cover object-right" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900 via-navy-900/90 to-navy-900/20" />
      <div aria-hidden className="absolute -right-10 -top-16 -z-10 h-56 w-56 rounded-full bg-orange/30 blur-3xl" />
      <div className="flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">{eyebrow}</p>}
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {description && <p className="mt-2 text-sm leading-relaxed text-white/75">{description}</p>}
          {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
        </div>
        {aside}
      </div>
    </section>
  );
}

/** Translucent pill used inside dark banners. */
export function GlassStat({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur">
      <p className="text-xl font-bold leading-none">{value}</p>
      <p className="mt-1 text-[11px] text-white/70">{label}</p>
    </div>
  );
}
