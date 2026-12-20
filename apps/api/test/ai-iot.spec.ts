import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, prisma, resetDb } from './helpers';
import { AiService } from '../src/ai/ai.service';
import type { AiProvider } from '../src/ai/ai-provider';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let member: U, other: U;
let calls = 0;
const fake: AiProvider = {
  name: 'fake',
  async reply(_mode, _h, message, context) {
    calls++;
    return { text: `Drink water and rest. You definitely have diabetes. ${context ? `Context: ${context}` : ''} About: ${message}`, provider: 'fake', model: 'fake-1', refused: false };
  },
};

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  app.get(AiService).setProvider(fake);
  member = await makeUser(app);
  other = await makeUser(app);
});
afterAll(async () => { await app.close(); });

describe('AI assistant', () => {
  it('sends emergencies and crisis statements to 112 without calling the model', async () => {
    const before = calls;
    const r = (await api().post('/api/ai/ask').set(member.auth).send({ message: 'my mother has chest pain and is sweating' }).expect(200)).body;
    expect(r).toMatchObject({ blocked: true, emergency: true });
    expect(r.text).toContain('112');
    const c = (await api().post('/api/ai/ask').set(member.auth).send({ message: 'I want to kill myself' }).expect(200)).body;
    expect(c.text).toContain('14416');
    expect(calls).toBe(before);
  });

  it('removes diagnoses from answers, adds a disclaimer and logs the interaction', async () => {
    const r = (await api().post('/api/ai/ask').set(member.auth).send({ mode: 'HEALTH', message: 'I feel tired' }).expect(200)).body;
    expect(r.text).toContain('Drink water');
    expect(r.text).not.toContain('diabetes');
    expect(r.removed).toEqual(['diagnosis']);
    expect(r.disclaimer).toMatch(/not a diagnosis/);
    const t = (await api().get('/api/ai/transparency').set(member.auth).expect(200)).body;
    expect(t.items[0]).toMatchObject({ feature: 'ASSISTANT', provider: 'fake', safetyFlags: ['removed:diagnosis'] });
    expect(t.items[0].content.question).toBe('I feel tired');
    expect(await prisma.aiInteraction.count({ where: { userId: other.user.id } })).toBe(0);
  });

  it('uses the financial profile only with consent, and wipes stored text when history is turned off', async () => {
    await prisma.financeProfile.create({ data: { userId: member.user.id, cipher: (await import('../src/common/crypto')).encryptJson({ employmentType: 'SALARIED', monthlyIncomePaise: 8_000_000, existingEmiPaise: 0, dependants: 2, city: 'Pune', goals: ['EMERGENCY_FUND'] }) } });
    const a = (await api().post('/api/ai/ask').set(member.auth).send({ mode: 'FINANCE', message: 'how much should I save' }).expect(200)).body;
    expect(a.dataUsed).toEqual([]);
    await api().put('/api/ai/settings').set(member.auth).send({ useHealthData: false, useFinanceProfile: true, keepHistory: true }).expect(200);
    const b = (await api().post('/api/ai/ask').set(member.auth).send({ mode: 'FINANCE', message: 'how much should I save' }).expect(200)).body;
    expect(b.text).toContain('₹80,000');
    expect(b.dataUsed).toHaveLength(1);
    await api().put('/api/ai/settings').set(member.auth).send({ useHealthData: false, useFinanceProfile: true, keepHistory: false }).expect(200);
    expect(await prisma.aiInteraction.count({ where: { userId: member.user.id, contentCipher: { not: null } } })).toBe(0);
  });

  it('needs health-data consent for summaries and report explanations', async () => {
    await api().get('/api/ai/health-summary').set(member.auth).expect(403);
    await api().get('/api/ai/wellness').set(member.auth).expect(403);
    await api().put('/api/ai/settings').set(member.auth).send({ useHealthData: true, useFinanceProfile: false, keepHistory: true }).expect(200);
    const s = (await api().get('/api/ai/health-summary').set(member.auth).expect(200)).body;
    expect(s.sections.map((x: { title: string }) => x.title)).toContain('Lab results');
    await api().get('/api/ai/wellness').set(member.auth).expect(200);
    await api().get('/api/ai/reports/not-mine/explain').set(member.auth).expect(404);
  });

  it('gives care-level guidance without naming a condition', async () => {
    const e = (await api().post('/api/ai/symptom-guidance').set(member.auth).send({ redFlags: ['breathing'], area: 'COUGH_COLD', days: 1, severity: 'MILD' }).expect(200)).body;
    expect(e.level).toBe('EMERGENCY');
    const s = (await api().post('/api/ai/symptom-guidance').set(member.auth).send({ area: 'SKIN', days: 5, severity: 'MILD' }).expect(200)).body;
    expect(s).toMatchObject({ level: 'SEE_DOCTOR_SOON', specialty: 'dermatology' });
    const m = (await api().post('/api/ai/doctor-match').set(member.auth).send({ concern: 'knee pain while climbing stairs' }).expect(200)).body;
    expect(m).toMatchObject({ emergency: false, specialty: 'orthopaedics' });
    expect(m.ranking).toMatch(/No doctor or hospital pays/);
    await api().post('/api/ai/discover').set(member.auth).send({ query: 'yoga mat' }).expect(200);
    const cleared = (await api().delete('/api/ai/history').set(member.auth).expect(200)).body;
    expect(cleared.deleted).toBeGreaterThan(0);
  });
});

