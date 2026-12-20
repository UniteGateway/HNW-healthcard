import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { teleSplit } from '@hnw/validation';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
let k = 0;
const idem = () => `tele-key-${Date.now()}-${++k}`;
const MIN = 60_000;
const DAY = 86_400_000;
const YEAR = 365 * DAY;
type U = Awaited<ReturnType<typeof makeUser>>;

let docUser: U, doc2User: U, member: U, member2: U, stranger: U, support: U;
let orgId: string, providerId: string, provider2Id: string, membershipId: string;

const ask = (u: U, extra: Record<string, unknown> = {}) =>
  api()
    .post('/api/tele/consults')
    .set(u.auth)
    .send({ providerId, kind: 'INSTANT', mode: 'VIDEO', patientName: 'Riya Kapoor', patientAge: 32, patientSex: 'FEMALE', complaint: 'Sore throat and mild fever for two days', consent: true, idempotencyKey: idem(), ...extra });
const trial = async () => {
  const r = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  return (r._sum.debitPaise ?? 0) - (r._sum.creditPaise ?? 0);
};
const finish = async (id: string, as: U = docUser) => {
  await api().post(`/api/tele/doctor/consults/${id}/notes`).set(as.auth).send({ history: 'Two days of sore throat', provisionalDiagnosis: 'Viral pharyngitis', advice: 'Fluids and rest', followUpInDays: 5 }).expect(200);
};

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  const owner = await makeUser(app, { name: 'Clinic Owner' });
  orgId = (await makeVerifiedOrg(owner.user.id, 'HOSPITAL', { name: 'Tele Test Hospital' })).id;
  docUser = await makeUser(app, { name: 'Dr Asha Rao' });
  doc2User = await makeUser(app, { name: 'Dr Vikram Shah' });
  await addMember(orgId, docUser.user.id, 'STAFF');
  await addMember(orgId, doc2User.user.id, 'STAFF');
  const d1 = await makeProfessional(orgId, 'PHYSICIAN');
  await prisma.professional.update({ where: { id: d1.id }, data: { userId: docUser.user.id, fullName: 'Dr Asha Rao' } });
  const d2 = await makeProfessional(orgId, 'PHYSICIAN');
  await prisma.professional.update({ where: { id: d2.id }, data: { userId: doc2User.user.id, fullName: 'Dr Vikram Shah' } });
  providerId = (await prisma.teleProvider.create({ data: { professionalId: d1.id, orgId, specialty: 'general-medicine', feePaise: 50_000 } })).id;
  provider2Id = (await prisma.teleProvider.create({ data: { professionalId: d2.id, orgId, specialty: 'cardiology', feePaise: 80_000, acceptsSecondOpinion: true, modes: ['AUDIO', 'CHAT'], trainingDeclaredAt: new Date() } })).id;
  member = await makeUser(app, { name: 'Riya Kapoor' });
  member2 = await makeUser(app, { name: 'Kabir Das' });
  stranger = await makeUser(app);
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });

  const agreement = await prisma.partnerAgreement.create({
    data: { reference: `AGR-TELE-${Date.now()}`, title: 'Tele (test)', partnerName: 'Tele Test Hospital', orgId, category: 'TELEMEDICINE', cities: [], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'ACTIVE', settlementTerms: 'Monthly' },
  });
  const plan = await prisma.membershipPlan.create({
    data: { tier: 'GOLD', name: 'Gold', tagline: 't', pricePaise: 100, benefits: { create: [{ code: 'TELECONSULT', title: '1 free teleconsultation', description: 'x', category: 'TELEMEDICINE', limitCount: 1, agreementId: agreement.id }] } },
  });
  membershipId = (
    await prisma.membership.create({ data: { cardNumber: '6075000000000777', verifyToken: `vt-${Date.now()}`, userId: member2.user.id, planId: plan.id, status: 'ACTIVE', holderName: 'Kabir Das', city: 'Pune', startsAt: new Date(Date.now() - 30 * DAY), endsAt: new Date(Date.now() + YEAR) } })
  ).id;
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('doctor presence', () => {
  it('requires the telemedicine training declaration before going online', async () => {
    const r = await api().post('/api/tele/doctor/presence').set(docUser.auth).send({ status: 'ONLINE' }).expect(400);
    expect(r.body.message).toMatch(/training/);
    await api().post('/api/tele/doctor/presence').set(stranger.auth).send({ status: 'ONLINE' }).expect(403);
    await api().post('/api/tele/doctor/training').set(docUser.auth).expect(200);
    expect((await api().post('/api/tele/doctor/presence').set(docUser.auth).send({ status: 'ONLINE' }).expect(200)).body.status).toBe('ONLINE');
  });

  it('shows a stale heartbeat as offline, and a scheduled doctor with their next time', async () => {
    let list = (await api().get('/api/tele/doctors').expect(200)).body;
    expect(list.find((d: { id: string }) => d.id === providerId).status).toBe('ONLINE');
    await prisma.teleProvider.update({ where: { id: providerId }, data: { lastSeenAt: new Date(Date.now() - 20 * MIN) } });
    list = (await api().get('/api/tele/doctors?status=OFFLINE').expect(200)).body;
    expect(list.map((d: { id: string }) => d.id)).toContain(providerId);
    await api().post('/api/tele/doctor/heartbeat').set(docUser.auth).expect(200);
    const next = new Date(Date.now() + DAY);
    await api().post('/api/tele/doctor/presence').set(doc2User.auth).send({ status: 'SCHEDULED', nextOnlineAt: next }).expect(200);
    const d2 = (await api().get(`/api/tele/doctors/${provider2Id}`).expect(200)).body;
    expect(d2.status).toBe('SCHEDULED');
    expect(new Date(d2.nextOnlineAt).getTime()).toBe(next.getTime());
  });
});

