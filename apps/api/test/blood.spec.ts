import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let owner: U, staff: U, otherOwner: U, admin: U, support: U, requester: U, donorA: U, donorB: U, donorC: U, donorFar: U;
let bankId: string, otherBankId: string, pendingBankId: string;
const DAY = 86_400_000;

/** Next slot start (India time) at least `minHours` ahead inside 09:00–17:00, on the half hour. */
function slotAhead(daysAhead = 2, hour = 10, minute = 0) {
  const ist = new Date(Date.now() + 330 * 60_000 + daysAhead * DAY).toISOString().slice(0, 10);
  return new Date(`${ist}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`);
}
async function unit(orgId: string, group: string, component: string, opts: { daysToExpiry?: number; status?: string } = {}) {
  const n = await prisma.bloodUnit.count();
  return prisma.bloodUnit.create({ data: { orgId, unitNumber: `T-${n + 1}-${Math.random().toString(36).slice(2, 6)}`, bloodGroup: group as never, component: component as never, volumeMl: 280, collectedAt: new Date(Date.now() - DAY), expiresAt: new Date(Date.now() + (opts.daysToExpiry ?? 20) * DAY), status: (opts.status ?? 'AVAILABLE') as never } });
}
function register(u: U, group: string | null, city = 'Pune', extra: Record<string, unknown> = {}) {
  return api().put('/api/blood/donor').set(u.auth).send({ bloodGroup: group, weightKg: 68, dateOfBirth: '1992-04-10', sex: 'MALE', city, availableForAlerts: true, consent: true, ...extra });
}
const screen = (u: U, answers: Record<string, boolean> = {}) => api().post('/api/blood/donor/screening').set(u.auth).send({ answers });
const requestBody = (extra: Record<string, unknown> = {}) => ({
  bloodBankId: bankId, patientName: 'Lata Shinde', patientAge: 61, bloodGroup: 'B_NEG', component: 'PRBC', units: 2, hospitalName: 'City Hospital', doctorName: 'Dr Rao',
  requisitionRef: 'RQ-77', neededBy: new Date(Date.now() + DAY).toISOString(), urgency: 'URGENT', contactPhone: '9820012345', askDonors: true, acknowledged: true, ...extra,
});

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'Bank Owner' });
  staff = await makeUser(app, { name: 'Bank Staff' });
  otherOwner = await makeUser(app, { name: 'Other Bank' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  requester = await makeUser(app, { name: 'Ravi Requester' });
  donorA = await makeUser(app, { name: 'Anita Donor' });
  donorB = await makeUser(app, { name: 'Bharat Donor' });
  donorC = await makeUser(app, { name: 'Chetan Donor' });
  donorFar = await makeUser(app, { name: 'Far Donor' });
  bankId = (await makeVerifiedOrg(owner.user.id, 'BLOOD_BANK', { name: 'Test Blood Centre', city: 'Pune' })).id;
  await addMember(bankId, staff.user.id, 'STAFF');
  await prisma.bloodBankProfile.create({ data: { orgId: bankId, donorsPerSlot: 1, openHour: 9, closeHour: 17, slotMinutes: 30, apheresis: false } });
  otherBankId = (await makeVerifiedOrg(otherOwner.user.id, 'BLOOD_BANK', { name: 'Other Centre', city: 'Mumbai' })).id;
  pendingBankId = (await makeVerifiedOrg(otherOwner.user.id, 'BLOOD_BANK', { name: 'Pending Centre', city: 'Pune', verify: false })).id;
});
afterAll(async () => { await app.close(); });

