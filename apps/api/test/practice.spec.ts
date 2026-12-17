import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { encryptJson } from '../src/common/crypto';
import { ACCOUNTS } from '../src/finance/ledger.service';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
const DAY = 86_400_000;
let k = 0;
const idem = () => `pr-${Date.now()}-${++k}`;

let owner: U, admin: U, staff: U, viewer: U, outsider: U, newcomer: U, support: U, doctor: U, otherDoctor: U, patient: U, otherPatient: U;
let orgId: string, professionalId: string, deptId: string;

/** A completed OPD visit with the test doctor, `daysAgo` days ago. */
async function visit(userId: string, daysAgo: number, status: 'COMPLETED' | 'BOOKED' = 'COMPLETED') {
  const start = new Date(Date.now() - daysAgo * DAY);
  const session = await prisma.opdSession.create({ data: { orgId, departmentId: deptId, professionalId, startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), slotMinutes: 15, feePaise: 50000, createdByUserId: owner.user.id } });
  const slot = await prisma.opdSlot.create({ data: { sessionId: session.id, startsAt: start, endsAt: new Date(start.getTime() + 900_000), capacity: 1, booked: 1 } });
  return prisma.appointment.create({
    data: {
      code: `OPD-T-${++k}`, orgId, departmentId: deptId, professionalId, slotId: slot.id, userId, status, patientCipher: encryptJson({ patientName: 'Meera Nair', reason: 'Fatigue' }), feePaise: 50000,
      checkInToken: `tok-${k}-${Date.now()}`, idempotencyKey: idem(), completedAt: status === 'COMPLETED' ? new Date(start.getTime() + 1_800_000) : null,
    },
  });
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'Hospital Owner' });
  orgId = (await makeVerifiedOrg(owner.user.id, 'HOSPITAL', { name: 'Practice Test Hospital', city: 'Pune' })).id;
  admin = await makeUser(app, { name: 'Hospital Admin' });
  staff = await makeUser(app, { name: 'Front Desk' });
  viewer = await makeUser(app, { name: 'Auditor' });
  await addMember(orgId, admin.user.id, 'ADMIN');
  await addMember(orgId, staff.user.id, 'STAFF');
  await addMember(orgId, viewer.user.id, 'VIEWER');
  outsider = await makeUser(app);
  newcomer = await makeUser(app, { name: 'New Nurse' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  doctor = await makeUser(app, { name: 'Dr Leela Menon' });
  await addMember(orgId, doctor.user.id, 'STAFF');
  const pro = await makeProfessional(orgId, 'PHYSICIAN');
  professionalId = (await prisma.professional.update({ where: { id: pro.id }, data: { userId: doctor.user.id, fullName: 'Dr Leela Menon', specialty: 'General medicine' } })).id;
  otherDoctor = await makeUser(app, { name: 'Dr Other' });
  const other = await makeProfessional(orgId, 'PHYSICIAN');
  await prisma.professional.update({ where: { id: other.id }, data: { userId: otherDoctor.user.id } });
  deptId = (await prisma.department.create({ data: { orgId, specialty: 'GENERAL_MEDICINE', name: 'General Medicine' } })).id;
  patient = await makeUser(app, { name: 'Meera Nair' });
  otherPatient = await makeUser(app);
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('hospital profile and staff roles', () => {
  it('lets admins edit contact details but not staff or outsiders', async () => {
    const body = { description: 'A sample hospital.', contactEmail: 'desk@example.com', contactPhone: '+91 20 4000 1000', addressLine: '12 Hospital Road' };
    await api().patch(`/api/orgs/${orgId}/profile`).set(staff.auth).send(body).expect(403);
    await api().patch(`/api/orgs/${orgId}/profile`).set(outsider.auth).send(body).expect(404);
    await api().patch(`/api/orgs/${orgId}/profile`).set(admin.auth).send({ ...body, contactEmail: 'nope' }).expect(400);
    const r = (await api().patch(`/api/orgs/${orgId}/profile`).set(admin.auth).send({ ...body, legalName: 'Changed' }).expect(200)).body;
    expect(r.contactEmail).toBe('desk@example.com');
    expect(r.legalName).not.toBe('Changed');
    expect(await prisma.auditEvent.count({ where: { action: 'org.profile_updated', orgId } })).toBe(1);
  });

  it('lets owners manage everyone and admins only staff and viewers', async () => {
    const list = (await api().get(`/api/orgs/${orgId}/staff`).set(admin.auth).expect(200)).body;
    expect(list.myRole).toBe('ADMIN');
    expect(list.members.length).toBe(5);
    await api().get(`/api/orgs/${orgId}/staff`).set(staff.auth).expect(403);
    await api().get(`/api/orgs/${orgId}/staff`).set(support.auth).expect(200); // HNW support may look

    await api().post(`/api/orgs/${orgId}/staff`).set(admin.auth).send({ email: newcomer.user.email, role: 'ADMIN' }).expect(403);
    await api().post(`/api/orgs/${orgId}/staff`).set(admin.auth).send({ email: 'nobody@example.com', role: 'STAFF' }).expect(400);
    const added = (await api().post(`/api/orgs/${orgId}/staff`).set(admin.auth).send({ email: newcomer.user.email.toUpperCase(), role: 'STAFF' }).expect(201)).body;
    await api().post(`/api/orgs/${orgId}/staff`).set(admin.auth).send({ email: newcomer.user.email, role: 'VIEWER' }).expect(409);
    expect(await prisma.notification.count({ where: { userId: newcomer.user.id } })).toBe(1);

    // Membership changes apply on the next request: the newcomer can open the org at once.
    await api().get(`/api/orgs/${orgId}`).set(newcomer.auth).expect(200);
    await api().patch(`/api/orgs/${orgId}/staff/${added.id}`).set(admin.auth).send({ role: 'ADMIN' }).expect(403);
    await api().patch(`/api/orgs/${orgId}/staff/${added.id}`).set(admin.auth).send({ role: 'VIEWER' }).expect(200);
    await api().patch(`/api/orgs/${orgId}/staff/${added.id}`).set(owner.auth).send({ role: 'ADMIN' }).expect(200);
    const adminRow = list.members.find((m: { email: string }) => m.email === admin.user.email);
    await api().patch(`/api/orgs/${orgId}/staff/${adminRow.id}`).set(admin.auth).send({ role: 'STAFF' }).expect(400); // own role
    await api().delete(`/api/orgs/${orgId}/staff/${added.id}`).set(owner.auth).expect(200);
    await api().get(`/api/orgs/${orgId}`).set(newcomer.auth).expect(404);
    expect(await prisma.auditEvent.count({ where: { orgId, action: { in: ['org.staff_added', 'org.staff_role_changed', 'org.staff_removed'] } } })).toBe(4);
  });

  it('never leaves an organisation without an owner', async () => {
    const coOwner = await makeUser(app, { name: 'Co Owner' });
    const m = await addMember(orgId, coOwner.user.id, 'OWNER');
    const ownerRow = await prisma.orgMembership.findFirstOrThrow({ where: { orgId, userId: owner.user.id } });
    // Two owners demote each other at the same moment: only one can succeed.
    const res = await Promise.all([
      api().patch(`/api/orgs/${orgId}/staff/${ownerRow.id}`).set(coOwner.auth).send({ role: 'ADMIN' }),
      api().patch(`/api/orgs/${orgId}/staff/${m.id}`).set(owner.auth).send({ role: 'ADMIN' }),
    ]);
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    expect([400, 403]).toContain(res.find((r) => r.status !== 200)!.status);
    expect(await prisma.orgMembership.count({ where: { orgId, role: 'OWNER' } })).toBe(1);
    // restore
    await prisma.orgMembership.updateMany({ where: { orgId, userId: { in: [owner.user.id, coOwner.user.id] } }, data: { role: 'OWNER' } });
    await prisma.orgMembership.delete({ where: { id: m.id } });
  });
});

describe('patient access log and billing', () => {
  it('shows who looked at patient details, with references but no patient names', async () => {
    const a = await visit(patient.user.id, 1);
    // The doctor writes and re-opens the visit summary; both are logged against the hospital.
    await prisma.auditEvent.createMany({ data: [
      { actorUserId: doctor.user.id, action: 'opd.summary_viewed', entityType: 'Appointment', entityId: a.id, orgId },
      { actorUserId: doctor.user.id, action: 'auth.login', entityType: 'User', entityId: doctor.user.id, orgId },
      // An old-style entry written when the patient read their own booking: must never surface.
      { actorUserId: patient.user.id, action: 'patient_info.read', entityType: 'Appointment', entityId: a.id, orgId },
    ] });
    const log = (await api().get(`/api/orgs/${orgId}/patient-access?days=7`).set(admin.auth).expect(200)).body;
    const ev = log.events.find((e: { ref: string }) => e.ref === a.code);
    expect(ev).toBeTruthy();
    expect(ev.by.name).toBe('Dr Leela Menon');
    expect(JSON.stringify(log)).not.toContain('Meera Nair');
    expect(log.people.some((p: { id: string }) => p.id === patient.user.id)).toBe(false);
    expect(log.events.some((e: { action: string }) => e.action === 'auth.login')).toBe(false);
    expect(log.people.find((p: { name: string }) => p.name === 'Dr Leela Menon').count).toBeGreaterThanOrEqual(1);
    await api().get(`/api/orgs/${orgId}/patient-access`).set(staff.auth).expect(403);
    await api().get(`/api/orgs/${orgId}/patient-access`).set(outsider.auth).expect(404);
  });

  it('builds a monthly statement from the ledger and lists desk-paid OPD fees separately', async () => {
    await prisma.ledgerTransaction.create({ data: { kind: 'TELE_FEE_COLLECTED', memo: 't', entries: { create: [{ account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: 30000 }, { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId, creditPaise: 30000 }] } } });
    await prisma.ledgerTransaction.create({ data: { kind: 'TELE_SETTLED', memo: 't', entries: { create: [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId, debitPaise: 30000 }, { account: ACCOUNTS.PROVIDER_PAYABLE, orgId, creditPaise: 26460 }, { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: 3000 }, { account: ACCOUNTS.GST_OUTPUT, creditPaise: 540 }] } } });
    const b = (await api().get(`/api/orgs/${orgId}/billing`).set(admin.auth).expect(200)).body;
    const now = b.months[b.months.length - 1];
    expect(b.months).toHaveLength(6);
    expect(now.collected).toBe(30000);
    expect(now.earned).toBe(26460);
    expect(now.commission).toBe(3540);
    expect(now.opd.visits).toBeGreaterThanOrEqual(1);
    expect(now.opd.paidAtDesk).toBe(50000 * now.opd.visits);
    expect(b.balances.payablePaise).toBe(26460);
    expect(b.byService.telemedicine.collected).toBe(30000);
    await api().get(`/api/orgs/${orgId}/billing`).set(staff.auth).expect(403);
  });
});

describe('doctor self-service', () => {
  it('shows the doctor their own verification and lets them edit only their public profile', async () => {
    const me = (await api().get('/api/doctor/me').set(doctor.auth).expect(200)).body;
    expect(me.professional.fullName).toBe('Dr Leela Menon');
    expect(me.check.ok).toBe(true);
    expect(me.credentials.length).toBeGreaterThan(0);
    await api().get('/api/doctor/me').set(patient.auth).expect(404);
    const r = (await api().patch('/api/doctor/me/profile').set(doctor.auth).send({ bio: 'Family physician.', qualifications: 'MBBS, MD', languages: ['English', 'Malayalam', 'English'], yearsExperience: 12, registrationNumber: 'HACK' }).expect(200)).body;
    expect(r.languages).toEqual(['English', 'Malayalam']);
    expect(r.registrationNumber).not.toBe('HACK');
  });

  it('builds a calendar from OPD sessions and analytics without prescribing or referral counts', async () => {
    const start = new Date(Date.now() + 2 * DAY);
    await prisma.opdSession.create({ data: { orgId, departmentId: deptId, professionalId, startsAt: start, endsAt: new Date(start.getTime() + 3 * 3_600_000), slotMinutes: 15, feePaise: 50000, createdByUserId: owner.user.id } });
    const cal = (await api().get('/api/doctor/calendar?days=7').set(doctor.auth).expect(200)).body;
    expect(cal.events.some((e: { type: string }) => e.type === 'OPD')).toBe(true);
    const an = (await api().get('/api/doctor/analytics').set(doctor.auth).expect(200)).body;
    expect(an.months).toHaveLength(6);
    expect(an.totals.opdSeen).toBeGreaterThanOrEqual(1);
    const text = JSON.stringify(an).toLowerCase();
    expect(text).not.toContain('prescri');
    expect(text).not.toContain('referral');
    expect(text).not.toContain('testorder');
  });
});

describe('doctor-ordered tests', () => {
  it('lets only the treating doctor order tests, within a week, and scans need a reason', async () => {
    const a = await visit(patient.user.id, 2);
    const old = await visit(patient.user.id, 10);
    const upcoming = await visit(patient.user.id, -1, 'BOOKED');
    const items = [{ name: 'HbA1c', category: 'PATHOLOGY' }];
    await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(otherDoctor.auth).send({ items }).expect(404);
    await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(staff.auth).send({ items }).expect(404);
    await api().post(`/api/doctor/visits/opd/${old.id}/test-orders`).set(doctor.auth).send({ items }).expect(400);
    await api().post(`/api/doctor/visits/opd/${upcoming.id}/test-orders`).set(doctor.auth).send({ items }).expect(400);
    await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(doctor.auth).send({ items: [{ name: 'MRI knee', category: 'IMAGING', modality: 'MRI' }] }).expect(400);
    const o = (await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(doctor.auth).send({ items: [...items, { name: 'MRI knee', category: 'IMAGING', modality: 'MRI' }], clinicalReason: 'Knee locking after a fall, suspected meniscal tear', urgency: 'SOON' }).expect(201)).body;
    expect(o.code).toMatch(/^HNW-TO-\d{6}$/);
    expect(o.imaging).toBe(true);
    expect(o.items).toHaveLength(2);
    const row = await prisma.testOrder.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.cipher).not.toContain('MRI'); // encrypted at rest
    expect(await prisma.notification.count({ where: { userId: patient.user.id, title: 'Your doctor ordered tests' } })).toBe(1);

    const mine = (await api().get('/api/member/test-orders').set(patient.auth).expect(200)).body;
    expect(mine[0].doctor.name).toBe('Dr Leela Menon');
    expect(mine[0]).not.toHaveProperty('lab'); // the order never names a lab
    await api().get(`/api/member/test-orders/${o.id}`).set(otherPatient.auth).expect(404);
    expect((await api().get(`/api/doctor/visits/opd/${a.id}/test-orders`).set(doctor.auth).expect(200)).body).toHaveLength(1);
    expect((await api().get('/api/doctor/test-orders').set(otherDoctor.auth).expect(200)).body).toHaveLength(0);
  });

  it('is accepted by any lab as the doctor’s order for a scan, until cancelled or expired', async () => {
    const labOwner = await makeUser(app);
    const labId = (await makeVerifiedOrg(labOwner.user.id, 'DIAGNOSTIC_LAB', { name: 'Any Lab' })).id;
    const mri = (await api().post(`/api/orgs/${labId}/lab/tests`).set(labOwner.auth).send({ code: 'MRI-K', name: 'MRI knee', category: 'IMAGING', modality: 'MRI', sampleType: 'NONE', homeCollection: false, turnaroundHours: 48, pricePaise: 600000 }).expect(201)).body;
    const slot = async () => (await prisma.labSlot.create({ data: { orgId: labId, kind: 'IMAGING', startsAt: new Date(Date.now() + 48 * 3_600_000), endsAt: new Date(Date.now() + 49 * 3_600_000), capacity: 3 } })).id;
    const book = (u: U, rxCode?: string) => api().post('/api/diagnostics/bookings').set(u.auth).send({ labId, testIds: [mri.id], slotId: undefined, patientName: 'Meera Nair', patientAge: 40, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), ...(rxCode ? { rxCode } : {}) });
    const order = (await api().get('/api/member/test-orders').set(patient.auth).expect(200)).body[0];

    const s1 = await slot();
    const noRx = await book(patient).send({ slotId: s1 });
    expect(noRx.body.code).toBe('RX_REQUIRED');
    const stolen = await api().post('/api/diagnostics/bookings').set(otherPatient.auth).send({ labId, testIds: [mri.id], slotId: s1, patientName: 'X Y', patientAge: 40, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), rxCode: order.code });
    expect(stolen.status).toBe(400);
    const ok = await api().post('/api/diagnostics/bookings').set(patient.auth).send({ labId, testIds: [mri.id], slotId: s1, patientName: 'Meera Nair', patientAge: 40, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), rxCode: order.code.toLowerCase() });
    expect(ok.status).toBe(201);
    const lb = (await api().get(`/api/diagnostics/bookings/${ok.body.id}`).set(labOwner.auth).expect(200)).body;
    expect(JSON.stringify(lb)).toContain('Dr Leela Menon');

    await api().post(`/api/doctor/test-orders/${order.id}/cancel`).set(otherDoctor.auth).send({ reason: 'not mine' }).expect(404);
    await api().post(`/api/doctor/test-orders/${order.id}/cancel`).set(doctor.auth).send({ reason: 'Ordered for the wrong knee' }).expect(200);
    const again = await api().post('/api/diagnostics/bookings').set(patient.auth).send({ labId, testIds: [mri.id], slotId: await slot(), patientName: 'Meera Nair', patientAge: 40, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), rxCode: order.code });
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/cancelled/);
    expect((await api().get(`/api/member/test-orders/${order.id}`).set(patient.auth).expect(200)).body.status).toBe('CANCELLED');

    // An expired order is refused too.
    const a = await visit(patient.user.id, 1);
    const fresh = (await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(doctor.auth).send({ items: [{ name: 'MRI knee', category: 'IMAGING', modality: 'MRI' }], clinicalReason: 'Persistent knee pain after a fall' }).expect(201)).body;
    await prisma.testOrder.update({ where: { id: fresh.id }, data: { validUntil: new Date(Date.now() - 1000) } });
    const late = await api().post('/api/diagnostics/bookings').set(patient.auth).send({ labId, testIds: [mri.id], slotId: await slot(), patientName: 'Meera Nair', patientAge: 40, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: idem(), rxCode: fresh.code });
    expect(late.status).toBe(400);
    expect((await api().get(`/api/member/test-orders/${fresh.id}`).set(patient.auth).expect(200)).body.status).toBe('EXPIRED');
  });

  it('stops a doctor with lapsed credentials from ordering', async () => {
    const a = await visit(patient.user.id, 1);
    await prisma.credential.updateMany({ where: { professionalId }, data: { expiresAt: new Date(Date.now() - DAY) } });
    const r = await api().post(`/api/doctor/visits/opd/${a.id}/test-orders`).set(doctor.auth).send({ items: [{ name: 'CBC', category: 'PATHOLOGY' }] });
    expect(r.status).toBe(403);
    const me = (await api().get('/api/doctor/me').set(doctor.auth).expect(200)).body;
    expect(me.check.ok).toBe(false);
    expect(me.credentials.every((c: { expired: boolean }) => c.expired)).toBe(true);
    await prisma.credential.updateMany({ where: { professionalId }, data: { expiresAt: new Date(Date.now() + 365 * DAY) } });
  });
});