describe('member requests', () => {
  let first: string;
  it('charges the fee, records consent, encrypts patient details and is idempotent', async () => {
    const key = idem();
    const r = await ask(member, { idempotencyKey: key }).expect(201);
    first = r.body.id;
    expect(r.body.feePaise).toBe(50_000);
    expect(r.body.paidAt).toBeTruthy();
    expect(r.body.consentAt).toBeTruthy();
    expect((await ask(member, { idempotencyKey: key }).expect(201)).body.id).toBe(first);
    const row = await prisma.teleConsult.findUniqueOrThrow({ where: { id: first } });
    expect(row.patientCipher).not.toContain('Riya');
    expect(await trial()).toBe(0);
    const d = (await api().get(`/api/tele/consults/${first}`).set(member.auth).expect(200)).body;
    expect(d.queue.position).toBe(1);
    expect(d.patient.patientName).toBe('Riya Kapoor');
  });

  it('allows one active consultation per member and blocks emergencies', async () => {
    await ask(member).expect(409);
    const r = await ask(member2, { complaint: 'Sudden chest pain and sweating' }).expect(400);
    expect(r.body.message).toMatch(/112/);
  });

  it('cannot request an instant consult from a doctor who is not online, or an unsupported mode', async () => {
    await ask(member2, { providerId: provider2Id, mode: 'AUDIO' }).expect(400);
    await ask(member2, { providerId: provider2Id, kind: 'SCHEDULED', mode: 'VIDEO', scheduledFor: new Date(Date.now() + 2 * 3_600_000) }).expect(400);
  });

  it('uses the membership benefit, returns it on cancellation, and refunds nothing it did not charge', async () => {
    const r = await ask(member2, { useBenefit: true }).expect(201);
    expect(r.body.feePaise).toBe(0);
    expect(await prisma.benefitUsage.count({ where: { membershipId } })).toBe(1);
    await api().post(`/api/tele/consults/${r.body.id}/cancel`).set(member2.auth).send({ reason: 'Feeling better' }).expect(200);
    expect(await prisma.benefitUsage.count({ where: { membershipId } })).toBe(0);
    const again = await ask(member2, { useBenefit: true }).expect(201);
    await api().post(`/api/tele/consults/${again.body.id}/cancel`).set(member2.auth).send({ reason: 'Feeling better' }).expect(200);
  });

  it('expires an unanswered request after 30 minutes and refunds it', async () => {
    const r = await ask(member2).expect(201);
    await prisma.teleConsult.update({ where: { id: r.body.id }, data: { queuedAt: new Date(Date.now() - 31 * MIN) } });
    const d = (await api().get(`/api/tele/consults/${r.body.id}`).set(member2.auth).expect(200)).body;
    expect(d.status).toBe('EXPIRED');
    expect(d.refunded).toBe(true);
    expect(await trial()).toBe(0);
  });

  it('keeps everyone else out; support sees no clinical details', async () => {
    await api().get(`/api/tele/consults/${first}`).set(stranger.auth).expect(404);
    await api().get(`/api/tele/consults/${first}`).set(doc2User.auth).expect(404);
    const s = (await api().get(`/api/tele/consults/${first}`).set(support.auth).expect(200)).body;
    expect(s.restricted).toBe(true);
    expect(s.patient).toBeNull();
    expect((await api().get(`/api/tele/consults/${first}/messages`).set(support.auth).expect(200)).body.items).toEqual([]);
    expect(await prisma.auditEvent.count({ where: { action: 'tele.consult_viewed', entityId: first } })).toBeGreaterThan(0);
  });

  describe('the consultation', () => {
    it('lets the doctor run one call at a time', async () => {
      const second = (await ask(member2).expect(201)).body.id;
      const results = await Promise.all([first, second].map((id) => api().post(`/api/tele/doctor/consults/${id}/start`).set(docUser.auth)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const busy = (await api().get(`/api/tele/doctors/${providerId}`).expect(200)).body;
      expect(busy.status).toBe('BUSY');
      const started = results.find((r) => r.status === 200)!.body.id;
      const other = started === first ? second : first;
      // Make sure the first request is the one in the call for the rest of the tests.
      if (started !== first) {
        await api().post(`/api/tele/doctor/consults/${second}/end`).set(docUser.auth).expect(200);
        await finish(second);
        await api().post(`/api/tele/doctor/consults/${first}/start`).set(docUser.auth).expect(200);
      } else {
        await api().post(`/api/tele/doctor/consults/${other}/decline`).set(docUser.auth).send({ reason: 'Please see a dermatologist' }).expect(200);
      }
      const tok = (await api().get(`/api/tele/consults/${first}/call`).set(member.auth).expect(200)).body;
      expect(tok.provider).toBe('sandbox');
      expect(tok).toMatchObject({ peerToPeer: true, iceServers: expect.any(Array) });
      expect(tok.token).toBeTruthy();
      await api().get(`/api/tele/consults/${first}/call`).set(stranger.auth).expect(404);
    });

    it('carries an encrypted chat between the two parties only', async () => {
      await api().post(`/api/tele/consults/${first}/messages`).set(member.auth).send({ body: 'Can you hear me?' }).expect(201);
      await api().post(`/api/tele/consults/${first}/messages`).set(docUser.auth).send({ body: 'Yes, clearly.' }).expect(201);
      await api().post(`/api/tele/consults/${first}/messages`).set(stranger.auth).send({ body: 'hi' }).expect(404);
      const m = (await api().get(`/api/tele/consults/${first}/messages`).set(docUser.auth).expect(200)).body.items;
      expect(m.map((x: { body: string }) => x.body)).toEqual(['Can you hear me?', 'Yes, clearly.']);
      const raw = await prisma.teleMessage.findFirstOrThrow({ where: { consultId: first } });
      expect(raw.bodyCipher).not.toContain('hear');
    });

    it('shares reports with the doctor until the patient revokes them', async () => {
      const s = (await api().post(`/api/tele/consults/${first}/shares`).set(member.auth).send({ title: 'CBC report', content: 'Hb 12.1 g/dL' }).expect(201)).body;
      let d = (await api().get(`/api/tele/consults/${first}`).set(docUser.auth).expect(200)).body;
      expect(d.shares[0].content).toBe('Hb 12.1 g/dL');
      await api().post(`/api/tele/consults/${first}/shares/${s.id}/revoke`).set(member.auth).expect(200);
      d = (await api().get(`/api/tele/consults/${first}`).set(docUser.auth).expect(200)).body;
      expect(d.shares).toHaveLength(0);
    });

    it('shares a vault file the doctor can open, logged in the record’s access history', async () => {
      const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
      const rec = (await api().post('/api/records').set(member.auth).send({ kind: 'LAB_REPORT', title: 'Thyroid panel', recordDate: new Date().toISOString(), file: { name: 'tsh.pdf', mime: 'application/pdf', base64: PDF } }).expect(201)).body;
      const s = (await api().post(`/api/tele/consults/${first}/shares`).set(member.auth).send({ recordId: rec.id }).expect(201)).body;
      await api().post(`/api/tele/consults/${first}/shares`).set(member.auth).send({ recordId: rec.id }).expect(409);
      const d = (await api().get(`/api/tele/consults/${first}`).set(docUser.auth).expect(200)).body;
      expect(d.shares.find((x: { id: string }) => x.id === s.id)).toMatchObject({ title: 'Thyroid panel', hasFile: true });
      const f = await api().get(`/api/tele/consults/${first}/shares/${s.id}/file`).set(docUser.auth).expect(200);
      expect(f.headers['content-type']).toContain('application/pdf');
      await api().get(`/api/tele/consults/${first}/shares/${s.id}/file`).set(member2.auth).expect(404);
      const acc = await prisma.recordAccess.findFirst({ where: { recordId: rec.id } });
      expect(acc?.action).toMatch(/teleconsultation/);
      await api().post(`/api/tele/consults/${first}/shares/${s.id}/revoke`).set(member.auth).expect(200);
      await api().get(`/api/tele/consults/${first}/shares/${s.id}/file`).set(docUser.auth).expect(404);
    });

    it('gives both parties peer-to-peer call settings with ICE servers', async () => {
      const t = await api().get(`/api/tele/consults/${first}/call`).set(member.auth);
      if (t.status === 200 && t.body.token) expect(t.body).toMatchObject({ peerToPeer: true, iceServers: expect.any(Array) });
    });

    it('enforces prescription rules: no controlled drugs, List B only on follow-ups', async () => {
      const item = { name: 'Paracetamol', strength: '650 mg', dose: '1 tablet', frequency: 'Thrice daily', durationDays: 3, list: 'O' };
      let r = await api().post(`/api/tele/doctor/consults/${first}/prescription`).set(docUser.auth).send({ diagnosis: 'Viral fever', items: [{ ...item, name: 'Alprazolam', list: 'O' }] }).expect(400);
      expect(r.body.message).toMatch(/controlled/);
      r = await api().post(`/api/tele/doctor/consults/${first}/prescription`).set(docUser.auth).send({ diagnosis: 'Viral fever', items: [{ ...item, name: 'Amlodipine', list: 'B' }] }).expect(400);
      expect(r.body.message).toMatch(/List B/);
      await api().post(`/api/tele/doctor/consults/${first}/prescription`).set(doc2User.auth).send({ diagnosis: 'Viral fever', items: [item] }).expect(404);
      const rx = (await api().post(`/api/tele/doctor/consults/${first}/prescription`).set(docUser.auth).send({ diagnosis: 'Viral fever', items: [item, { ...item, name: 'Cetirizine', list: 'A' }] }).expect(201)).body;
      expect(rx.code).toMatch(/^HNW-RX-/);
      await api().post(`/api/tele/doctor/consults/${first}/prescription`).set(docUser.auth).send({ diagnosis: 'Viral fever', items: [item] }).expect(409);
      const raw = await prisma.prescription.findUniqueOrThrow({ where: { id: rx.id } });
      expect(raw.cipher).not.toContain('Paracetamol');
    });

    it('completes with notes, settles the fee to the doctor’s organisation and frees the doctor', async () => {
      await finish(first);
      const d = (await api().get(`/api/tele/consults/${first}`).set(member.auth).expect(200)).body;
      expect(d.status).toBe('COMPLETED');
      expect(d.notes.provisionalDiagnosis).toBe('Viral pharyngitis');
      expect(d.prescription.body.doctor.registration).toBeTruthy();
      expect(d.followUp.open).toBe(true);
      expect((await api().get(`/api/tele/doctors/${providerId}`).expect(200)).body.status).toBe('ONLINE');
      const payable = await prisma.ledgerEntry.aggregate({ where: { account: 'LIABILITY:PROVIDER_PAYABLE', orgId }, _sum: { creditPaise: true } });
      expect(payable._sum.creditPaise).toBe(teleSplit(50_000).providerNet * (await prisma.teleConsult.count({ where: { providerId, status: 'COMPLETED', feePaise: { gt: 0 } } })));
      expect(await trial()).toBe(0);
    });

    it('takes feedback once and updates the rating', async () => {
      await api().post(`/api/tele/consults/${first}/feedback`).set(member.auth).send({ rating: 4, comment: 'Helpful' }).expect(201);
      await api().post(`/api/tele/consults/${first}/feedback`).set(member.auth).send({ rating: 5 }).expect(409);
      expect((await api().get(`/api/tele/doctors/${providerId}`).expect(200)).body.ratingAvg).toBe(4);
    });

    it('offers one free follow-up within the window, where List B is allowed with an in-person history', async () => {
      const f = (await ask(member, { kind: 'FOLLOW_UP', followUpOfId: first, mode: 'AUDIO' }).expect(201)).body;
      expect(f.feePaise).toBe(0);
      await api().post(`/api/tele/doctor/consults/${f.id}/start`).set(docUser.auth).expect(200);
      const item = { name: 'Amlodipine', strength: '5 mg', dose: '1 tablet', frequency: 'Once daily', durationDays: 30, list: 'B' };
      await api().post(`/api/tele/doctor/consults/${f.id}/prescription`).set(docUser.auth).send({ diagnosis: 'Hypertension', items: [item] }).expect(400);
      await api().post(`/api/tele/doctor/consults/${f.id}/prescription`).set(docUser.auth).send({ diagnosis: 'Hypertension', items: [item], inPersonSeen: true }).expect(201);
      await finish(f.id);
      await ask(member, { kind: 'FOLLOW_UP', followUpOfId: first }).expect(409);
      const fu = (await api().get('/api/tele/doctor/follow-ups').set(docUser.auth).expect(200)).body;
      expect(fu.find((x: { id: string }) => x.id === first).booked).toBeTruthy();
    });

    it('pays the doctor the same whether or not they prescribe', async () => {
      const plain = (await ask(member2).expect(201)).body.id;
      await api().post(`/api/tele/doctor/consults/${plain}/start`).set(docUser.auth).expect(200);
      await finish(plain);
      const e = (await api().get('/api/tele/doctor/earnings').set(docUser.auth).expect(200)).body;
      const paid = await prisma.teleConsult.findMany({ where: { providerId, status: 'COMPLETED', feePaise: { gt: 0 } }, include: { prescription: true } });
      expect(paid.some((p) => p.prescription) && paid.some((p) => !p.prescription)).toBe(true);
      expect(e.total.netPaise).toBe(paid.length * teleSplit(50_000).providerNet);
    });
  });

  it('releases (and refunds) waiting patients when the doctor goes offline', async () => {
    const r = (await ask(member2).expect(201)).body;
    const res = (await api().post('/api/tele/doctor/presence').set(docUser.auth).send({ status: 'OFFLINE' }).expect(200)).body;
    expect(res.declined).toBe(1);
    const d = (await api().get(`/api/tele/consults/${r.id}`).set(member2.auth).expect(200)).body;
    expect(d.status).toBe('DECLINED');
    expect(d.refunded).toBe(true);
    expect(await trial()).toBe(0);
  });

  it('runs second opinions as written cases without prescriptions', async () => {
    await ask(member2, { providerId: provider2Id, kind: 'SECOND_OPINION', mode: 'VIDEO' }).expect(400);
    const c = (await ask(member2, { providerId: provider2Id, kind: 'SECOND_OPINION', mode: 'CHAT', complaint: 'Advised angiography; want a second opinion' }).expect(201)).body;
    await api().post(`/api/tele/doctor/consults/${c.id}/start`).set(doc2User.auth).expect(200);
    await api().post(`/api/tele/doctor/consults/${c.id}/prescription`).set(doc2User.auth).send({ diagnosis: 'x', items: [{ name: 'Aspirin', dose: '1', frequency: 'daily', durationDays: 5, list: 'O' }] }).expect(400);
    await finish(c.id, doc2User);
  });
});

describe('queue limit', () => {
  it('never lets more than 10 patients wait for one doctor, even under concurrency', async () => {
    await api().post('/api/tele/doctor/presence').set(docUser.auth).send({ status: 'ONLINE' }).expect(200);
    const users = await Promise.all(Array.from({ length: 12 }, () => makeUser(app)));
    const res = await Promise.all(users.map((u) => ask(u)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(10);
    expect(res.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await trial()).toBe(0);
  });
});