describe('public directory and availability', () => {
  it('lists verified centres only and counts compatible units', async () => {
    await unit(bankId, 'B_NEG', 'PRBC');
    await unit(bankId, 'O_NEG', 'PRBC');
    await unit(bankId, 'B_POS', 'PRBC');
    await unit(bankId, 'B_NEG', 'PRBC', { status: 'QUARANTINE' });
    await unit(bankId, 'B_NEG', 'PRBC', { daysToExpiry: -1 });
    await unit(pendingBankId, 'B_NEG', 'PRBC');
    const dir = await api().get('/api/blood/banks?city=Pune').expect(200);
    expect(dir.body.banks.map((b: { id: string }) => b.id)).toEqual([bankId]);
    const av = await api().get('/api/blood/availability?group=B_NEG&component=PRBC&city=Pune').expect(200);
    expect(av.body.compatibleGroups).toEqual(['B_NEG', 'O_NEG']);
    expect(av.body.banks[0]).toMatchObject({ exact: 1, compatible: 2 });
    // The out-of-date unit was expired on read.
    expect(await prisma.bloodUnit.count({ where: { orgId: bankId, status: 'EXPIRED' } })).toBe(1);
    await api().get('/api/blood/availability?component=PRBC').expect(400);
    await api().get(`/api/blood/banks/${pendingBankId}`).expect(404);
  });
});