describe('home devices', () => {
  let token: string, deviceId: string;
  it('issues a device token once and stores only its hash', async () => {
    const d = (await api().post('/api/iot/devices').set(member.auth).send({ kind: 'BP_MONITOR', label: 'Home BP monitor', consent: true }).expect(201)).body;
    token = d.token; deviceId = d.id;
    expect(token).toMatch(/^hnwdev_/);
    const row = await prisma.iotDevice.findUniqueOrThrow({ where: { id: deviceId } });
    expect(row.tokenHash).not.toContain(token);
    expect(JSON.stringify((await api().get('/api/iot/devices').set(member.auth).expect(200)).body)).not.toContain(token);
  });

  it('accepts readings only with a valid token and the right reading type', async () => {
    await api().post('/api/iot/readings').send({ values: { type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 } }).expect(401);
    await api().post('/api/iot/readings').set('x-device-token', 'hnwdev_wrong').send({ values: { type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 } }).expect(401);
    await api().post('/api/iot/readings').set('x-device-token', token).send({ values: { type: 'SPO2', spo2: 97, pulse: 70 } }).expect(400);
    await api().post('/api/iot/readings').set('x-device-token', token).send({ values: { type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 }, takenAt: new Date(Date.now() + 3_600_000) }).expect(400);
    const ok = (await api().post('/api/iot/readings').set('x-device-token', token).send({ values: { type: 'BLOOD_PRESSURE', systolic: 118, diastolic: 76, pulse: 70 } }).expect(201)).body;
    expect(ok).toMatchObject({ flag: 'NORMAL', alertId: null });
  });

  it('raises an alert for an urgent reading, notifies the member and keeps it private', async () => {
    const r = (await api().post('/api/iot/readings').set('x-device-token', token).send({ values: { type: 'BLOOD_PRESSURE', systolic: 190, diastolic: 115, pulse: 88 } }).expect(201)).body;
    expect(r.flag).toBe('URGENT');
    expect(r.alertId).toBeTruthy();
    expect(await prisma.notification.count({ where: { userId: member.user.id, title: 'Urgent reading from your device' } })).toBe(1);
    expect((await api().get('/api/iot/alerts').set(other.auth).expect(200)).body.items).toHaveLength(0);
    await api().post(`/api/iot/alerts/${r.alertId}/review`).set(other.auth).send({ action: 'ACKNOWLEDGE' }).expect(404);
    await api().post(`/api/iot/alerts/${r.alertId}/review`).set(member.auth).send({ action: 'DISMISS' }).expect(400);
    const b = (await api().post(`/api/iot/alerts/${r.alertId}/review`).set(member.auth).send({ action: 'BOOK_DOCTOR' }).expect(200)).body;
    expect(b.next).toContain('/telemedicine');
    await api().post(`/api/iot/alerts/${r.alertId}/review`).set(member.auth).send({ action: 'ACKNOWLEDGE' }).expect(409);
    const list = (await api().get('/api/iot/readings').set(member.auth).expect(200)).body;
    expect(list[0]).toMatchObject({ flag: 'URGENT', text: '190/115 mmHg · pulse 88' });
    expect((await prisma.iotReading.findFirstOrThrow({ where: { userId: member.user.id } })).valuesCipher).not.toContain('190');
  });

  it('groups repeated attention readings and refuses a disconnected device', async () => {
    const a = (await api().post('/api/iot/readings/manual').set(member.auth).send({ deviceId, values: { type: 'BLOOD_PRESSURE', systolic: 145, diastolic: 92, pulse: 80 } }).expect(201)).body;
    const b = (await api().post('/api/iot/readings/manual').set(member.auth).send({ deviceId, values: { type: 'BLOOD_PRESSURE', systolic: 142, diastolic: 91, pulse: 80 } }).expect(201)).body;
    expect(b.alertId).toBe(a.alertId);
    await api().post(`/api/iot/devices/${deviceId}/revoke`).set(other.auth).expect(404);
    await api().post(`/api/iot/devices/${deviceId}/revoke`).set(member.auth).expect(200);
    await api().post('/api/iot/readings').set('x-device-token', token).send({ values: { type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 } }).expect(401);
  });
});
