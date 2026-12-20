import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { encryptJson } from '../src/common/crypto';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let owner: U, staff: U, viewer: U, otherOwner: U, member: U, member2: U, support: U;
let hospitalId: string, otherHospitalId: string, doctorId: string, lapsedDoctorId: string, insurerOrgId: string, policyId: string;
const DAY = 86_400_000;
const today = () => new Date(Date.now() + 2 * 3_600_000).toISOString();

const REQ = (over: Record<string, unknown> = {}) => ({ hospitalOrgId: hospitalId, patientName: 'Asha Kulkarni', patientAge: 52, patientSex: 'FEMALE', reason: 'Planned knee replacement advised by orthopaedic surgeon', plannedFor: today(), paymentMode: 'SELF_PAY', notEmergency: true, consent: true, ...over });
const SUMMARY = () => ({ signingProfessionalId: doctorId, admissionDiagnosis: 'Osteoarthritis of the right knee', finalDiagnosis: 'Osteoarthritis right knee — post total knee replacement', procedures: 'Right total knee replacement', hospitalCourse: 'Surgery uneventful. Mobilised on day 1 with walker.', conditionAtDischarge: 'Stable, walking with support', medicines: [{ name: 'Paracetamol 650', dose: '1 tablet', frequency: 'three times a day', days: 5 }], followUp: 'Orthopaedic OPD after 10 days', instructions: 'Keep the wound dry; physiotherapy twice a day', warningSigns: 'Fever, wound discharge, calf pain or swelling' });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  [owner, staff, viewer, otherOwner, member, member2] = [await makeUser(app), await makeUser(app), await makeUser(app), await makeUser(app), await makeUser(app, { name: 'Asha Kulkarni' }), await makeUser(app)];
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  hospitalId = (await makeVerifiedOrg(owner.user.id, 'HOSPITAL', { name: 'Test Hospital' })).id;
  await addMember(hospitalId, staff.user.id, 'STAFF');
  await addMember(hospitalId, viewer.user.id, 'VIEWER');
  otherHospitalId = (await makeVerifiedOrg(otherOwner.user.id, 'HOSPITAL', { name: 'Other Hospital' })).id;
  doctorId = (await makeProfessional(hospitalId, 'SURGEON')).id;
  const lapsed = await makeProfessional(hospitalId, 'PHYSICIAN');
  lapsedDoctorId = lapsed.id;
  await prisma.credential.updateMany({ where: { professionalId: lapsed.id }, data: { expiresAt: new Date(Date.now() - DAY) } });
  insurerOrgId = (await makeVerifiedOrg((await makeUser(app)).user.id, 'FINANCIAL_PARTNER', { name: 'Test Insurer' })).id;
  policyId = (await prisma.insurancePolicy.create({ data: { userId: member.user.id, orgId: insurerOrgId, source: 'HNW', kind: 'HEALTH', status: 'ACTIVE', cipher: encryptJson({ insurerName: 'Test Insurer', policyNumber: 'HLT000012345', planName: 'Family Floater', sumInsuredPaise: 50_000_000 }), startDate: new Date(Date.now() - 100 * DAY), endDate: new Date(Date.now() + 200 * DAY) } })).id;
});
afterAll(async () => { await app.close(); });