describe('donors, screening and appointments', () => {
  it('registers a donor with consent and screens them (guidance only)', async () => {
    await register(donorA, 'O_NEG').expect(200);
    await register(donorB, 'B_NEG').expect(200);
    await register(donorC, 'A_POS').expect(200);
    await register(donorFar, 'O_NEG', 'Mumbai').expect(200);
    await api().put('/api/blood/donor').set(requester.auth).send({ bloodGroup: 'O_POS', weightKg: 68, dateOfBirth: '1992-04-10', sex: 'MALE', city: 'Pune', availableForAlerts: true, consent: false }).expect(400);
    expect(await prisma.consentRecord.count({ where: { userId: donorA.user.id, purpose: 'BLOOD_DONOR' } })).toBe(1);
    const me = await api().get('/api/blood/donor').set(donorA.auth).expect(200);
    expect(me.body.donor.donorCode).toMatch(/^HNW-BD-\d{6}$/);
    const t = await screen(donorC, { tattoo: true }).expect(200);
    expect(t.body.outcome).toBe('DEFER');
    expect(t.body.note).toMatch(/guidance only/);
    expect((await screen(donorA).expect(200)).body.outcome).toBe('ELIGIBLE');
    await screen(donorB).expect(200);
    const stored = await prisma.bloodDonor.findUniqueOrThrow({ where: { userId: donorC.user.id } });
    expect(stored.screeningCipher).not.toContain('tattoo');
  });

  it('needs screening, enforces deferral, capacity (race-safe) and one booking at a time', async () => {
    const at = slotAhead(2, 10);
    await register(requester, 'O_POS').expect(200);
    await api().post('/api/blood/appointments').set(requester.auth).send({ bloodBankId: bankId, startsAt: at }).expect(409); // not screened
    await api().post('/api/blood/appointments').set(donorC.auth).send({ bloodBankId: bankId, startsAt: at }).expect(409); // tattoo deferral
    await api().post('/api/blood/appointments').set(donorA.auth).send({ bloodBankId: bankId, startsAt: slotAhead(2, 10, 10) }).expect(400); // off-slot
    await api().post('/api/blood/appointments').set(donorA.auth).send({ bloodBankId: bankId, startsAt: at, kind: 'APHERESIS' }).expect(400); // not offered
    const [a, b] = await Promise.all([
      api().post('/api/blood/appointments').set(donorA.auth).send({ bloodBankId: bankId, startsAt: at }),
      api().post('/api/blood/appointments').set(donorB.auth).send({ bloodBankId: bankId, startsAt: at }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const winner = a.status === 201 ? donorA : donorB;
    await api().post('/api/blood/appointments').set(winner.auth).send({ bloodBankId: bankId, startsAt: slotAhead(3, 11) }).expect(409); // one at a time
    const slots = await api().get(`/api/blood/banks/${bankId}/slots?date=${at.toISOString().slice(0, 10)}`).expect(200);
    expect(slots.body.slots.find((s: { startsAt: string }) => new Date(s.startsAt).getTime() === at.getTime())?.left).toBe(0);
    // Free the slot again for the next test.
    const mine = await api().get('/api/blood/donor').set(winner.auth).expect(200);
    await api().delete(`/api/blood/appointments/${mine.body.appointments[0].id}`).set(winner.auth).expect(200);
  });
});

describe('donation, testing and release', () => {
  let apptId: string;
  it('records a donation as untested units that aren’t offered yet', async () => {
    const d = await prisma.bloodDonor.findUniqueOrThrow({ where: { userId: donorA.user.id } });
    const a = await prisma.bloodAppointment.create({ data: { code: 'T-APPT-1', donorId: d.id, orgId: bankId, startsAt: new Date(Date.now() - 3_600_000) } });
    apptId = a.id;
    await api().post(`/api/blood-bank/${bankId}/appointments/${apptId}/record`).set(requester.auth).send({ outcome: 'DONATED', bagNumber: 'BAG-1', volumeMl: 450, components: ['PRBC'] }).expect(404);
    await api().post(`/api/blood-bank/${bankId}/appointments/${apptId}/record`).set(staff.auth).send({ outcome: 'DONATED', bagNumber: 'BAG-1', volumeMl: 450, components: ['WHOLE_BLOOD', 'PRBC'] }).expect(400);
    await api().post(`/api/blood-bank/${bankId}/appointments/${apptId}/record`).set(staff.auth).send({ outcome: 'DONATED', bagNumber: 'bag-1', volumeMl: 450, components: ['PRBC', 'FFP', 'PLATELETS'] }).expect(200);
    await api().post(`/api/blood-bank/${bankId}/appointments/${apptId}/record`).set(staff.auth).send({ outcome: 'NO_SHOW' }).expect(409);
    const units = await prisma.bloodUnit.findMany({ where: { donation: { bagNumber: 'BAG-1' } } });
    expect(units.map((u) => u.unitNumber).sort()).toEqual(['BAG-1-FP', 'BAG-1-PL', 'BAG-1-RC']);
    expect(units.every((u) => u.status === 'QUARANTINE')).toBe(true);
    expect(units.find((u) => u.component === 'PLATELETS')!.expiresAt.getTime() - units[0]!.collectedAt.getTime()).toBe(5 * DAY);
    const av = await api().get('/api/blood/availability?group=O_NEG&component=FFP').expect(200);
    expect(av.body.banks[0].exact).toBe(0);
    // The donor's next whole-blood date moves on by 90 days.
    const me = await api().get('/api/blood/donor').set(donorA.auth).expect(200);
    expect(new Date(me.body.donor.nextEligible.WHOLE_BLOOD).getTime()).toBeGreaterThan(Date.now() + 85 * DAY);
    expect(me.body.donations[0].result).toBe('PENDING');
  });

  it('releases units only when every test is clear, and confirms the group', async () => {
    const don = await prisma.bloodDonation.findFirstOrThrow({ where: { bagNumber: 'BAG-1' } });
    await api().post(`/api/blood-bank/${bankId}/tests/${don.id}`).set(staff.auth).send({ bloodGroup: 'O_NEG', results: { HIV: 'NON_REACTIVE', HBV: 'NON_REACTIVE' } }).expect(400);
    const ok = await api().post(`/api/blood-bank/${bankId}/tests/${don.id}`).set(staff.auth).send({ bloodGroup: 'O_NEG', results: { HIV: 'NON_REACTIVE', HBV: 'NON_REACTIVE', HCV: 'NON_REACTIVE', SYPHILIS: 'NON_REACTIVE', MALARIA: 'NON_REACTIVE' } }).expect(200);
    expect(ok.body.outcome).toBe('CLEAR');
    expect(await prisma.bloodUnit.count({ where: { donationId: don.id, status: 'AVAILABLE', bloodGroup: 'O_NEG' } })).toBe(3);
    expect((await prisma.bloodDonor.findUniqueOrThrow({ where: { userId: donorA.user.id } })).groupConfirmedAt).not.toBeNull();
    await api().post(`/api/blood-bank/${bankId}/tests/${don.id}`).set(staff.auth).send({ bloodGroup: 'O_NEG', results: { HIV: 'NON_REACTIVE', HBV: 'NON_REACTIVE', HCV: 'NON_REACTIVE', SYPHILIS: 'NON_REACTIVE', MALARIA: 'NON_REACTIVE' } }).expect(409);
    const me = await api().get('/api/blood/donor').set(donorA.auth).expect(200);
    expect(me.body.donations[0].result).toBe('CLEAR');
    expect(me.body.recognition.badges[0].earned).toBe(true);
  });

  it('keeps a reactive result confidential, discards the units and defers the donor', async () => {
    const d = await prisma.bloodDonor.findUniqueOrThrow({ where: { userId: donorFar.user.id } });
    const a = await prisma.bloodAppointment.create({ data: { code: 'T-APPT-2', donorId: d.id, orgId: bankId, startsAt: new Date(Date.now() - 3_600_000) } });
    await api().post(`/api/blood-bank/${bankId}/appointments/${a.id}/record`).set(staff.auth).send({ outcome: 'DONATED', bagNumber: 'BAG-2', volumeMl: 350, components: ['PRBC', 'FFP'] }).expect(200);
    const don = await prisma.bloodDonation.findFirstOrThrow({ where: { bagNumber: 'BAG-2' } });
    const r = await api().post(`/api/blood-bank/${bankId}/tests/${don.id}`).set(staff.auth).send({ bloodGroup: 'O_NEG', results: { HIV: 'NON_REACTIVE', HBV: 'REACTIVE', HCV: 'NON_REACTIVE', SYPHILIS: 'NON_REACTIVE', MALARIA: 'NON_REACTIVE' } }).expect(200);
    expect(r.body.outcome).toBe('REACTIVE');
    expect(await prisma.bloodUnit.count({ where: { donationId: don.id, status: 'DISCARDED' } })).toBe(2);
    const donor = await prisma.bloodDonor.findUniqueOrThrow({ where: { id: d.id } });
    expect(donor.deferredPermanently).toBe(true);
    expect(donor.availableForAlerts).toBe(false);
    const me = await api().get('/api/blood/donor').set(donorFar.auth).expect(200);
    expect(me.body.donations[0].result).toBe('CONTACT_CENTRE');
    expect(JSON.stringify(me.body)).not.toMatch(/HBV|hepatitis|REACTIVE/i);
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: donorFar.user.id }, orderBy: { createdAt: 'desc' } });
    expect(`${note.title} ${note.body}`).not.toMatch(/hepatitis|HBV|reactive/i);
    await api().post('/api/blood/appointments').set(donorFar.auth).send({ bloodBankId: bankId, startsAt: slotAhead(5, 10) }).expect(403);
    // Detailed results: blood centre staff only, logged; never support.
    await api().get(`/api/blood-bank/${bankId}/tests/${don.id}`).set(support.auth).expect(404);
    const rec = await api().get(`/api/blood-bank/${bankId}/tests/${don.id}`).set(staff.auth).expect(200);
    expect(rec.body.results.results.HBV).toBe('REACTIVE');
    expect(await prisma.auditEvent.count({ where: { action: 'blood.test_record_viewed', entityId: don.id } })).toBe(1);
    const stored = await prisma.bloodDonation.findUniqueOrThrow({ where: { id: don.id } });
    expect(stored.testsCipher).not.toContain('REACTIVE');
  });
});

