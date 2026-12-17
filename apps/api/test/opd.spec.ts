import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
let k = 0;
const idem = () => `opd-key-${Date.now()}-${++k}`;
const MIN = 60_000;
const YEAR = 365 * 86_400_000;
type U = Awaited<ReturnType<typeof makeUser>>;

let owner: U, staff: U, doctorUser: U, member: U, nonMember: U, support: U, otherOwner: U;
let orgId: string, otherOrgId: string, deptId: string, dept2Id: string, doctorId: string, benefitId: string, membershipId: string;

/** A future time aligned to 5 minutes, at least `min` minutes from now. */
const future = (min: number) => {
  const t = Date.now() + min * MIN;
  return new Date(Math.ceil(t / (5 * MIN)) * 5 * MIN);
};

async function session(startMin: number, opts: { minutes?: number; free?: number; dept?: string; slot?: number; fee?: number } = {}) {
  const startsAt = future(startMin);
  const res = await api()
    .post(`/api/orgs/${orgId}/opd/sessions`)
    .set(owner.auth)
    .send({ departmentId: opts.dept ?? deptId, professionalId: doctorId, startsAt, endsAt: new Date(startsAt.getTime() + (opts.minutes ?? 60) * MIN), slotMinutes: opts.slot ?? 15, memberFreeSlots: opts.free ?? 0, feePaise: opts.fee ?? 60_000 })
    .expect(201);
  const slots = await prisma.opdSlot.findMany({ where: { sessionId: res.body.id }, orderBy: { startsAt: 'asc' } });
  return { id: res.body.id as string, slots };
}

const book = (u: U, slotId: string, useBenefit = false) =>
  api().post('/api/opd/appointments').set(u.auth).send({ slotId, useBenefit, patientName: 'Riya Kapoor', reason: 'Persistent cough for a week', idempotencyKey: idem() });