describe('admission requests', () => {
  let id: string;
  it('needs the not-an-emergency confirmation, consent and a sensible date', async () => {
    await api().post('/api/admissions').set(member.auth).send(REQ({ notEmergency: false })).expect(400);
    await api().post('/api/admissions').set(member.auth).send(REQ({ consent: false })).expect(400);
    await api().post('/api/admissions').set(member.auth).send(REQ({ plannedFor: new Date(Date.now() - 3 * DAY).toISOString() })).expect(400);
    await api().post('/api/admissions').set(member.auth).send(REQ({ plannedFor: new Date(Date.now() + 120 * DAY).toISOString() })).expect(400);
    await api().post('/api/admissions').set(member.auth).send(REQ({ patientAge: 12 })).expect(400);
    await api().post('/api/admissions').set(member.auth).send(REQ({ policyId: 'nope', paymentMode: 'CASHLESS' })).expect(400);
  });
  it('creates an encrypted request the hospital sees', async () => {
    const r = await api().post('/api/admissions').set(member.auth).send(REQ({ paymentMode: 'CASHLESS', policyId })).expect(201);
    id = r.body.id;
    expect(r.body).toMatchObject({ status: 'REQUESTED', paymentMode: 'CASHLESS' });
    expect(r.body.insurance).toMatchObject({ insurerName: 'Test Insurer', policyLast4: '2345', onHnw: true });
    const row = await prisma.admission.findUniqueOrThrow({ where: { id } });
    expect(row.patientCipher).not.toContain('Asha');
    const list = await api().get(`/api/orgs/${hospitalId}/admissions?status=OPEN`).set(viewer.auth).expect(200);
    expect(list.body.admissions.map((a: { id: string }) => a.id)).toContain(id);
  });
  it('keeps the stay private to the member and the hospital', async () => {
    await api().get(`/api/admissions/${id}`).set(member2.auth).expect(404);
    await api().get(`/api/admissions/${id}`).set(otherOwner.auth).expect(404);
    await api().get(`/api/admissions/${id}`).set(support.auth).expect(404);
    await api().get(`/api/orgs/${hospitalId}/admissions`).set(otherOwner.auth).expect(404);
    const h = await api().get(`/api/admissions/${id}`).set(staff.auth).expect(200);
    expect(h.body.viewer).toBe('HOSPITAL');
    expect(h.body.patient.patientName).toBe('Asha Kulkarni');
    expect(await prisma.auditEvent.count({ where: { action: 'admission.viewed', entityId: id, actorUserId: staff.user.id } })).toBe(1);
  });
  it('only lets staff accept, and each side ticks its own checklist', async () => {
    await api().post(`/api/admissions/${id}/accept`).set(viewer.auth).send({ plannedFor: today(), instructions: 'Nil by mouth from midnight' }).expect(403);
    await api().post(`/api/admissions/${id}/hospital-checklist`).set(staff.auth).send({ key: 'CONSENT_FORMS', done: true }).expect(409);
    const a = await api().post(`/api/admissions/${id}/accept`).set(staff.auth).send({ plannedFor: today(), instructions: 'Nil by mouth from midnight. Report at 7 am.', estimatePaise: 25_000_000 }).expect(201);
    expect(a.body.status).toBe('PRE_ADMISSION');
    await api().post(`/api/admissions/${id}/checklist`).set(member.auth).send({ key: 'CONSENT_FORMS', done: true }).expect(400);
    const m = await api().post(`/api/admissions/${id}/checklist`).set(member.auth).send({ key: 'ID_PROOF', done: true }).expect(201);
    expect(m.body.checklist.find((c: { key: string }) => c.key === 'ID_PROOF').done).toBe(true);
    await api().post(`/api/admissions/${id}/hospital-checklist`).set(staff.auth).send({ key: 'PREAUTH', done: true }).expect(400);
  });
  it('won’t admit until consent forms and the insurer’s decision are in, or with a lapsed doctor', async () => {
    await api().post(`/api/admissions/${id}/admit`).set(staff.auth).send({ ward: 'Ortho-2 / Bed 14', admittingProfessionalId: lapsedDoctorId }).expect(400);
    const blocked = await api().post(`/api/admissions/${id}/admit`).set(staff.auth).send({ ward: 'Ortho-2 / Bed 14', admittingProfessionalId: doctorId }).expect(409);
    expect(blocked.body.message).toMatch(/consent signed.*pre-authorisation/i);
    await api().post(`/api/admissions/${id}/hospital-checklist`).set(staff.auth).send({ key: 'CONSENT_FORMS', done: true }).expect(201);
    await api().post(`/api/admissions/${id}/preauth`).set(staff.auth).send({ status: 'APPROVED', approvedPaise: 15_000_000 }).expect(409);
    await api().post(`/api/admissions/${id}/preauth`).set(staff.auth).send({ status: 'REQUESTED' }).expect(201);
    await api().post(`/api/admissions/${id}/preauth`).set(staff.auth).send({ status: 'APPROVED' }).expect(400);
    const p = await api().post(`/api/admissions/${id}/preauth`).set(staff.auth).send({ status: 'APPROVED', approvedPaise: 15_000_000, note: 'TPA letter 991' }).expect(201);
    expect(p.body.insurance.preauth).toMatchObject({ status: 'APPROVED', approvedPaise: 15_000_000 });
    await api().post(`/api/admissions/${id}/payment-mode`).set(member.auth).send({ paymentMode: 'CASHLESS', policyId }).expect(201);
    const ad = await api().post(`/api/admissions/${id}/admit`).set(staff.auth).send({ ward: 'Ortho-2 / Bed 14', admittingProfessionalId: doctorId }).expect(201);
    expect(ad.body).toMatchObject({ status: 'ADMITTED', ward: 'Ortho-2 / Bed 14' });
    await api().post(`/api/admissions/${id}/cancel`).set(member.auth).send({ reason: 'x x x' }).expect(409);
    await api().post(`/api/admissions/${id}/payment-mode`).set(member.auth).send({ paymentMode: 'SELF_PAY' }).expect(409);
  });
  it('lets the member file the cashless claim with an insurer on HNW, once', async () => {
    await api().post(`/api/admissions/${id}/claim`).set(member.auth).send({ consent: false }).expect(400);
    const c = await api().post(`/api/admissions/${id}/claim`).set(member.auth).send({ consent: true }).expect(201);
    expect(c.body.insurance.claim).toMatchObject({ type: 'CASHLESS', status: 'INTIMATED' });
    await api().post(`/api/admissions/${id}/claim`).set(member.auth).send({ consent: true }).expect(409);
  });
  it('bills, discharges with a signed summary saved to the vault, and settles', async () => {
    await api().post(`/api/admissions/${id}/bill/items`).set(staff.auth).send({ category: 'ROOM', description: 'Private room', quantity: 3, unitPaise: 600_000, taxBps: 700 }).expect(400);
    await api().post(`/api/admissions/${id}/bill/items`).set(staff.auth).send({ category: 'ROOM', description: 'Private room (per day)', quantity: 3, unitPaise: 600_000, taxBps: 500 }).expect(201);
    await api().post(`/api/admissions/${id}/bill/items`).set(staff.auth).send({ category: 'OT', description: 'Operation theatre charges', quantity: 1, unitPaise: 8_000_000, taxBps: 0 }).expect(201);
    const wrong = await api().post(`/api/admissions/${id}/bill/items`).set(staff.auth).send({ category: 'OTHER', description: 'Entered by mistake', quantity: 1, unitPaise: 99_900, taxBps: 0 }).expect(201);
    const wrongId = wrong.body.bill.items.find((i: { description: string }) => i.description === 'Entered by mistake').id;
    await api().delete(`/api/admissions/${id}/bill/items/${wrongId}`).set(staff.auth).expect(200);
    await api().post(`/api/admissions/${id}/bill/payments`).set(staff.auth).send({ source: 'PATIENT', method: 'UPI', amountPaise: 1_000_000, reference: 'DEPOSIT-1' }).expect(201);
    await api().post(`/api/admissions/${id}/bill/finalise`).set(staff.auth).expect(409);
    await api().post(`/api/admissions/${id}/discharge`).set(staff.auth).send({ ...SUMMARY(), signingProfessionalId: lapsedDoctorId }).expect(400);
    const d = await api().post(`/api/admissions/${id}/discharge`).set(staff.auth).send(SUMMARY()).expect(201);
    expect(d.body.status).toBe('DISCHARGED');
    expect(d.body.discharge).toMatchObject({ finalDiagnosis: expect.stringMatching(/knee replacement/), signedBy: expect.stringMatching(/^Dr Test/) });
    const row = await prisma.admission.findUniqueOrThrow({ where: { id } });
    expect(row.dischargeCipher).not.toContain('knee');
    const rec = await prisma.medicalRecord.findUniqueOrThrow({ where: { id: row.medicalRecordId! } });
    expect(rec).toMatchObject({ userId: member.user.id, kind: 'DISCHARGE_SUMMARY', source: 'HNW_HOSPITAL' });
    const fin = await api().post(`/api/admissions/${id}/bill/finalise`).set(staff.auth).expect(201);
    // 18,90,000 room (incl. 5%) + 80,00,000 OT = 98,90,000 paise; insurer approved 1,50,00,000 covers it all
    expect(fin.body.bill.totals.totalPaise).toBe(9_890_000);
    expect(fin.body.bill.balance).toMatchObject({ paidByPatientPaise: 1_000_000, insurerPendingPaise: 8_890_000, patientDuePaise: 0 });
    await api().post(`/api/admissions/${id}/bill/items`).set(staff.auth).send({ category: 'OTHER', description: 'Late charge', quantity: 1, unitPaise: 100, taxBps: 0 }).expect(409);
    await api().post(`/api/admissions/${id}/bill/payments`).set(staff.auth).send({ source: 'INSURER', method: 'UPI', amountPaise: 8_890_000 }).expect(400);
    await api().post(`/api/admissions/${id}/bill/payments`).set(staff.auth).send({ source: 'INSURER', method: 'INSURER_SETTLEMENT', amountPaise: 9_000_000 }).expect(400);
    const done = await api().post(`/api/admissions/${id}/bill/payments`).set(staff.auth).send({ source: 'INSURER', method: 'INSURER_SETTLEMENT', amountPaise: 8_890_000, reference: 'TPA-SETTLE-1' }).expect(201);
    expect(done.body.status).toBe('CLOSED');
    const mine = await api().get('/api/admissions/mine').set(member.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ id, status: 'CLOSED', patientDuePaise: 0, finalised: true });
    const log = await api().get(`/api/orgs/${hospitalId}/patient-access?days=1`).set(owner.auth).expect(200);
    expect(log.body.events.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['admission.viewed', 'admission.discharge_written']));
  });
});