describe('requests and donor matching', () => {
  let code: string;
  it('encrypts patient details and alerts only compatible donors in the city', async () => {
    await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ acknowledged: false })).expect(400);
    await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ bloodBankId: pendingBankId })).expect(404);
    await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ onBehalfOfOrgId: bankId })).expect(403);
    const r = await api().post('/api/blood/requests').set(requester.auth).send(requestBody()).expect(201);
    code = r.body.code;
    expect(code).toMatch(/^HNW-BR-\d{6}$/);
    const row = await prisma.bloodRequest.findUniqueOrThrow({ where: { code } });
    expect(row.patientCipher).not.toContain('Lata');
    expect(row.patientInitials).toBe('L.S.');
    // B− red cells: O− and B− donors in Pune can help (donorA already donated — next date after needed-by); A+ can't; Mumbai donor isn't alerted.
    const alerted = await prisma.bloodDonorResponse.findMany({ where: { requestId: row.id }, include: { donor: true } });
    expect(alerted.map((x) => x.donor.userId)).toEqual([donorB.user.id]);
    expect(r.body.donorsAlerted).toBe(1);
  });

  it('shows donors anonymous requests and tells only the blood centre who offered', async () => {
    const m = await api().get('/api/blood/matching').set(donorB.auth).expect(200);
    const item = m.body.requests.find((x: { code: string }) => x.code === code);
    expect(item).toBeTruthy();
    expect(JSON.stringify(m.body)).not.toMatch(/Lata|City Hospital|9820012345|Dr Rao/);
    expect((await api().get('/api/blood/matching').set(donorC.auth).expect(200)).body.requests).toHaveLength(0);
    await api().post(`/api/blood/matching/${item.id}`).set(donorC.auth).send({ willing: true }).expect(409);
    await api().post(`/api/blood/matching/${item.id}`).set(donorB.auth).send({ willing: true }).expect(200);
    const mine = await api().get(`/api/blood/requests/${code}`).set(requester.auth).expect(200);
    expect(mine.body.donorsWilling).toBe(1);
    expect(JSON.stringify(mine.body)).not.toContain('Bharat');
    expect(mine.body.patient.name).toBe('Lata Shinde');
    const bank = await api().get(`/api/blood-bank/${bankId}/requests/${code}`).set(staff.auth).expect(200);
    expect(bank.body.willingDonors[0].name).toBe('Bharat Donor');
    expect(bank.body.patient.requisitionRef).toBe('RQ-77');
    const sup = await api().get(`/api/blood-bank/${bankId}/requests/${code}`).set(support.auth).expect(200);
    expect(sup.body.patient).toBeNull();
    expect(sup.body.willingDonors).toEqual([]);
    await api().get(`/api/blood-bank/${otherBankId}/requests/${code}`).set(otherOwner.auth).expect(404);
    await api().get(`/api/blood-bank/${bankId}/requests/${code}`).set(otherOwner.auth).expect(404);
    await api().get(`/api/blood/requests/${code}`).set(donorB.auth).expect(404);
  });

  it('reserves compatible units FEFO (same group first), issues, and limits open requests', async () => {
    await api().post(`/api/blood-bank/${bankId}/requests/${code}`).set(staff.auth).send({ action: 'ISSUE' }).expect(409);
    await api().post(`/api/blood-bank/${bankId}/requests/${code}`).set(staff.auth).send({ action: 'DECLINE' }).expect(400);
    const acc = await api().post(`/api/blood-bank/${bankId}/requests/${code}`).set(staff.auth).send({ action: 'ACCEPT' }).expect(200);
    expect(acc.body.ok).toBe(true);
    const reserved = await prisma.bloodUnit.findMany({ where: { request: { code } }, orderBy: { bloodGroup: 'asc' } });
    // One B− unit and the best O− unit (two O− red cells exist: seeded and donorA's; FEFO picks the sooner one).
    expect(reserved.map((u) => u.bloodGroup).sort()).toEqual(['B_NEG', 'O_NEG']);
    expect((await prisma.bloodRequest.findUniqueOrThrow({ where: { code } })).unitsReserved).toBe(2);
    await api().post(`/api/blood-bank/${bankId}/requests/${code}`).set(staff.auth).send({ action: 'ISSUE' }).expect(200);
    expect(await prisma.bloodUnit.count({ where: { request: { code }, status: 'ISSUED' } })).toBe(2);
    for (let i = 0; i < 3; i++) await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ askDonors: false, bloodGroup: 'AB_POS', component: 'FFP', units: 1 })).expect(201);
    await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ askDonors: false })).expect(409);
  });

  it('gives the last unit to one request when two are accepted at once, and cancelling releases it', async () => {
    await prisma.bloodRequest.updateMany({ where: { requesterId: requester.user.id, status: 'SUBMITTED' }, data: { status: 'CANCELLED' } });
    const last = await unit(bankId, 'AB_NEG', 'CRYO', { daysToExpiry: 2 });
    const r1 = (await api().post('/api/blood/requests').set(requester.auth).send(requestBody({ askDonors: false, bloodGroup: 'AB_NEG', component: 'CRYO', units: 1 })).expect(201)).body.code;
    const r2 = (await api().post('/api/blood/requests').set(donorB.auth).send(requestBody({ askDonors: false, bloodGroup: 'AB_NEG', component: 'CRYO', units: 1 })).expect(201)).body.code;
    const res = await Promise.all([r1, r2].map((c) => api().post(`/api/blood-bank/${bankId}/requests/${c}`).set(staff.auth).send({ action: 'ACCEPT' })));
    expect(res.map((x) => x.status).sort()).toEqual([200, 409]);
    const winner = res[0]!.status === 200 ? { code: r1, user: requester } : { code: r2, user: donorB };
    expect((await prisma.bloodUnit.findUniqueOrThrow({ where: { id: last.id } })).status).toBe('RESERVED');
    await api().post(`/api/blood/requests/${winner.code}/cancel`).set(winner.user.auth).expect(200);
    expect((await prisma.bloodUnit.findUniqueOrThrow({ where: { id: last.id } })).status).toBe('AVAILABLE');
    await api().post(`/api/blood/requests/${winner.code}/cancel`).set(winner.user.auth).expect(409);
  });

  it('expires stale requests and releases their units', async () => {
    const r = (await api().post('/api/blood/requests').set(donorB.auth).send(requestBody({ askDonors: false, bloodGroup: 'B_POS', component: 'PRBC', units: 1 })).expect(201)).body.code;
    await api().post(`/api/blood-bank/${bankId}/requests/${r}`).set(staff.auth).send({ action: 'ACCEPT' }).expect(200);
    await prisma.bloodRequest.update({ where: { code: r }, data: { neededBy: new Date(Date.now() - 2 * DAY) } });
    await api().get(`/api/blood-bank/${bankId}/requests`).set(staff.auth).expect(200);
    expect((await prisma.bloodRequest.findUniqueOrThrow({ where: { code: r } })).status).toBe('EXPIRED');
    expect(await prisma.bloodUnit.count({ where: { request: { code: r } } })).toBe(0);
  });
});

