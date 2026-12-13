import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { labSplit } from '@hnw/validation';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
let k = 0;
const idem = () => `lab-key-${Date.now()}-${++k}`;
const DAY = 86_400_000;
const YEAR = 365 * DAY;
type U = Awaited<ReturnType<typeof makeUser>>;

let labAdmin: U, labStaff: U, otherLab: U, member: U, member2: U, stranger: U, support: U, doctor: U;
let labId: string, otherLabId: string, professionalId: string;
const t: Record<string, string> = {};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');

const trial = async () => {
  const r = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  return (r._sum.debitPaise ?? 0) - (r._sum.creditPaise ?? 0);
};
const slot = async (kind: 'LAB_VISIT' | 'HOME_COLLECTION' | 'IMAGING', hoursAhead: number, capacity = 3, memberFree = 0) =>
  (await prisma.labSlot.create({ data: { orgId: labId, kind, startsAt: new Date(Date.now() + hoursAhead * 3_600_000), endsAt: new Date(Date.now() + (hoursAhead + 1) * 3_600_000), capacity, memberFree } })).id;
const book = (u: U, testIds: string[], slotId: string, extra: Record<string, unknown> = {}) =>
  api()
    .post('/api/diagnostics/bookings')
    .set(u.auth)
    .send({ labId, testIds, slotId, patientName: 'Neha Joshi', patientAge: 36, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), ...extra });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  labAdmin = await makeUser(app, { name: 'Lab Owner' });
  labId = (await makeVerifiedOrg(labAdmin.user.id, 'DIAGNOSTIC_LAB', { name: 'Test Diagnostics' })).id;
  labStaff = await makeUser(app, { name: 'Lab Technician' });
  await addMember(labId, labStaff.user.id, 'STAFF');
  otherLab = await makeUser(app);
  otherLabId = (await makeVerifiedOrg(otherLab.user.id, 'DIAGNOSTIC_LAB')).id;
  member = await makeUser(app, { name: 'Neha Joshi' });
  member2 = await makeUser(app, { name: 'Arun Pai' });
  stranger = await makeUser(app);
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  doctor = await makeUser(app, { name: 'Dr Kiran Rao' });
  const hospital = await makeVerifiedOrg((await makeUser(app)).user.id, 'HOSPITAL');
  const pro = await makeProfessional(hospital.id, 'PHYSICIAN');
  professionalId = (await prisma.professional.update({ where: { id: pro.id }, data: { userId: doctor.user.id, fullName: 'Dr Kiran Rao' } })).id;

  const agreement = await prisma.partnerAgreement.create({ data: { reference: `AGR-LAB-${Date.now()}`, title: 'Health check (test)', partnerName: 'Test Diagnostics', orgId: labId, category: 'DIAGNOSTICS', cities: ['Pune'], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'ACTIVE', settlementTerms: 'Package rate' } });
  const draft = await prisma.partnerAgreement.create({ data: { reference: `AGR-MRI-${Date.now()}`, title: 'Free MRI (proposed)', partnerName: 'Not signed', category: 'DIAGNOSTICS', cities: [], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'DRAFT', settlementTerms: 'Proposed' } });
  const plan = await prisma.membershipPlan.create({ data: { tier: 'GOLD', name: 'Gold', tagline: 't', pricePaise: 100, benefits: { create: [{ code: 'HEALTH_CHECK_TEST', title: '1 health check', description: 'x', category: 'DIAGNOSTICS', limitCount: 1, agreementId: agreement.id }, { code: 'FREE_MRI_CT', title: 'Free MRI', description: 'x', category: 'DIAGNOSTICS', limitCount: 1, agreementId: draft.id }] } } });
  await prisma.membership.create({ data: { cardNumber: '6075000000000888', verifyToken: `vt-lab-${Date.now()}`, userId: member2.user.id, planId: plan.id, status: 'ACTIVE', holderName: 'Arun Pai', city: 'Pune', startsAt: new Date(Date.now() - 30 * DAY), endsAt: new Date(Date.now() + YEAR) } });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('catalogue and slots', () => {
  it('lets lab admins manage tests and forces prescriptions for scans', async () => {
    const base = { sampleType: 'BLOOD', homeCollection: true, turnaroundHours: 12, parameters: [{ key: 'glucose_f', name: 'Fasting glucose', unit: 'mg/dL', low: 70, high: 100 }] };
    await api().post(`/api/orgs/${labId}/lab/tests`).set(labStaff.auth).send({ ...base, code: 'FBS', name: 'Fasting sugar', category: 'PATHOLOGY', pricePaise: 15000 }).expect(403);
    await api().post(`/api/orgs/${labId}/lab/tests`).set(stranger.auth).send({ ...base, code: 'FBS', name: 'Fasting sugar', category: 'PATHOLOGY', pricePaise: 15000 }).expect(404);
    t.fbs = (await api().post(`/api/orgs/${labId}/lab/tests`).set(labAdmin.auth).send({ ...base, code: 'FBS', name: 'Fasting sugar', category: 'PATHOLOGY', pricePaise: 15000, fastingHours: 8 }).expect(201)).body.id;
    await api().post(`/api/orgs/${labId}/lab/tests`).set(labAdmin.auth).send({ ...base, code: 'FBS', name: 'Dup', category: 'PATHOLOGY', pricePaise: 1 }).expect(409);
    t.pkg = (await api().post(`/api/orgs/${labId}/lab/tests`).set(labAdmin.auth).send({ ...base, code: 'HC', name: 'Health check', category: 'PACKAGE', pricePaise: 150000, benefitCode: 'HEALTH_CHECK_TEST' }).expect(201)).body.id;
    const mri = (await api().post(`/api/orgs/${labId}/lab/tests`).set(labAdmin.auth).send({ code: 'MRI-KNEE', name: 'MRI knee', category: 'IMAGING', modality: 'MRI', sampleType: 'NONE', homeCollection: false, requiresPrescription: false, turnaroundHours: 48, pricePaise: 600000 }).expect(201)).body;
    expect(mri.requiresPrescription).toBe(true);
    t.mri = mri.id;
    await api().post(`/api/orgs/${labId}/lab/tests`).set(labAdmin.auth).send({ code: 'CT-HOME', name: 'CT at home', category: 'IMAGING', modality: 'CT', sampleType: 'NONE', homeCollection: true, turnaroundHours: 24, pricePaise: 1 }).expect(400);
    const lab = (await api().get(`/api/labs/${labId}`).expect(200)).body;
    expect(lab.tests.find((x: { id: string }) => x.id === t.mri).needsPrescription).toBe(true);
    expect(lab.memberBenefit).toBe(true);
  });

  it('opens slots in India time and refuses duplicates', async () => {
    const d = new Date(Date.now() + 2 * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const r = (await api().post(`/api/orgs/${labId}/lab/slots`).set(labAdmin.auth).send({ kind: 'LAB_VISIT', date: d, startTime: '08:00', endTime: '10:00', slotMinutes: 30, capacity: 2, memberFree: 1 }).expect(201)).body;
    expect(r.created).toBe(4);
    expect((await api().post(`/api/orgs/${labId}/lab/slots`).set(labAdmin.auth).send({ kind: 'LAB_VISIT', date: d, startTime: '08:00', endTime: '10:00', slotMinutes: 30, capacity: 2 }).expect(201)).body.skipped).toBe(4);
    const cal = (await api().get(`/api/orgs/${labId}/lab/calendar?from=${d}&days=1`).set(labStaff.auth).expect(200)).body;
    expect(new Date(cal[0].startsAt).toISOString().slice(11, 16)).toBe('02:30');
    await api().get(`/api/orgs/${labId}/lab/calendar`).set(otherLab.auth).expect(404);
  });
});

describe('member booking', () => {
  let paidId: string;
  it('charges, encrypts patient details and is idempotent', async () => {
    const s = await slot('LAB_VISIT', 30);
    const key = idem();
    const r = (await book(member, [t.fbs], s, { idempotencyKey: key }).expect(201)).body;
    expect(r.feePaise).toBe(15000);
    expect(r.code).toMatch(/^HNW-LB-\d{6}$/);
    const again = (await book(member, [t.fbs], s, { idempotencyKey: key }).expect(201)).body;
    expect(again.id).toBe(r.id);
    const row = await prisma.labBooking.findUniqueOrThrow({ where: { id: r.id } });
    expect(row.patientCipher).not.toContain('Neha');
    expect((await prisma.labSlot.findUniqueOrThrow({ where: { id: s } })).booked).toBe(1);
    expect(await trial()).toBe(0);
    paidId = r.id;
  });

  it('requires a prescription for an MRI and accepts one from the member’s records', async () => {
    const s = await slot('IMAGING', 40);
    const r = await book(member, [t.mri], s).expect(400);
    expect(r.body.code).toBe('RX_REQUIRED');
    await book(member, [t.mri, t.fbs], s).expect(400);
    await book(member, [t.mri], s, { home: true, address: '12 Long Road, Pune', pincode: '411001' }).expect(400);
    const rec = (await api().post('/api/records').set(member.auth).send({ kind: 'PRESCRIPTION', title: 'Knee MRI advised', recordDate: new Date().toISOString(), notes: 'MRI right knee', file: { name: 'rx.pdf', mime: 'application/pdf', base64: PDF } }).expect(201)).body;
    const other = (await api().post('/api/records').set(member2.auth).send({ kind: 'PRESCRIPTION', title: 'Not yours', recordDate: new Date().toISOString(), notes: 'x' }).expect(201)).body;
    await book(member, [t.mri], s, { rxRecordId: other.id }).expect(400);
    const b = (await book(member, [t.mri], s, { rxRecordId: rec.id, referringDoctor: 'Dr Ortho' }).expect(201)).body;
    expect(b.rxStatus).toBe('PENDING');
    // The lab cannot do the scan before checking the prescription; checking it is logged in the member's history.
    await prisma.labSlot.update({ where: { id: s }, data: { startsAt: new Date(Date.now() + 30 * 60_000) } });
    await api().post(`/api/lab/bookings/${b.id}/status`).set(labStaff.auth).send({ status: 'COLLECTED' }).expect(400);
    const seen = (await api().get(`/api/diagnostics/bookings/${b.id}`).set(labStaff.auth).expect(200)).body;
    expect(seen.rxRecord.notes).toBe('MRI right knee');
    // Only this lab's staff can open the attached prescription file, and the opening is logged.
    const f = await api().get(`/api/lab/bookings/${b.id}/rx-file`).set(labStaff.auth).expect(200);
    expect(f.headers['cache-control']).toContain('no-store');
    expect([403, 404]).toContain((await api().get(`/api/lab/bookings/${b.id}/rx-file`).set(otherLab.auth)).status);
    expect([403, 404]).toContain((await api().get(`/api/lab/bookings/${b.id}/rx-file`).set(member2.auth)).status);
    await api().post(`/api/lab/bookings/${b.id}/rx`).set(labStaff.auth).send({ decision: 'VERIFIED' }).expect(200);
    await api().post(`/api/lab/bookings/${b.id}/status`).set(labStaff.auth).send({ status: 'COLLECTED' }).expect(200);
    const hist = (await api().get('/api/records/consent-history').set(member.auth).expect(200)).body;
    expect(hist.accesses.some((a: { viewer: string }) => /Test Diagnostics/.test(a.viewer))).toBe(true);
  });

  it('refunds in full when the lab rejects the prescription', async () => {
    const s = await slot('IMAGING', 50);
    const rec = (await api().post('/api/records').set(member.auth).send({ kind: 'PRESCRIPTION', title: 'Old note', recordDate: new Date().toISOString(), notes: 'unclear' }).expect(201)).body;
    const b = (await book(member, [t.mri], s, { rxRecordId: rec.id }).expect(201)).body;
    await api().post(`/api/lab/bookings/${b.id}/rx`).set(labStaff.auth).send({ decision: 'REJECTED' }).expect(400);
    await api().post(`/api/lab/bookings/${b.id}/rx`).set(labStaff.auth).send({ decision: 'REJECTED', note: 'Prescription is not for this scan' }).expect(200);
    const row = await prisma.labBooking.findUniqueOrThrow({ where: { id: b.id } });
    expect(row.status).toBe('CANCELLED');
    expect(row.refundedAt).not.toBeNull();
    expect((await prisma.labSlot.findUniqueOrThrow({ where: { id: s } })).booked).toBe(0);
    expect(await trial()).toBe(0);
  });

  it('never over-books a slot under concurrency', async () => {
    const s = await slot('LAB_VISIT', 60, 2);
    const users = await Promise.all([1, 2, 3, 4].map(() => makeUser(app)));
    const res = await Promise.all(users.map((u) => book(u, [t.fbs], s)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(2);
    expect(res.filter((r) => r.status === 409)).toHaveLength(2);
    expect((await prisma.labSlot.findUniqueOrThrow({ where: { id: s } })).booked).toBe(2);
    expect(await trial()).toBe(0);
  });

  it('uses a live health-check benefit with a reserved place, keeps the unsigned MRI benefit off, and returns the benefit on cancel', async () => {
    const ent = (await api().get('/api/diagnostics/entitlements').set(member2.auth).expect(200)).body;
    expect(ent.items.find((i: { code: string }) => i.code === 'HEALTH_CHECK_TEST').live).toBe(true);
    expect(ent.items.find((i: { code: string }) => i.code === 'FREE_MRI_CT').live).toBe(false);
    await book(member, [t.pkg], await slot('LAB_VISIT', 70), { useBenefit: true }).expect(400);
    const s = await slot('LAB_VISIT', 72, 1, 1);
    await book(stranger, [t.pkg], s).expect(409); // the only place is reserved for members
    const b = (await book(member2, [t.pkg], s, { useBenefit: true }).expect(201)).body;
    expect(b.feePaise).toBe(0);
    expect(b.freePlace).toBe(true);
    await book(member2, [t.pkg], await slot('LAB_VISIT', 74, 2, 1), { useBenefit: true }).expect(409);
    await api().post(`/api/diagnostics/bookings/${b.id}/cancel`).set(member2.auth).send({ reason: 'Travelling' }).expect(200);
    const sl = await prisma.labSlot.findUniqueOrThrow({ where: { id: s } });
    expect([sl.booked, sl.freeBooked]).toEqual([0, 0]);
    expect((await api().get('/api/diagnostics/entitlements').set(member2.auth).expect(200)).body.items.find((i: { code: string }) => i.code === 'HEALTH_CHECK_TEST').remaining).toBe(1);
  });

  it('allows member cancellation only 2 hours ahead', async () => {
    const s = await slot('LAB_VISIT', 1);
    const b = (await book(member2, [t.fbs], s).expect(201)).body;
    await api().post(`/api/diagnostics/bookings/${b.id}/cancel`).set(member2.auth).send({ reason: 'Busy' }).expect(400);
    await api().post(`/api/diagnostics/bookings/${b.id}/cancel`).set(member.auth).send({ reason: 'Busy' }).expect(404);
  });

  it('isolates booking details by role and audits non-patient views', async () => {
    await api().get(`/api/diagnostics/bookings/${paidId}`).set(stranger.auth).expect(404);
    await api().get(`/api/diagnostics/bookings/${paidId}`).set(otherLab.auth).expect(404);
    const sup = (await api().get(`/api/diagnostics/bookings/${paidId}`).set(support.auth).expect(200)).body;
    expect(sup.restricted).toBe(true);
    expect(sup.patient).toBeNull();
    const lab = (await api().get(`/api/diagnostics/bookings/${paidId}`).set(labStaff.auth).expect(200)).body;
    expect(lab.patient.patientName).toBe('Neha Joshi');
    expect(await prisma.auditEvent.count({ where: { action: 'lab.booking_viewed', entityId: paidId } })).toBeGreaterThanOrEqual(2);
    const look = (await api().post(`/api/orgs/${labId}/lab/check-in`).set(labStaff.auth).send({ code: lab.code }).expect(200)).body;
    expect(look.maskedName).not.toContain('Neha');
    await api().post(`/api/orgs/${otherLabId}/lab/check-in`).set(otherLab.auth).send({ code: lab.code }).expect(404);
  });

  it('releases a report: record in the vault, settlement to the lab, flags and trends', async () => {
    await prisma.labSlot.update({ where: { id: (await prisma.labBooking.findUniqueOrThrow({ where: { id: paidId } })).slotId }, data: { startsAt: new Date(Date.now() + 60 * 60_000) } });
    await api().post(`/api/lab/bookings/${paidId}/report`).set(labStaff.auth).send({ results: [{ testId: t.fbs, values: { glucose_f: '120' } }], verifiedBy: 'Dr Path' }).expect(409);
    await api().post(`/api/lab/bookings/${paidId}/status`).set(labStaff.auth).send({ status: 'COLLECTED' }).expect(200);
    await api().post(`/api/lab/bookings/${paidId}/status`).set(otherLab.auth).send({ status: 'PROCESSING' }).expect(404);
    await api().post(`/api/lab/bookings/${paidId}/report`).set(labStaff.auth).send({ results: [{ testId: t.mri, values: {} }], verifiedBy: 'Dr Path' }).expect(400);
    await api().post(`/api/lab/bookings/${paidId}/report`).set(labStaff.auth).send({ results: [{ testId: t.fbs, values: { glucose_f: '120' } }], verifiedBy: 'Dr Path', file: { name: 'r.pdf', mime: 'application/pdf', base64: Buffer.from('<html>not a pdf</html>').toString('base64') } }).expect(400);
    await api().post(`/api/lab/bookings/${paidId}/report`).set(labStaff.auth).send({ results: [{ testId: t.fbs, values: { glucose_f: '120' } }], verifiedBy: 'Dr Path', file: { name: 'report.pdf', mime: 'application/pdf', base64: PDF } }).expect(200);
    const rep = (await api().get(`/api/diagnostics/bookings/${paidId}/report`).set(member.auth).expect(200)).body;
    expect(rep.tests[0].rows[0]).toMatchObject({ value: '120', flag: 'HIGH' });
    await api().get(`/api/diagnostics/bookings/${paidId}/report`).set(stranger.auth).expect(404);
    const file = await api().get(`/api/diagnostics/bookings/${paidId}/report/file`).set(member.auth).buffer(true).expect(200);
    expect(file.headers['content-type']).toMatch(/pdf/);
    expect(Buffer.from(file.body).toString('base64')).toBe(PDF);
    const stored = await prisma.storedFile.findFirstOrThrow({ where: { labReport: { bookingId: paidId } } });
    expect(stored.sizeBytes).toBe(Buffer.from(PDF, 'base64').length);
    const recs = (await api().get('/api/records').set(member.auth).expect(200)).body;
    expect(recs.some((r: { labBookingId: string }) => r.labBookingId === paidId)).toBe(true);
    const results = (await api().get('/api/diagnostics/results').set(member.auth).expect(200)).body;
    expect(results[0]).toMatchObject({ key: 'glucose_f', numeric: 120, flag: 'HIGH' });
    const settle = (await api().get(`/api/orgs/${labId}/lab/settlements`).set(labAdmin.auth).expect(200)).body;
    expect(settle.lines[0].providerNet).toBe(labSplit(15000).providerNet);
    await api().get(`/api/orgs/${labId}/lab/settlements`).set(labStaff.auth).expect(403);
    expect(await trial()).toBe(0);
  });

  it('cancels a slot with refunds when the lab closes it', async () => {
    const s = await slot('LAB_VISIT', 90, 3);
    const b = (await book(member2, [t.fbs], s).expect(201)).body;
    expect((await api().post(`/api/orgs/${labId}/lab/slots/${s}/cancel`).set(labAdmin.auth).send({ reason: 'Analyser maintenance' }).expect(200)).body.cancelled).toBe(1);
    expect((await prisma.labBooking.findUniqueOrThrow({ where: { id: b.id } })).refundedAt).not.toBeNull();
    expect(await trial()).toBe(0);
  });
});

describe('medical records vault and sharing', () => {
  let recId: string, shareId: string;
  it('accepts only real PDF/PNG/JPEG uploads up to 5 MB and stores them encrypted', async () => {
    await api().post('/api/records').set(member.auth).send({ kind: 'OTHER', title: 'Fake', recordDate: new Date().toISOString(), file: { name: 'x.pdf', mime: 'application/pdf', base64: Buffer.from('MZ executable').toString('base64') } }).expect(400);
    await api().post('/api/records').set(member.auth).send({ kind: 'OTHER', title: 'Empty', recordDate: new Date().toISOString() }).expect(400);
    await api().post('/api/records').set(member.auth).send({ kind: 'OTHER', title: 'Future', recordDate: new Date(Date.now() + 5 * DAY).toISOString(), notes: 'x' }).expect(400);
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5 * 1024 * 1024)]).toString('base64');
    await api().post('/api/records').set(member.auth).send({ kind: 'OTHER', title: 'Big', recordDate: new Date().toISOString(), file: { name: 'b.pdf', mime: 'application/pdf', base64: big } }).expect(400);
    const r = (await api().post('/api/records').set(member.auth).send({ kind: 'DISCHARGE_SUMMARY', title: 'Discharge 2024', recordDate: '2024-03-01', notes: 'Appendectomy', file: { name: 'd.pdf', mime: 'application/pdf', base64: PDF } }).expect(201)).body;
    recId = r.id;
    await api().get(`/api/records/${recId}`).set(member2.auth).expect(404);
    const f = await api().get(`/api/records/${recId}/file`).set(member.auth).buffer(true).expect(200);
    expect(Buffer.from(f.body).toString('base64')).toBe(PDF);
  });

  it('lets a doctor see shared records only while the share is active, and logs each view', async () => {
    await api().get('/api/records/shared-with-me').set(member.auth).expect(403);
    await api().post('/api/records/shares').set(member.auth).send({ professionalId, recordIds: [recId], days: 7, purpose: 'Review' }).expect(400);
    await api().post('/api/records/shares').set(member.auth).send({ professionalId, recordIds: [(await prisma.medicalRecord.findFirstOrThrow({ where: { userId: member2.user.id } })).id], days: 7, purpose: 'Review', consent: true }).expect(400);
    shareId = (await api().post('/api/records/shares').set(member.auth).send({ professionalId, recordIds: [recId], days: 7, purpose: 'Second look at old surgery', consent: true }).expect(201)).body.id;
    const mine = (await api().get('/api/records/shared-with-me').set(doctor.auth).expect(200)).body;
    expect(mine[0].records[0].id).toBe(recId);
    const v = (await api().get(`/api/records/shared/${shareId}/${recId}`).set(doctor.auth).expect(200)).body;
    expect(v.notes).toBe('Appendectomy');
    await api().get(`/api/records/shared/${shareId}/${recId}/file`).set(doctor.auth).expect(200);
    const other = (await api().post('/api/records').set(member.auth).send({ kind: 'OTHER', title: 'Not shared', recordDate: new Date().toISOString(), notes: 'private' }).expect(201)).body;
    await api().get(`/api/records/shared/${shareId}/${other.id}`).set(doctor.auth).expect(404);
    await api().get(`/api/records/shared/${shareId}/${recId}`).set(stranger.auth).expect(403);
    const hist = (await api().get('/api/records/consent-history').set(member.auth).expect(200)).body;
    expect(hist.shares[0]).toMatchObject({ doctor: 'Dr Kiran Rao', active: true, views: 2 });
    await api().post(`/api/records/shares/${shareId}/revoke`).set(member2.auth).expect(404);
    await api().post(`/api/records/shares/${shareId}/revoke`).set(member.auth).expect(200);
    await api().get(`/api/records/shared/${shareId}/${recId}`).set(doctor.auth).expect(403);
    expect((await api().get('/api/records/shared-with-me').set(doctor.auth).expect(200)).body).toHaveLength(0);
    expect(await prisma.consentRecord.count({ where: { userId: member.user.id, purpose: 'RECORD_SHARE' } })).toBe(2);
  });

  it('deleting a record removes it from shares', async () => {
    const s = (await api().post('/api/records/shares').set(member.auth).send({ professionalId, recordIds: [recId], days: 3, purpose: 'Again', consent: true }).expect(201)).body.id;
    await api().delete(`/api/records/${recId}`).set(member.auth).expect(200);
    await api().get(`/api/records/shared/${s}/${recId}`).set(doctor.auth).expect(404);
    expect((await api().get('/api/records').set(member.auth).expect(200)).body.some((r: { id: string }) => r.id === recId)).toBe(false);
  });
});
