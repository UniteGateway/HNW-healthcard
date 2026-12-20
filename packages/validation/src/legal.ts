import { z } from 'zod';

/** Versioned legal documents. Members accept the current version of the required ones; every acceptance is kept. */
export const LEGAL_SLUGS = ['terms', 'privacy', 'refunds', 'grievance', 'disclaimers'] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];
export const LEGAL_TITLES: Record<LegalSlug, string> = {
  terms: 'Terms of use',
  privacy: 'Privacy notice',
  refunds: 'Cancellation and refunds',
  grievance: 'Grievance redressal',
  disclaimers: 'Medical and financial disclaimers',
};
/** Documents a member must accept (again, when a new version is published). */
export const LEGAL_ACCEPTANCE_REQUIRED: readonly LegalSlug[] = ['terms', 'privacy'];
export const LEGAL_STATUSES = ['DRAFT', 'PUBLISHED', 'RETIRED'] as const;
export type LegalStatus = (typeof LEGAL_STATUSES)[number];

export const legalDraftSchema = z.object({
  slug: z.enum(LEGAL_SLUGS),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(20).max(40_000),
  summary: z.string().trim().max(500).optional().or(z.literal('')),
});
export const legalDraftUpdateSchema = legalDraftSchema.omit({ slug: true }).partial();
export const legalAcceptSchema = z.object({ slug: z.enum(LEGAL_SLUGS), version: z.coerce.number().int().min(1) });

/** Body format: blank line between paragraphs; lines starting with "- " are bullet points; "## " starts a heading. */
export type LegalBlock = { type: 'p'; text: string } | { type: 'ul'; items: string[] } | { type: 'h'; text: string };
export function parseLegalBody(body: string): LegalBlock[] {
  return body
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): LegalBlock => {
      const lines = chunk.split('\n').map((l) => l.trim());
      if (lines.every((l) => l.startsWith('- '))) return { type: 'ul', items: lines.map((l) => l.slice(2).trim()) };
      if (lines.length === 1 && lines[0].startsWith('## ')) return { type: 'h', text: lines[0].slice(3).trim() };
      return { type: 'p', text: lines.join(' ') };
    });
}

/** Which required documents a member still has to accept. */
export function pendingAcceptances(current: Array<{ slug: string; version: number }>, accepted: Array<{ slug: string; version: number }>): Array<{ slug: string; version: number; previouslyAccepted: number | null }> {
  return current
    .filter((c) => (LEGAL_ACCEPTANCE_REQUIRED as readonly string[]).includes(c.slug))
    .map((c) => {
      const mine = accepted.filter((a) => a.slug === c.slug).map((a) => a.version);
      return { slug: c.slug, version: c.version, previouslyAccepted: mine.length ? Math.max(...mine) : null };
    })
    .filter((c) => c.previouslyAccepted !== c.version);
}