describe('drives, discards, isolation and admin', () => {
  it('publishes a drive only when verified and in the future, fills to capacity and cancels bookings', async () => {
    const startsAt = slotAhead(6, 9);
    const body = { title: 'Office drive', venue: 'Hall A, Test Road', city: 'Pune', startsAt, endsAt: new Date(startsAt.getTime() + 6 * 3_600_000), capacity: 5, campApprovalRef: 'CAMP-1' };
    await api().post(`/api/blood-bank/${bankId}/drives`).set(staff.auth).send(body).expect(403);
    const d = await api().post(`/api/blood-bank/${bankId}/drives`).set(owner.auth).send(body).expect(201);
    expect((await api().get('/api/blood/drives').expect(200)).body).toHaveLength(0);
    await api().post(`/api/blood-bank/${bankId}/drives/${d.body.id}/status`).set(owner.auth).send({ status: 'COMPLETED' }).expect(409);
    await api().post(`/api/blood-bank/${bankId}/drives/${d.body.id}/status`).set(owner.auth).send({ status: 'PUBLISHED' }).expect(200);
    await prisma.bloodDrive.update({ where: { id: d.body.id }, data: { capacity: 1 } });
    await api().post('/api/blood/appointments').set(donorB.auth).send({ driveId: d.body.id, startsAt: new Date(startsAt.getTime() + 3_600_000) }).expect(201);
    await prisma.bloodDonor.update({ where: { userId: donorC.user.id }, data: { screeningUntil: null, screeningOutcome: 'ELIGIBLE' } });
    await api().post('/api/blood/appointments').set(donorC.auth).send({ driveId: d.body.id, startsAt: new Date(startsAt.getTime() + 3_600_000) }).expect(409);
    await api().post('/api/blood/appointments').set(donorC.auth).send({ driveId: d.body.id, startsAt: new Date(startsAt.getTime() - 3_600_000) }).expect(400);
    await api().post(`/api/blood-bank/${bankId}/drives/${d.body.id}/status`).set(owner.auth).send({ status: 'CANCELLED' }).expect(200);
    expect(await prisma.bloodAppointment.count({ where: { driveId: d.body.id, status: 'CANCELLED' } })).toBe(1);
  });

  it('discards only available or untested units, with a reason', async () => {
    const u = await unit(bankId, 'A_POS', 'FFP');
    await api().post(`/api/blood-bank/${bankId}/units/${u.id}/discard`).set(staff.auth).send({ reason: 'x' }).expect(400);
    await api().post(`/api/blood-bank/${bankId}/units/${u.id}/discard`).set(otherOwner.auth).send({ reason: 'Bag leak' }).expect(404);
    await api().post(`/api/blood-bank/${bankId}/units/${u.id}/discard`).set(staff.auth).send({ reason: 'Bag leak' }).expect(200);
    await api().post(`/api/blood-bank/${bankId}/units/${u.id}/discard`).set(staff.auth).send({ reason: 'Bag leak' }).expect(409);
  });

  it('keeps members out of blood centre tools and gives admins a licence view', async () => {
    await api().get(`/api/blood-bank/${bankId}/overview`).set(requester.auth).expect(404);
    const ov = await api().get(`/api/blood-bank/${bankId}/overview`).set(staff.auth).expect(200);
    expect(ov.body.licences.ok).toBe(true);
    await api().put(`/api/blood-bank/${bankId}/profile`).set(staff.auth).send({ category: 'PRIVATE', open24x7: false, hours: null, helpline: null, componentSeparation: true, apheresis: false, slotMinutes: 30, donorsPerSlot: 2, openHour: 9, closeHour: 17, processingChargesPaise: { PRBC: 145000 } }).expect(403);
    await api().put(`/api/blood-bank/${bankId}/profile`).set(owner.auth).send({ category: 'PRIVATE', open24x7: false, hours: null, helpline: null, componentSeparation: true, apheresis: false, slotMinutes: 30, donorsPerSlot: 2, openHour: 9, closeHour: 8, processingChargesPaise: {} }).expect(400);
    await api().get('/api/admin/blood-banks').set(requester.auth).expect(403);
    const adm = await api().get('/api/admin/blood-banks').set(support.auth).expect(200);
    const pending = adm.body.banks.find((b: { id: string }) => b.id === pendingBankId);
    expect(pending.licences.ok).toBe(false);
    await api().post('/api/admin/blood-banks/expire-due').set(support.auth).expect(403);
    await api().post('/api/admin/blood-banks/expire-due').set(admin.auth).expect(200);
  });
});