describe('declines, cancellations and limits', () => {
  it('lets the hospital decline with a reason and the member cancel before admission', async () => {
    const a = await api().post('/api/admissions').set(member2.auth).send(REQ({ patientName: 'Ravi', patientAge: 40, patientSex: 'MALE' })).expect(201);
    await api().post(`/api/admissions/${a.body.id}/decline`).set(staff.auth).send({ reason: 'no' }).expect(400);
    const d = await api().post(`/api/admissions/${a.body.id}/decline`).set(staff.auth).send({ reason: 'No orthopaedic surgeon available that week' }).expect(201);
    expect(d.body).toMatchObject({ status: 'DECLINED', declineReason: expect.stringMatching(/surgeon/) });
    const b = await api().post('/api/admissions').set(member2.auth).send(REQ({ patientName: 'Ravi', patientAge: 40, patientSex: 'MALE' })).expect(201);
    const c = await api().post(`/api/admissions/${b.body.id}/cancel`).set(member2.auth).send({ reason: 'Surgery postponed' }).expect(201);
    expect(c.body.status).toBe('CANCELLED');
  });
  it('caps open stays at three and blocks account deactivation while one is open', async () => {
    for (let i = 0; i < 3; i++) await api().post('/api/admissions').set(member2.auth).send(REQ({ patientName: `Ravi ${i}`, patientAge: 40, patientSex: 'MALE' })).expect(201);
    await api().post('/api/admissions').set(member2.auth).send(REQ({ patientName: 'Ravi 4', patientAge: 40, patientSex: 'MALE' })).expect(409);
    const chk = await api().get('/api/me/deactivation').set(member2.auth).expect(200);
    expect(chk.body.blockers.join(' ')).toMatch(/hospital stays? not yet closed/);
  });
});

