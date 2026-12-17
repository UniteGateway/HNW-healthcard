import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let m: U, m2: U, teen: U, bankOwner: U, bankStaff: U, insOwner: U, outsider: U, admin: U, support: U;
let bankId: string, insId: string;
const DAY = 86_400_000;
const L = 100_000_00;
const PDF = { name: 'pan.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64') };
const profile = { employmentType: 'SALARIED', monthlyIncomePaise: 80_000_00, existingEmiPaise: 10_000_00, dependants: 1, city: 'Pune', goals: [] };
const loanProduct = { subtype: 'PERSONAL', name: 'Test Personal Loan', summary: 'A plain personal loan for tests.', minAmountPaise: 50_000_00, maxAmountPaise: 10 * L, minRateBps: 1100, maxRateBps: 1600, minTenureMonths: 12, maxTenureMonths: 60, processingFeeBps: 100, minMonthlyIncomePaise: 20_000_00, employmentTypes: ['SALARIED'] };
const healthProduct = { subtype: 'HEALTH', name: 'Test Floater', summary: 'Family floater for tests.', premiumFromPaise: 12_000_00, sumInsuredOptionsPaise: [5 * L, 10 * L], waitingPeriodMonths: 36, exclusions: ['Cosmetic treatment'] };
const applicant = { fullName: 'Asha Kulkarni', pan: 'ABCDE1234F', aadhaarLast4: '9012', addressLine: '12 MG Road, Pune', pincode: '411001', consent: true };
let loanId: string, healthId: string, loanCode: string;

async function adult(u: U) {
  await prisma.user.update({ where: { id: u.user.id }, data: { dateOfBirth: new Date(Date.now() - 34 * 365 * DAY), phone: '9876501234', phoneVerifiedAt: new Date() } });
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  [m, m2, teen, bankOwner, bankStaff, insOwner, outsider] = [await makeUser(app, { name: 'Asha Kulkarni' }), await makeUser(app, { name: 'Ravi' }), await makeUser(app), await makeUser(app), await makeUser(app), await makeUser(app), await makeUser(app)];
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  await adult(m); await adult(m2);
  await prisma.user.update({ where: { id: teen.user.id }, data: { dateOfBirth: new Date(Date.now() - 16 * 365 * DAY), phone: '9876501299', phoneVerifiedAt: new Date() } });
  bankId = (await makeVerifiedOrg(bankOwner.user.id, 'FINANCIAL_PARTNER', { name: 'Test Bank' })).id;
  await addMember(bankId, bankStaff.user.id, 'STAFF');
  insId = (await makeVerifiedOrg(insOwner.user.id, 'FINANCIAL_PARTNER', { name: 'Test Insurer' })).id;
});
afterAll(async () => { await app.close(); });

