import { describe, expect, it } from 'vitest';
import { contentSchema, enquirySchema, publishProblem, contentSlug, EMERGENCY_HINT, can } from './index';

const base = { title: 'Free eye camp in Pune', summary: 'Screening by verified partner ophthalmologists.', body: 'Details of the camp and what to bring with you.' };

describe('website content', () => {
  it('requires time, venue and capacity for events', () => {
    const r = contentSchema.safeParse({ ...base, kind: 'EVENT' });
    expect(r.success).toBe(false);
    expect(contentSchema.safeParse({ ...base, kind: 'EVENT', startsAt: '2027-01-10T04:00:00Z', location: 'Sample Hall, Pune', capacity: 50 }).success).toBe(true);
    expect(contentSchema.safeParse({ ...base, kind: 'EVENT', startsAt: '2027-01-10T04:00:00Z', endsAt: '2027-01-10T03:00:00Z', location: 'X hall', capacity: 5 }).success).toBe(false);
  });
  it('requires a success story to be illustrative or consented', () => {
    expect(contentSchema.safeParse({ ...base, kind: 'STORY' }).success).toBe(false);
    expect(contentSchema.safeParse({ ...base, kind: 'STORY', illustrative: true }).success).toBe(true);
    expect(contentSchema.safeParse({ ...base, kind: 'STORY', consentRef: 'Consent form CF-2027-001' }).success).toBe(true);
  });
  it('needs a category for articles and a type for jobs', () => {
    expect(contentSchema.safeParse({ ...base, kind: 'ARTICLE' }).success).toBe(false);
    expect(contentSchema.safeParse({ ...base, kind: 'ARTICLE', category: 'HEALTH' }).success).toBe(true);
    expect(contentSchema.safeParse({ ...base, kind: 'JOB' }).success).toBe(false);
  });
  it('refuses to publish an event that has started', () => {
    expect(publishProblem({ kind: 'EVENT', startsAt: new Date(Date.now() - 1000) })).toMatch(/already started/);
    expect(publishProblem({ kind: 'EVENT', startsAt: new Date(Date.now() + 86_400_000) })).toBeNull();
  });
  it('makes clean slugs', () => {
    expect(contentSlug('Health & Wealth: Café camp 2027!')).toBe('health-and-wealth-cafe-camp-2027');
  });
});

describe('enquiries', () => {
  const ok = { name: 'Asha Rao', email: 'ASHA@example.com', consent: true as const };
  it('validates contact enquiries', () => {
    const r = enquirySchema.safeParse({ ...ok, kind: 'CONTACT', topic: 'GENERAL', message: 'When will you launch in Nagpur?' });
    expect(r.success && r.data.email).toBe('asha@example.com');
    expect(enquirySchema.safeParse({ ...ok, kind: 'CONTACT', message: 'Hello there friends' }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...ok, consent: false, kind: 'CONTACT', topic: 'GENERAL', message: 'Hello there friends' }).success).toBe(false);
  });
  it('rejects the honeypot', () => {
    expect(enquirySchema.safeParse({ ...ok, kind: 'CONTACT', topic: 'GENERAL', message: 'Hello there friends', website: 'spam.example' }).success).toBe(false);
  });
  it('needs organisation, size and phone for corporate', () => {
    expect(enquirySchema.safeParse({ ...ok, kind: 'CORPORATE' }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...ok, kind: 'CORPORATE', organisation: 'Sample Pvt Ltd', employees: '50-249', phone: '9876543210' }).success).toBe(true);
  });
  it('needs the event for registrations', () => {
    expect(enquirySchema.safeParse({ ...ok, kind: 'EVENT', phone: '9876543210' }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...ok, kind: 'EVENT', phone: '9876543210', contentId: 'abc' }).success).toBe(true);
  });
  it('spots emergency wording', () => {
    expect(EMERGENCY_HINT.test('my father has chest pain')).toBe(true);
    expect(EMERGENCY_HINT.test('question about plans')).toBe(false);
  });
  it('lets support agents handle enquiries but not publish content', () => {
    expect(can('SUPPORT_AGENT', 'enquiries.handle')).toBe(true);
    expect(can('SUPPORT_AGENT', 'content.manage')).toBe(false);
    expect(can('PLATFORM_ADMIN', 'content.manage')).toBe(true);
  });
});