describe('hospital dashboard and analytics', () => {
  it('adds OPD and inpatient counts for hospitals, without patient data', async () => {
    const d = await api().get(`/api/orgs/${hospitalId}/dashboard`).set(staff.auth).expect(200);
    expect(d.body.care.opdToday).toMatchObject({ booked: expect.any(Number), waiting: expect.any(Number) });
    expect(d.body.care.stays).toMatchObject({ requested: expect.any(Number), inHospital: expect.any(Number) });
    expect(JSON.stringify(d.body.care)).not.toContain('Asha');
    const a = await api().get(`/api/orgs/${hospitalId}/analytics`).set(viewer.auth).expect(200);
    expect(a.body.care.byMonth).toHaveLength(6);
    expect(a.body.care.byMonth.reduce((t: number, m: { admissions: number }) => t + m.admissions, 0)).toBeGreaterThan(0);
    expect([403, 404]).toContain((await api().get(`/api/orgs/${hospitalId}/analytics`).set(otherOwner.auth)).status);
  });
});

describe('lab equipment capacity', () => {
  it('reports slot use by type and is staff-only', async () => {
    const lab = await makeVerifiedOrg(otherOwner.user.id, 'DIAGNOSTIC_LAB', { name: 'Cap Lab' });
    const start = new Date(Date.now() - 2 * DAY);
    await prisma.labSlot.create({ data: { orgId: lab.id, kind: 'LAB_VISIT', startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), capacity: 10, booked: 7 } });
    const r = await api().get(`/api/orgs/${lab.id}/lab/capacity`).set(otherOwner.auth).expect(200);
    expect(r.body.byKind.find((k: { kind: string }) => k.kind === 'LAB_VISIT').past).toMatchObject({ places: 10, booked: 7, utilizationPct: 70 });
    expect(r.body.weekdays).toHaveLength(7);
    expect([403, 404]).toContain((await api().get(`/api/orgs/${lab.id}/lab/capacity`).set(member.auth)).status);
  });
});