describe('partner onboarding & product review', () => {
  it('needs a regulator profile before products', async () => {
    await api().post(`/api/orgs/${bankId}/finance/products`).set(bankOwner.auth).send(loanProduct).expect(400);
    await api().put(`/api/orgs/${bankId}/finance/profile`).set(bankOwner.auth).send({ kind: 'BANK', registrationNo: 'RBI-TEST-1', grievanceOfficer: 'G Officer', grievanceEmail: 'g@bank.test', grievancePhone: '1800000000' }).expect(200);
    await api().put(`/api/orgs/${insId}/finance/profile`).set(insOwner.auth).send({ kind: 'INSURER', registrationNo: 'IRDAI-TEST-1', grievanceOfficer: 'G Officer', grievanceEmail: 'g@ins.test', grievancePhone: '1800000001' }).expect(200);
    await api().put(`/api/orgs/${bankId}/finance/profile`).set(bankStaff.auth).send({ kind: 'BANK', registrationNo: 'XYZ-1', grievanceOfficer: 'Some Body', grievanceEmail: 'x@x.test', grievancePhone: '1800000000' }).expect(403);
  });
  it('stops a partner offering products outside its licence', async () => {
    const r = await api().post(`/api/orgs/${insId}/finance/products`).set(insOwner.auth).send(loanProduct).expect(400);
    expect(r.body.message).toMatch(/can’t offer loans/);
  });
  it('refuses incomplete or misleading products at submission', async () => {
    const bad = await api().post(`/api/orgs/${bankId}/finance/products`).set(bankOwner.auth).send({ ...loanProduct, processingFeeBps: undefined, summary: 'Guaranteed approval for everyone today.' }).expect(201);
    const r = await api().post(`/api/orgs/${bankId}/finance/products/${bad.body.id}/action`).set(bankOwner.auth).send({ action: 'SUBMIT' }).expect(400);
    expect(r.body.message).toMatch(/processing fee/);
    expect(r.body.message).toMatch(/guaranteed/);
  });
  it('goes live only after HNW approves', async () => {
    const p = await api().post(`/api/orgs/${bankId}/finance/products`).set(bankOwner.auth).send(loanProduct).expect(201);
    loanId = p.body.id; loanCode = p.body.code;
    await api().post(`/api/orgs/${bankId}/finance/products/${loanId}/action`).set(bankOwner.auth).send({ action: 'SUBMIT' }).expect(201);
    await api().get(`/api/wealth/products/${loanCode}`).set(m.auth).expect(404);
    await api().get('/api/admin/finance/products').set(support.auth).expect(403);
    const q = await api().get('/api/admin/finance/products').set(admin.auth).expect(200);
    expect(q.body.map((x: { id: string }) => x.id)).toContain(loanId);
    await api().post(`/api/admin/finance/products/${loanId}/review`).set(admin.auth).send({ decision: 'REJECT' }).expect(400);
    await api().post(`/api/admin/finance/products/${loanId}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(201);
    const live = await api().get(`/api/wealth/products/${loanCode}`).set(m.auth).expect(200);
    expect(live.body.partner).toMatchObject({ regulator: 'RBI', registrationNo: 'RBI-TEST-1' });

    const h = await api().post(`/api/orgs/${insId}/finance/products`).set(insOwner.auth).send(healthProduct).expect(201);
    healthId = h.body.id;
    await api().post(`/api/orgs/${insId}/finance/products/${healthId}/action`).set(insOwner.auth).send({ action: 'SUBMIT' }).expect(201);
    await api().post(`/api/admin/finance/products/${healthId}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(201);
  });
  it('will not approve when the regulator licence has expired', async () => {
    const p = await api().post(`/api/orgs/${bankId}/finance/products`).set(bankOwner.auth).send({ ...loanProduct, name: 'Second loan' }).expect(201);
    await api().post(`/api/orgs/${bankId}/finance/products/${p.body.id}/action`).set(bankOwner.auth).send({ action: 'SUBMIT' }).expect(201);
    await prisma.credential.updateMany({ where: { orgId: bankId, type: 'FINANCIAL_REGULATOR_LICENCE' }, data: { expiresAt: new Date(Date.now() - DAY) } });
    const r = await api().post(`/api/admin/finance/products/${p.body.id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(400);
    expect(r.body.message).toMatch(/licence/);
    await prisma.credential.updateMany({ where: { orgId: bankId, type: 'FINANCIAL_REGULATOR_LICENCE' }, data: { expiresAt: new Date(Date.now() + 365 * DAY) } });
  });
});

describe('member loan journey', () => {
  let appId: string;
  it('gives only an indicative eligibility check', async () => {
    const none = await api().get(`/api/wealth/products/${loanCode}/eligibility?amount=${2 * L}&tenure=24`).set(m.auth).expect(200);
    expect(none.body.status).toBe('INCOMPLETE');
    await api().put('/api/wealth/profile').set(m.auth).send(profile).expect(200);
    const ok = await api().get(`/api/wealth/products/${loanCode}/eligibility?amount=${2 * L}&tenure=24`).set(m.auth).expect(200);
    expect(ok.body).toMatchObject({ status: 'LIKELY' });
    expect(ok.body.note).toMatch(/not an approval/);
    const hi = await api().get(`/api/wealth/products/${loanCode}/eligibility?amount=${10 * L}&tenure=12`).set(m.auth).expect(200);
    expect(hi.body.status).toBe('UNLIKELY');
    const row = await prisma.financeProfile.findUnique({ where: { userId: m.user.id } });
    expect(row!.cipher).not.toContain('SALARIED');
  });
  it('refuses minors, missing consent and out-of-range amounts', async () => {
    await api().put('/api/wealth/profile').set(teen.auth).send(profile).expect(200);
    await api().post('/api/wealth/applications').set(teen.auth).send({ ...applicant, productId: loanId, amountPaise: 2 * L, tenureMonths: 24 }).expect(403);
    await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: loanId, amountPaise: 2 * L, tenureMonths: 24, consent: false }).expect(400);
    await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: loanId, amountPaise: 50 * L, tenureMonths: 24 }).expect(400);
    await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, aadhaarLast4: '123412341234', productId: loanId, amountPaise: 2 * L, tenureMonths: 24 }).expect(400);
  });
  it('applies with consent, encrypts details and blocks duplicates', async () => {
    const r = await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: loanId, amountPaise: 3 * L, tenureMonths: 36 }).expect(201);
    appId = r.body.id;
    expect(r.body.applicant.pan).toBe('ABXXX1XXXF');
    expect(r.body.requiredDocs).toContain('INCOME_PROOF');
    const row = await prisma.financeApplication.findUnique({ where: { id: appId } });
    expect(row!.cipher).not.toContain('ABCDE1234F');
    expect(await prisma.consentRecord.count({ where: { userId: m.user.id, purpose: 'FINANCE_SHARE', granted: true } })).toBe(1);
    await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: loanId, amountPaise: 2 * L, tenureMonths: 24 }).expect(409);
  });
  it('keeps applications private to the member and the chosen partner', async () => {
    await api().get(`/api/wealth/applications/${appId}`).set(m2.auth).expect(404);
    await api().get(`/api/orgs/${insId}/finance/applications/${appId}`).set(insOwner.auth).expect(404);
    await api().get(`/api/orgs/${bankId}/finance/applications`).set(outsider.auth).expect(404);
    const p = await api().get(`/api/orgs/${bankId}/finance/applications/${appId}`).set(bankStaff.auth).expect(200);
    expect(p.body.applicant.pan).toBe('ABCDE1234F');
    const s = await api().get(`/api/orgs/${bankId}/finance/applications/${appId}`).set(support.auth).expect(200);
    expect(s.body.applicant).toEqual({ fullName: 'Asha Kulkarni', restricted: true });
    expect(await prisma.auditEvent.count({ where: { action: 'finance.application_viewed', entityId: appId } })).toBeGreaterThanOrEqual(2);
  });
  it('uploads documents the partner can review', async () => {
    const r = await api().post(`/api/wealth/applications/${appId}/documents`).set(m.auth).send({ kind: 'PAN', file: PDF }).expect(201);
    const docId = r.body.documents[0].id;
    await api().get(`/api/wealth/documents/${docId}/file`).set(m2.auth).expect(404);
    await api().get(`/api/wealth/documents/${docId}/file`).set(bankStaff.auth).expect(200);
    await api().post(`/api/orgs/${bankId}/finance/documents/${docId}/review`).set(bankStaff.auth).send({ status: 'REJECTED' }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/documents/${docId}/review`).set(bankStaff.auth).send({ status: 'ACCEPTED' }).expect(201);
    await api().delete(`/api/wealth/documents/${docId}`).set(m.auth).expect(400);
  });
  it('runs KYC, needs a full key fact statement, and lets the member accept', async () => {
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 3 * L, rateBps: 1200, tenureMonths: 36, feePaise: 3000_00 }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/kyc`).set(bankStaff.auth).send({ decision: 'INFO_REQUESTED' }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/kyc`).set(bankStaff.auth).send({ decision: 'VERIFIED' }).expect(201);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankStaff.auth).send({ decision: 'OFFER', amountPaise: 3 * L, rateBps: 1200, tenureMonths: 36, feePaise: 3000_00 }).expect(403);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 3 * L, rateBps: 1200, tenureMonths: 36 }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 4 * L, rateBps: 1200, tenureMonths: 36, feePaise: 0 }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 3 * L, rateBps: 2500, tenureMonths: 36, feePaise: 0 }).expect(400);
    const o = await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 2_50_000_00, rateBps: 1250, tenureMonths: 36, feePaise: 2500_00 }).expect(201);
    expect(o.body.offer).toMatchObject({ grievanceOfficer: 'G Officer', coolingOffDays: 3 });
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/complete`).set(bankOwner.auth).send({ reference: 'DSB-1', amountPaise: 2_50_000_00 }).expect(400);
    await api().post(`/api/wealth/applications/${appId}/action`).set(m.auth).send({ action: 'ACCEPT' }).expect(201);
  });
  it('records disbursal by the lender, never more than the offer', async () => {
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/complete`).set(bankOwner.auth).send({ reference: 'DSB-1', amountPaise: 3 * L }).expect(400);
    await api().post(`/api/orgs/${bankId}/finance/applications/${appId}/complete`).set(bankOwner.auth).send({ reference: 'DSB-1', amountPaise: 2_50_000_00 }).expect(201);
    const t = await api().get('/api/wealth/transactions').set(m.auth).expect(200);
    expect(t.body[0]).toMatchObject({ kind: 'DISBURSED', amountPaise: 2_50_000_00, reference: 'DSB-1' });
    await api().post(`/api/wealth/applications/${appId}/action`).set(m.auth).send({ action: 'WITHDRAW' }).expect(400);
  });
  it('expires offers that are not accepted within 7 days', async () => {
    const r = await api().post('/api/wealth/applications').set(m2.auth).send({ ...applicant, fullName: 'Ravi', productId: loanId, amountPaise: 2 * L, tenureMonths: 24 }).expect(400);
    expect(r.body.message).toMatch(/financial profile/);
    await api().put('/api/wealth/profile').set(m2.auth).send(profile).expect(200);
    const a = await api().post('/api/wealth/applications').set(m2.auth).send({ ...applicant, fullName: 'Ravi', productId: loanId, amountPaise: 2 * L, tenureMonths: 24 }).expect(201);
    await api().post(`/api/orgs/${bankId}/finance/applications/${a.body.id}/kyc`).set(bankStaff.auth).send({ decision: 'VERIFIED' }).expect(201);
    await api().post(`/api/orgs/${bankId}/finance/applications/${a.body.id}/offer`).set(bankOwner.auth).send({ decision: 'OFFER', amountPaise: 2 * L, rateBps: 1300, tenureMonths: 24, feePaise: 0 }).expect(201);
    await prisma.financeApplication.update({ where: { id: a.body.id }, data: { offerExpiresAt: new Date(Date.now() - 1000) } });
    const r2 = await api().post(`/api/wealth/applications/${a.body.id}/action`).set(m2.auth).send({ action: 'ACCEPT' }).expect(400);
    expect(r2.body.message).toMatch(/expired/);
    expect((await api().get(`/api/wealth/applications/${a.body.id}`).set(m2.auth).expect(200)).body.status).toBe('EXPIRED');
  });
});