const usages = () => prisma.benefitUsage.count({ where: { membershipId } });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'Hospital Owner' });
  orgId = (await makeVerifiedOrg(owner.user.id, 'HOSPITAL', { name: 'Test City Hospital', city: 'Pune' })).id;
  staff = await makeUser(app, { name: 'Front Desk' });
  await addMember(orgId, staff.user.id, 'STAFF');
  doctorUser = await makeUser(app, { name: 'Dr Asha Rao' });
  await addMember(orgId, doctorUser.user.id, 'STAFF');
  const doc = await makeProfessional(orgId, 'PHYSICIAN');
  doctorId = (await prisma.professional.update({ where: { id: doc.id }, data: { userId: doctorUser.user.id, fullName: 'Dr Asha Rao' } })).id;
  otherOwner = await makeUser(app);
  otherOrgId = (await makeVerifiedOrg(otherOwner.user.id, 'HOSPITAL', { name: 'Other Hospital' })).id;
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  member = await makeUser(app, { name: 'Riya Kapoor' });
  nonMember = await makeUser(app, { name: 'Walk In' });

  // An active OPD agreement with this hospital and a member card with 2 free OPD visits a year.
  const agreement = await prisma.partnerAgreement.create({
    data: { reference: `AGR-OPD-${Date.now()}`, title: 'OPD (test)', partnerName: 'Test City Hospital', orgId, category: 'OPD', cities: ['Pune'], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'ACTIVE', settlementTerms: 'Monthly' },
  });
  const plan = await prisma.membershipPlan.create({
    data: { tier: 'GOLD', name: 'Gold', tagline: 't', pricePaise: 100, benefits: { create: [{ code: 'OPD', title: '2 free OPD visits', description: 'x', category: 'OPD', limitCount: 2, agreementId: agreement.id }] } },
    include: { benefits: true },
  });
  benefitId = plan.benefits[0].id;
  membershipId = (
    await prisma.membership.create({
      data: { cardNumber: '6075000000000999', verifyToken: `vt-${Date.now()}`, userId: member.user.id, planId: plan.id, status: 'ACTIVE', holderName: 'Riya Kapoor', city: 'Pune', startsAt: new Date(Date.now() - 30 * 86_400_000), endsAt: new Date(Date.now() + YEAR) },
    })
  ).id;
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('hospital set-up: departments, roster and OPD sessions', () => {
  it('lets only hospital admins create departments and assign eligible doctors', async () => {
    await api().post(`/api/orgs/${orgId}/opd/departments`).set(staff.auth).send({ specialty: 'general-medicine' }).expect(403);
    await api().post(`/api/orgs/${otherOrgId}/opd/departments`).set(owner.auth).send({ specialty: 'general-medicine' }).expect(404);
    deptId = (await api().post(`/api/orgs/${orgId}/opd/departments`).set(owner.auth).send({ specialty: 'general-medicine' }).expect(201)).body.id;
    dept2Id = (await api().post(`/api/orgs/${orgId}/opd/departments`).set(owner.auth).send({ specialty: 'dermatology' }).expect(201)).body.id;
    await api().post(`/api/orgs/${orgId}/opd/departments`).set(owner.auth).send({ specialty: 'general-medicine' }).expect(409);
    const nurse = await makeProfessional(orgId, 'NURSE');
    await api().patch(`/api/orgs/${orgId}/opd/departments/${deptId}`).set(owner.auth).send({ professionalIds: [nurse.id] }).expect(400);
    const physio = await makeProfessional(orgId, 'PHYSIOTHERAPIST');
    await api().patch(`/api/orgs/${orgId}/opd/departments/${deptId}`).set(owner.auth).send({ professionalIds: [physio.id] }).expect(400);
    await api().patch(`/api/orgs/${orgId}/opd/departments/${deptId}`).set(owner.auth).send({ professionalIds: [doctorId] }).expect(200);
    await api().patch(`/api/orgs/${orgId}/opd/departments/${dept2Id}`).set(owner.auth).send({ professionalIds: [doctorId] }).expect(200);
  });

  it('splits sessions into slots, reserves member slots, and blocks overlaps and lapsed credentials', async () => {
    const s = await session(24 * 60, { minutes: 60, free: 2 });
    expect(s.slots).toHaveLength(4);
    expect(s.slots.map((x) => x.memberFree)).toEqual([true, true, false, false]);
    await api().post(`/api/orgs/${orgId}/opd/sessions`).set(owner.auth).send({ departmentId: deptId, professionalId: doctorId, startsAt: future(24 * 60 + 30), endsAt: future(24 * 60 + 90), slotMinutes: 15, feePaise: 1 }).expect(409);
    const lapsed = await makeProfessional(orgId, 'PHYSICIAN');
    await prisma.credential.updateMany({ where: { professionalId: lapsed.id }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
    await api().patch(`/api/orgs/${orgId}/opd/departments/${deptId}`).set(owner.auth).send({ professionalIds: [doctorId, lapsed.id] }).expect(200);
    await api().post(`/api/orgs/${orgId}/opd/sessions`).set(owner.auth).send({ departmentId: deptId, professionalId: lapsed.id, startsAt: future(48 * 60), endsAt: future(49 * 60), slotMinutes: 15, feePaise: 1 }).expect(400);
    await api().post(`/api/orgs/${orgId}/opd/sessions`).set(owner.auth).send({ departmentId: deptId, professionalId: doctorId, startsAt: future(-60), endsAt: future(60), slotMinutes: 15, feePaise: 1 }).expect(400);
  });

  it('shows the hospital publicly with its departments, member benefit and open slots', async () => {
    const list = await api().get('/api/hospitals?city=Pune&specialty=general-medicine').expect(200);
    const h = list.body.find((x: { id: string }) => x.id === orgId);
    expect(h.memberBenefit).toBe(true);
    expect(h.openSlots7d).toBeGreaterThanOrEqual(4);
    expect(h.freeSlots7d).toBeGreaterThanOrEqual(2);
    const other = list.body.find((x: { id: string }) => x.id === otherOrgId);
    expect(other).toBeUndefined(); // no departments yet
    const profile = await api().get(`/api/hospitals/${orgId}`).expect(200);
    expect(profile.body.departments.map((d: { specialty: string }) => d.specialty).sort()).toEqual(['dermatology', 'general-medicine']);
    const slots = await api().get(`/api/hospitals/${orgId}/slots?days=3`).expect(200);
    expect(slots.body[0]).toHaveProperty('available');
    expect(slots.body[0]).not.toHaveProperty('booked');
    const specs = await api().get('/api/hospitals/specialties?city=Pune').expect(200);
    expect(specs.body.map((s: { specialty: string }) => s.specialty)).toContain('dermatology');
  });
});

describe('member booking', () => {
  it('books a member slot with the OPD benefit, idempotently, and encrypts patient details', async () => {
    const s = await session(26 * 60, { minutes: 60, free: 2 });
    await book(nonMember, s.slots[0].id, false).expect(400); // reserved for members
    await book(nonMember, s.slots[0].id, true).expect(400); // no benefit
    const before = await usages();
    const key = idem();
    const body = { slotId: s.slots[0].id, useBenefit: true, patientName: 'Riya Kapoor', reason: 'Persistent cough', idempotencyKey: key };
    const a = await api().post('/api/opd/appointments').set(member.auth).send(body).expect(201);
    const again = await api().post('/api/opd/appointments').set(member.auth).send(body).expect(201);
    expect(again.body.id).toBe(a.body.id);
    expect(a.body.feePaise).toBe(0);
    expect(await usages()).toBe(before + 1);
    const row = await prisma.appointment.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(row.patientCipher).not.toContain('Riya');
    // One appointment per OPD session.
    await book(member, s.slots[2].id).expect(409);
    const detail = await api().get(`/api/opd/appointments/${a.body.id}`).set(member.auth).expect(200);
    expect(detail.body.patient.reason).toBe('Persistent cough');
    expect(detail.body.checkInToken).toBeTruthy();
    expect(detail.body.usesBenefit).toBe(true);
  });

  it('lets exactly one of four concurrent requests take the last place in a slot', async () => {
    const s = await session(30 * 60, { minutes: 15 });
    const users = await Promise.all([0, 1, 2, 3].map(() => makeUser(app)));
    const res = await Promise.all(users.map((u) => book(u, s.slots[0].id)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409)).toHaveLength(3);
    const slot = await prisma.opdSlot.findUniqueOrThrow({ where: { id: s.slots[0].id } });
    expect(slot.booked).toBe(1);
  });

  it('stops at the benefit limit, including under concurrent requests', async () => {
    // One use so far (from the first booking). Two more sessions race for the last remaining use.
    const a = await session(32 * 60, { minutes: 15, free: 1 });
    const b = await session(34 * 60, { minutes: 15, free: 1 });
    const res = await Promise.all([book(member, a.slots[0].id, true), book(member, b.slots[0].id, true)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await usages()).toBe(2);
    const loser = res.find((r) => r.status === 409)!;
    expect(loser.body.message).toMatch(/fully used/);
    // The losing slot is still free for someone else.
    const free = await prisma.opdSlot.findMany({ where: { id: { in: [a.slots[0].id, b.slots[0].id] } } });
    expect(free.map((x) => x.booked).sort()).toEqual([0, 1]);
  });

  it('returns the benefit on cancellation 2+ hours ahead, but not on a late cancellation', async () => {
    const mine = await api().get('/api/opd/appointments').set(member.auth).expect(200);
    const early = mine.body.find((x: { usesBenefit: boolean; status: string }) => x.usesBenefit && x.status === 'BOOKED');
    expect(early.canCancel).toBe(true);
    await api().post(`/api/opd/appointments/${early.id}/cancel`).set(member.auth).send({ reason: 'Feeling better' }).expect(200);
    expect(await usages()).toBe(1);
    await api().post(`/api/opd/appointments/${early.id}/cancel`).set(member.auth).send({ reason: 'again' }).expect(400);

    const soon = await session(60, { minutes: 15, free: 1 });
    const late = await book(member, soon.slots[0].id, true).expect(201);
    expect(await usages()).toBe(2);
    const c = await api().post(`/api/opd/appointments/${late.body.id}/cancel`).set(member.auth).send({ reason: 'Running late' }).expect(200);
    expect(c.body.benefitRestored).toBe(false);
    expect(await usages()).toBe(2);
    // Hospital cancellation always returns the benefit.
    await prisma.benefitUsage.deleteMany({ where: { membershipId } });
    const h = await session(36 * 60, { minutes: 15, free: 1 });
    const hb = await book(member, h.slots[0].id, true).expect(201);
    await api().post(`/api/opd/appointments/${hb.body.id}/cancel`).set(nonMember.auth).send({ reason: 'Not mine' }).expect(404);
    await api().post(`/api/opd/appointments/${hb.body.id}/cancel`).set(staff.auth).send({ reason: 'Doctor on leave' }).expect(200);
    expect(await usages()).toBe(0);
  });

  it('reschedules within the same department only, at most twice', async () => {
    const s = await session(40 * 60, { minutes: 60 });
    const d2 = await session(44 * 60, { minutes: 30, dept: dept2Id });
    const a = await book(nonMember, s.slots[0].id).expect(201);
    await api().post(`/api/opd/appointments/${a.body.id}/reschedule`).set(nonMember.auth).send({ slotId: d2.slots[0].id }).expect(400);
    await api().post(`/api/opd/appointments/${a.body.id}/reschedule`).set(staff.auth).send({ slotId: s.slots[1].id }).expect(403);
    await api().post(`/api/opd/appointments/${a.body.id}/reschedule`).set(nonMember.auth).send({ slotId: s.slots[1].id }).expect(200);
    await api().post(`/api/opd/appointments/${a.body.id}/reschedule`).set(nonMember.auth).send({ slotId: s.slots[2].id }).expect(200);
    await api().post(`/api/opd/appointments/${a.body.id}/reschedule`).set(nonMember.auth).send({ slotId: s.slots[3].id }).expect(400);
    const slots = await prisma.opdSlot.findMany({ where: { sessionId: s.id }, orderBy: { startsAt: 'asc' } });
    expect(slots.map((x) => x.booked)).toEqual([0, 0, 1, 0]);
  });
});

describe('clinic day: check-in, consultation, summary and referral', () => {
  let apptId: string;
  let token: string;

  it('checks a patient in by QR only inside the window and only at the right hospital', async () => {
    const later = await session(4 * 60, { minutes: 15 });
    const early = await book(nonMember, later.slots[0].id).expect(201);
    const earlyToken = (await api().get(`/api/opd/appointments/${early.body.id}`).set(nonMember.auth)).body.checkInToken;
    await api().post(`/api/orgs/${orgId}/opd/check-in`).set(staff.auth).send({ token: earlyToken }).expect(400);

    const now = await session(20, { minutes: 15, dept: dept2Id });
    apptId = (await book(member, now.slots[0].id).expect(201)).body.id;
    token = (await api().get(`/api/opd/appointments/${apptId}`).set(member.auth)).body.checkInToken;
    await api().post(`/api/orgs/${otherOrgId}/opd/check-in`).set(otherOwner.auth).send({ token }).expect(404);
    await api().post(`/api/orgs/${orgId}/opd/check-in`).set(member.auth).send({ token }).expect(404);
    const ok = await api().post(`/api/orgs/${orgId}/opd/check-in`).set(staff.auth).send({ token: `http://localhost:3000/opd/check-in?t=${token}` }).expect(200);
    expect(ok.body.patient).toBe('R•••• K••••');
    await api().post(`/api/orgs/${orgId}/opd/check-in`).set(staff.auth).send({ token }).expect(400);
    const after = await api().get(`/api/opd/appointments/${apptId}`).set(member.auth).expect(200);
    expect(after.body.status).toBe('CHECKED_IN');
    expect(after.body.checkInToken).toBeUndefined();
  });

  it('lets only the treating doctor record the encrypted summary and referral', async () => {
    await api().post(`/api/opd/appointments/${apptId}/summary`).set(doctorUser.auth).send({ chiefComplaint: 'Cough', assessment: 'Viral bronchitis', advice: 'Rest and fluids' }).expect(400);
    await api().post(`/api/opd/appointments/${apptId}/status`).set(staff.auth).send({ status: 'IN_CONSULTATION' }).expect(200);
    await api().post(`/api/opd/appointments/${apptId}/summary`).set(staff.auth).send({ chiefComplaint: 'Cough', assessment: 'Viral bronchitis', advice: 'Rest and fluids' }).expect(403);
    await api().post(`/api/opd/appointments/${apptId}/summary`).set(owner.auth).send({ chiefComplaint: 'Cough', assessment: 'Viral bronchitis', advice: 'Rest and fluids' }).expect(403);
    await api()
      .post(`/api/opd/appointments/${apptId}/summary`)
      .set(doctorUser.auth)
      .send({ chiefComplaint: 'Cough for a week', assessment: 'Viral bronchitis', advice: 'Rest, fluids, steam inhalation', vitals: { pulse: 82, spo2: 97 }, followUpInDays: 7 })
      .expect(201);
    await api().post(`/api/opd/appointments/${apptId}/referrals`).set(staff.auth).send({ toSpecialty: 'pulmonology', urgency: 'ROUTINE', reason: 'Persistent cough' }).expect(403);
    await api().post(`/api/opd/appointments/${apptId}/referrals`).set(doctorUser.auth).send({ toSpecialty: 'pulmonology', urgency: 'SOON', reason: 'Cough beyond 3 weeks needs review' }).expect(201);
    const row = await prisma.consultationSummary.findUniqueOrThrow({ where: { appointmentId: apptId } });
    expect(row.ciphertext).not.toContain('bronchitis');
    expect(row.followUpOn).toBeTruthy();
  });

  it('shows the summary to the patient and clinical staff, never to support', async () => {
    const mine = await api().get(`/api/opd/appointments/${apptId}`).set(member.auth).expect(200);
    expect(mine.body.status).toBe('COMPLETED');
    expect(mine.body.summary.assessment).toBe('Viral bronchitis');
    expect(mine.body.summary.doctorName).toBe('Dr Asha Rao');
    expect(mine.body.referrals[0].reason).toMatch(/3 weeks/);
    const sup = await api().get(`/api/opd/appointments/${apptId}`).set(support.auth).expect(200);
    expect(sup.body.summary).toEqual({ restricted: true });
    expect(sup.body.patient).toBeNull();
    expect(sup.body.referrals[0].reason).toBeUndefined();
    await api().get(`/api/opd/appointments/${apptId}`).set(nonMember.auth).expect(404);
    const hosp = await api().get(`/api/opd/appointments/${apptId}`).set(owner.auth).expect(200);
    expect(hosp.body.summary.advice).toMatch(/steam/);
    expect(await prisma.auditEvent.count({ where: { action: 'opd.summary_viewed', entityId: apptId } })).toBe(1);
    const refs = await api().get('/api/opd/referrals').set(member.auth).expect(200);
    expect(refs.body[0].label).toBe('Pulmonology');
  });

  it('shows the day queue to the hospital and filters a doctor’s own patients', async () => {
    // Ask for the appointment's own day (India time), so the test also passes just before midnight IST.
    const slot = await prisma.appointment.findUniqueOrThrow({ where: { id: apptId }, include: { slot: true } });
    const day = encodeURIComponent(slot.slot.startsAt.toISOString());
    const q = await api().get(`/api/orgs/${orgId}/opd/queue?date=${day}`).set(staff.auth).expect(200);
    const item = q.body.items.find((x: { id: string }) => x.id === apptId);
    expect(item.patient.name).toBe('Riya Kapoor');
    expect(q.body.totals.completed).toBeGreaterThanOrEqual(1);
    const mine = await api().get(`/api/orgs/${orgId}/opd/queue?mine=1&date=${day}`).set(doctorUser.auth).expect(200);
    expect(mine.body.items.every((x: { treatingMe: boolean }) => x.treatingMe)).toBe(true);
    await api().get(`/api/orgs/${orgId}/opd/queue`).set(member.auth).expect(404);
    const sup = await api().get(`/api/orgs/${orgId}/opd/queue`).set(support.auth).expect(200);
    expect(sup.body.items.every((x: { patient: unknown }) => x.patient === null)).toBe(true);
  });

  it('records a no-show only after the slot, and keeps the benefit used', async () => {
    const past = await prisma.opdSession.create({ data: { orgId, departmentId: deptId, professionalId: doctorId, startsAt: new Date(Date.now() - 90 * MIN), endsAt: new Date(Date.now() - 75 * MIN), slotMinutes: 15, feePaise: 0, createdByUserId: owner.user.id } });
    const slot = await prisma.opdSlot.create({ data: { sessionId: past.id, startsAt: past.startsAt, endsAt: past.endsAt, capacity: 1, booked: 1 } });
    const usage = await prisma.benefitUsage.create({ data: { membershipId, benefitId, providerOrgId: orgId, recordedByUserId: member.user.id } });
    const a = await prisma.appointment.create({ data: { code: 'HNW-OPD-T1', userId: member.user.id, orgId, departmentId: deptId, professionalId: doctorId, slotId: slot.id, patientCipher: 'x', feePaise: 0, benefitUsageId: usage.id, checkInToken: `tok-${Date.now()}`, idempotencyKey: 'k1' } });
    await api().post(`/api/opd/appointments/${a.id}/status`).set(staff.auth).send({ status: 'NO_SHOW' }).expect(200);
    expect(await prisma.benefitUsage.count({ where: { id: usage.id } })).toBe(1);
    const fut = await session(50 * 60, { minutes: 15 });
    const b = await book(nonMember, fut.slots[0].id).expect(201);
    await api().post(`/api/opd/appointments/${b.body.id}/status`).set(staff.auth).send({ status: 'NO_SHOW' }).expect(400);
  });

  it('cancelling a session cancels its bookings, returns benefits and notifies patients', async () => {
    await prisma.benefitUsage.deleteMany({ where: { membershipId } });
    const s = await session(60 * 60, { minutes: 30, free: 1 });
    await book(member, s.slots[0].id, true).expect(201);
    expect(await usages()).toBe(1);
    await api().post(`/api/orgs/${orgId}/opd/sessions/${s.id}/cancel`).set(staff.auth).send({ reason: 'Doctor unwell' }).expect(403);
    const r = await api().post(`/api/orgs/${orgId}/opd/sessions/${s.id}/cancel`).set(owner.auth).send({ reason: 'Doctor unwell' }).expect(200);
    expect(r.body.appointmentsCancelled).toBe(1);
    expect(await usages()).toBe(0);
    expect(await prisma.notification.count({ where: { userId: member.user.id, title: 'Appointment cancelled by the hospital' } })).toBeGreaterThanOrEqual(1);
    const slots = await api().get(`/api/hospitals/${orgId}/slots?days=7`).expect(200);
    expect(slots.body.some((x: { session: { id: string } }) => x.session.id === s.id)).toBe(false);
  });
});