describe('insurance, vault and claims', () => {
  let policyId: string, claimId: string;
  it('sends a health declaration only when the member chooses', async () => {
    const a = await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: healthId, sumInsuredPaise: 7 * L }).expect(400);
    expect(a.body.message).toMatch(/sum-insured/);
    const r = await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: healthId, sumInsuredPaise: 10 * L, healthDeclaration: { tobacco: false, chronic: true }, healthDetails: 'Thyroid, on medication', shareHealthDeclaration: true }).expect(201);
    const view = await api().get(`/api/orgs/${insId}/finance/applications/${r.body.id}`).set(insOwner.auth).expect(200);
    expect(view.body.healthDeclaration).toMatchObject({ answers: { chronic: true } });
    const sup = await api().get(`/api/orgs/${insId}/finance/applications/${r.body.id}`).set(support.auth).expect(200);
    expect(sup.body.healthDeclaration).toBeNull();
    await api().post(`/api/orgs/${insId}/finance/applications/${r.body.id}/kyc`).set(insOwner.auth).send({ decision: 'VERIFIED' }).expect(201);
    await api().post(`/api/orgs/${insId}/finance/applications/${r.body.id}/offer`).set(insOwner.auth).send({ decision: 'OFFER', premiumPaise: 18_000_00, sumInsuredPaise: 10 * L }).expect(201);
    await api().post(`/api/wealth/applications/${r.body.id}/action`).set(m.auth).send({ action: 'ACCEPT' }).expect(201);
    await api().post(`/api/orgs/${insId}/finance/applications/${r.body.id}/complete`).set(insOwner.auth).send({ reference: 'PRM-1' }).expect(400);
    await api().post(`/api/orgs/${insId}/finance/applications/${r.body.id}/complete`).set(insOwner.auth).send({ reference: 'PRM-1', policyNumber: 'POL-1', startDate: new Date().toISOString(), endDate: new Date(Date.now() + 365 * DAY).toISOString() }).expect(201);
    const v = await api().get('/api/wealth/policies').set(m.auth).expect(200);
    const pol = v.body.find((p: { policyNumber: string }) => p.policyNumber === 'POL-1');
    expect(pol).toMatchObject({ source: 'HNW', sumInsuredPaise: 10 * L, premiumPaise: 18_000_00 });
    policyId = pol.id;
    await api().delete(`/api/wealth/policies/${policyId}`).set(m.auth).expect(400);
  });
  it('keeps hand-added policies in the vault, but routes their claims to the insurer', async () => {
    const ext = await api().post('/api/wealth/policies').set(m.auth).send({ kind: 'TERM_LIFE', insurerName: 'Other Life', policyNumber: 'TL-1', sumInsuredPaise: 100 * L, premiumPaise: 12_000_00, startDate: new Date(Date.now() - 100 * DAY).toISOString(), endDate: new Date(Date.now() + 20 * DAY).toISOString() }).expect(201);
    expect(ext.body.renewal.due).toBe(true);
    const c = await api().post('/api/wealth/claims').set(m.auth).send({ policyId: ext.body.id, type: 'REIMBURSEMENT', hospitalName: 'City Hospital', admissionDate: new Date().toISOString(), amountPaise: 10_000_00, reason: 'Test', consent: true }).expect(400);
    expect(c.body.message).toMatch(/isn’t on HNW/);
    await api().delete(`/api/wealth/policies/${ext.body.id}`).set(m.auth).expect(200);
  });
  it('tracks a claim through the insurer’s decision and payment', async () => {
    await api().post('/api/wealth/claims').set(m.auth).send({ policyId, type: 'CASHLESS', hospitalName: 'City Hospital', admissionDate: new Date().toISOString(), amountPaise: 20 * L, reason: 'Planned surgery', consent: true }).expect(400);
    const c = await api().post('/api/wealth/claims').set(m.auth).send({ policyId, type: 'CASHLESS', hospitalName: 'City Hospital', admissionDate: new Date().toISOString(), amountPaise: 80_000_00, reason: 'Planned surgery', consent: true }).expect(201);
    claimId = c.body.id;
    const row = await prisma.insuranceClaim.findUnique({ where: { id: claimId } });
    expect(row!.cipher).not.toContain('Planned surgery');
    await api().post(`/api/orgs/${bankId}/finance/claims/${claimId}`).set(bankOwner.auth).send({ status: 'UNDER_REVIEW' }).expect(404);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'SETTLED', reference: 'X' }).expect(400);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'DOCS_REQUESTED' }).expect(400);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'DOCS_REQUESTED', note: 'Send the hospital estimate.' }).expect(201);
    await api().post(`/api/wealth/claims/${claimId}/action`).set(m.auth).send({ action: 'RESPOND', note: 'Uploaded to the insurer portal' }).expect(201);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'APPROVED', approvedPaise: 70_000_00 }).expect(400);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'PARTIALLY_APPROVED', approvedPaise: 70_000_00, note: 'Consumables are excluded.' }).expect(201);
    await api().post(`/api/orgs/${insId}/finance/claims/${claimId}`).set(insOwner.auth).send({ status: 'SETTLED', reference: 'NEFT-9' }).expect(201);
    const mine = await api().get('/api/wealth/claims').set(m.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ status: 'SETTLED', approvedPaise: 70_000_00 });
    const t = await api().get('/api/wealth/transactions').set(m.auth).expect(200);
    expect(t.body.map((e: { kind: string }) => e.kind)).toEqual(expect.arrayContaining(['CLAIM_SETTLED', 'PREMIUM_PAID', 'DISBURSED']));
  });
  it('flags claims left undecided for 30 days', async () => {
    const c = await api().post('/api/wealth/claims').set(m.auth).send({ policyId, type: 'REIMBURSEMENT', hospitalName: 'City Hospital', admissionDate: new Date().toISOString(), amountPaise: 10_000_00, reason: 'Day care', consent: true }).expect(201);
    await prisma.insuranceClaim.update({ where: { id: c.body.id }, data: { clockFrom: new Date(Date.now() - 31 * DAY) } });
    const list = await api().get(`/api/orgs/${insId}/finance/claims`).set(insOwner.auth).expect(200);
    expect(list.body.find((x: { id: string }) => x.id === c.body.id).overdue).toBe(true);
    const o = await api().get(`/api/orgs/${insId}/finance/overview`).set(insOwner.auth).expect(200);
    expect(o.body.queue.claimsOverdue).toBe(1);
  });
});

describe('leads, advice, goals and analytics', () => {
  it('shares contact details only while consent is live', async () => {
    const fd = await api().post(`/api/orgs/${bankId}/finance/products`).set(bankOwner.auth).send({ subtype: 'FIXED_DEPOSIT', name: 'Test FD', summary: 'A simple fixed deposit.', minRateBps: 650, maxRateBps: 700, riskLevel: 'LOW', minAge: 18, maxAge: 99 }).expect(201);
    await api().post(`/api/orgs/${bankId}/finance/products/${fd.body.id}/action`).set(bankOwner.auth).send({ action: 'SUBMIT' }).expect(201);
    await api().post(`/api/admin/finance/products/${fd.body.id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(201);
    const l = await api().post('/api/wealth/leads').set(m.auth).send({ productId: fd.body.id, consent: true }).expect(201);
    await api().post('/api/wealth/leads').set(m.auth).send({ productId: fd.body.id, consent: true }).expect(409);
    let leads = await api().get(`/api/orgs/${bankId}/finance/leads`).set(bankStaff.auth).expect(200);
    expect(leads.body[0].contact.phone).toBe('9876501234');
    await api().delete(`/api/wealth/leads/${l.body.id}`).set(m.auth).expect(200);
    leads = await api().get(`/api/orgs/${bankId}/finance/leads`).set(bankStaff.auth).expect(200);
    expect(leads.body[0]).toMatchObject({ status: 'WITHDRAWN', contact: null });
    expect((await prisma.financeLead.findUnique({ where: { id: l.body.id } }))!.cipher).not.toContain('9876501234');
  });
  it('books an adviser session that the adviser confirms', async () => {
    const advOwner = await makeUser(app);
    const advId = (await makeVerifiedOrg(advOwner.user.id, 'FINANCIAL_PARTNER', { name: 'Test Adviser' })).id;
    await api().put(`/api/orgs/${advId}/finance/profile`).set(advOwner.auth).send({ kind: 'INVESTMENT_ADVISER', registrationNo: 'INA-1', grievanceOfficer: 'G Officer', grievanceEmail: 'g@adv.test', grievancePhone: '1800000002' }).expect(200);
    const p = await api().post(`/api/orgs/${advId}/finance/products`).set(advOwner.auth).send({ subtype: 'FINANCIAL_PLANNING', name: 'Plan session', summary: 'An hour on your goals.', sessionFeePaise: 2000_00, sessionMinutes: 60, minAge: 18, maxAge: 99 }).expect(201);
    await api().post(`/api/orgs/${advId}/finance/products/${p.body.id}/action`).set(advOwner.auth).send({ action: 'SUBMIT' }).expect(201);
    await api().post(`/api/admin/finance/products/${p.body.id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(201);
    await api().post('/api/wealth/applications').set(m.auth).send({ ...applicant, productId: p.body.id }).expect(400);
    const b = await api().post('/api/wealth/advisor-bookings').set(m.auth).send({ productId: p.body.id, topic: 'Plan for school fees', preferredDate: new Date(Date.now() + 3 * DAY).toISOString(), preferredSlot: 'EVENING', consent: true }).expect(201);
    await api().post(`/api/orgs/${advId}/finance/bookings/${b.body.id}`).set(advOwner.auth).send({ status: 'CONFIRMED' }).expect(400);
    await api().post(`/api/orgs/${advId}/finance/bookings/${b.body.id}`).set(advOwner.auth).send({ status: 'CONFIRMED', scheduledAt: new Date(Date.now() + 3 * DAY).toISOString() }).expect(201);
    const mine = await api().get('/api/wealth/advisor-bookings').set(m.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ status: 'CONFIRMED', topic: 'Plan for school fees' });
  });
  it('tracks savings goals without holding any money', async () => {
    await api().post('/api/wealth/goals').set(m.auth).send({ name: 'Emergency', kind: 'EMERGENCY_FUND', targetPaise: 3 * L, savedPaise: 1 * L, targetDate: new Date(Date.now() - DAY).toISOString() }).expect(400);
    const g = await api().post('/api/wealth/goals').set(m.auth).send({ name: 'Emergency', kind: 'EMERGENCY_FUND', targetPaise: 3 * L, savedPaise: 1 * L, targetDate: new Date(Date.now() + 200 * DAY).toISOString() }).expect(201);
    expect(g.body.pct).toBe(33);
    const u = await api().patch(`/api/wealth/goals/${g.body.id}`).set(m.auth).send({ savedPaise: 3 * L }).expect(200);
    expect(u.body.status).toBe('DONE');
    await api().patch(`/api/wealth/goals/${g.body.id}`).set(m2.auth).send({ savedPaise: 0 }).expect(404);
  });
  it('reports partner analytics and the admin view', async () => {
    const a = await api().get(`/api/orgs/${bankId}/finance/analytics`).set(bankOwner.auth).expect(200);
    expect(a.body.funnel).toMatchObject({ applications: 2, completed: 1 });
    expect(a.body.months).toHaveLength(12);
    const d = await api().get('/api/wealth/dashboard').set(m.auth).expect(200);
    expect(d.body.cover.health).toBe(10 * L);
    const ap = await api().get('/api/admin/finance/partners').set(admin.auth).expect(200);
    expect(ap.body.find((p: { id: string }) => p.id === insId).overdueClaims).toBe(1);
  });
});
