import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, resetDb, prisma, makeUser, makeVerifiedOrg, makeActiveResource, makeProfessional, addMember, at, patient, attestAll } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());

beforeAll(async () => {
  app = await createApp();
  await resetDb();
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('auth & sessions', () => {
  it('registers, reads profile, and revokes the session on logout', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'New Member', email: 'new.member@example.test', password: 'Secure-pass-123', acceptTerms: true }).expect(201);
    const auth = { Authorization: `Bearer ${res.body.token}` };
    const me = await api().get('/api/me').set(auth).expect(200);
    expect(me.body.email).toBe('new.member@example.test');
    expect(me.body.platformRole).toBe('MEMBER');
    await api().post('/api/auth/logout').set(auth).expect(200);
    await api().get('/api/me').set(auth).expect(401);
  });

  it('rejects wrong passwords, weak passwords and duplicate emails', async () => {
    await api().post('/api/auth/login').send({ email: 'new.member@example.test', password: 'wrong-password-1' }).expect(401);
    await api().post('/api/auth/register').send({ name: 'Weak', email: 'weak@example.test', password: 'short', acceptTerms: true }).expect(400);
    await api().post('/api/auth/register').send({ name: 'Dup', email: 'new.member@example.test', password: 'Secure-pass-123', acceptTerms: true }).expect(409);
  });

  it('sets an httpOnly session cookie', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'new.member@example.test', password: 'Secure-pass-123' }).expect(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/hnw_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('rate-limits repeated login attempts', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await api().post('/api/auth/login').send({ email: 'brute@example.test', password: 'guess-guess-1' })).status);
    expect(codes).toContain(429);
  });
});

describe('provider onboarding & verification', () => {
  it('requires licences before submission and verified licences before approval', async () => {
    const owner = await makeUser(app);
    const admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
    const reg = await api()
      .post('/api/providers')
      .set(owner.auth)
      .send({ type: 'HOSPITAL', legalName: 'Sample Care Hospital Pvt Ltd', displayName: 'Sample Care Hospital', contactEmail: 'ops@sample.test', contactPhone: '9876543210', addressLine: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' })
      .expect(201);
    const orgId = reg.body.id;
    expect(reg.body.verificationStatus).toBe('DRAFT');

    const fail = await api().post(`/api/orgs/${orgId}/submit-verification`).set(owner.auth).expect(400);
    expect(fail.body.missing).toEqual(expect.arrayContaining(['CLINICAL_ESTABLISHMENT_REGISTRATION', 'FIRE_NOC']));

    const credIds: string[] = [];
    for (const type of ['CLINICAL_ESTABLISHMENT_REGISTRATION', 'FIRE_NOC', 'BIOMEDICAL_WASTE_AUTHORIZATION']) {
      const c = await api().post(`/api/orgs/${orgId}/credentials`).set(owner.auth).send({ type, number: `NUM-${type}`, issuingAuthority: 'State Authority', expiresAt: new Date(Date.now() + 400 * 86_400_000).toISOString() }).expect(201);
      credIds.push(c.body.id);
    }
    await api().post(`/api/orgs/${orgId}/submit-verification`).set(owner.auth).expect(200);

    // Members cannot use admin endpoints.
    await api().post(`/api/admin/orgs/${orgId}/review`).set(owner.auth).send({ decision: 'APPROVE' }).expect(403);
    // Admin cannot approve until each licence is verified.
    await api().post(`/api/admin/orgs/${orgId}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(422);
    for (const id of credIds) await api().post(`/api/admin/credentials/${id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(200);
    const ok = await api().post(`/api/admin/orgs/${orgId}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(200);
    expect(ok.body.verificationStatus).toBe('VERIFIED');

    const audit = await prisma.auditEvent.findMany({ where: { orgId } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['provider.register', 'credential.submit', 'admin.org.approve']));
  });

  it('blocks listing approval until resource documents are verified, then lists it in search', async () => {
    const owner = await makeUser(app);
    const admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
    const org = await makeVerifiedOrg(owner.user.id, 'HOSPITAL', { city: 'Nashik' });
    const created = await api()
      .post(`/api/orgs/${org.id}/resources`)
      .set(owner.auth)
      .send({ kind: 'OT_SUITE', title: 'Modular OT 3', capacity: 1, specialties: ['Orthopaedics'], attributes: { otClass: 'MODULAR', laminarFlow: true }, pricing: [{ unit: 'HOUR', ratePaise: 1_200_000, minUnits: 2 }] })
      .expect(201);
    const id = created.body.id;
    // OT cannot opt in to B2C
    await api().patch(`/api/orgs/${org.id}/resources/${id}`).set(owner.auth).send({ b2cEnabled: true }).expect(400);
    await api().post(`/api/orgs/${org.id}/resources/${id}/submit`).set(owner.auth).expect(200);
    const blocked = await api().post(`/api/admin/resources/${id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(422);
    expect(blocked.body.problems.join(' ')).toMatch(/OT_STERILITY_REPORT/);
    for (const type of ['OT_STERILITY_REPORT', 'INFECTION_CONTROL_AUDIT']) {
      const c = await api().post(`/api/orgs/${org.id}/credentials`).set(owner.auth).send({ type, number: 'X-001', issuingAuthority: 'Infection Control Committee', resourceId: id, expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString() }).expect(201);
      await api().post(`/api/admin/credentials/${c.body.id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(200);
    }
    await api().post(`/api/admin/resources/${id}/review`).set(admin.auth).send({ decision: 'APPROVE' }).expect(200);
    await api().post(`/api/orgs/${org.id}/resources/${id}/availability/recurring`).set(owner.auth).send({ fromDate: new Date(Date.now() + 86_400_000).toISOString(), toDate: new Date(Date.now() + 15 * 86_400_000).toISOString(), weekdays: [0, 1, 2, 3, 4, 5, 6], startTime: '08:00', endTime: '20:00' }).expect(201);

    const search = await api().get('/api/marketplace/search').query({ vertical: 'OPERATION_THEATRE', city: 'nashik' }).expect(200);
    expect(search.body.results.map((r: { id: string }) => r.id)).toContain(id);
    const detail = await api().get(`/api/marketplace/resources/${id}`).expect(200);
    expect(detail.body.eligibility.MEMBER.eligible).toBe(false);
    expect(detail.body.checklistPreview.ORGANIZATION.length).toBeGreaterThan(5);
  });
});

describe('B2B operation theatre engagement — full lifecycle', () => {
  it('enforces compliance, signs agreement, collects payments, settles with a balanced ledger', async () => {
    const provOwner = await makeUser(app);
    const reqOwner = await makeUser(app);
    const viewer = await makeUser(app);
    const admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
    const provider = await makeVerifiedOrg(provOwner.user.id, 'HOSPITAL', { state: 'Maharashtra' });
    const requester = await makeVerifiedOrg(reqOwner.user.id, 'HOSPITAL', { state: 'Karnataka', name: 'Requesting Hospital' });
    await addMember(provider.id, viewer.user.id, 'VIEWER');
    const ot = await makeActiveResource(provider.id, 'OT_SUITE', { ratePaise: 1_500_000, advanceBps: 3000 });
    const member = await makeUser(app);

    // B2C is never allowed for OT
    await api().post('/api/bookings').set(member.auth).send({ resourceId: ot.id, pricingPlanId: ot.pricing[0].id, requesterType: 'MEMBER', startsAt: at(48), endsAt: at(51), purpose: 'Knee surgery', patient, acknowledgedNotices: true }).expect(403);

    const created = await api()
      .post('/api/bookings')
      .set(reqOwner.auth)
      .send({ resourceId: ot.id, pricingPlanId: ot.pricing[0].id, requesterType: 'ORGANIZATION', requesterOrgId: requester.id, startsAt: at(20), endsAt: at(23), purpose: 'Elective total knee replacement by visiting team', acknowledgedNotices: true })
      .expect(201);
    const id = created.body.id;
    expect(created.body.status).toBe('REQUESTED');
    expect(created.body.totalPaise).toBe(4_500_000);
    expect(created.body.advancePaise).toBe(1_350_000);

    // Viewer cannot approve; approval is blocked by checklist gaps
    await api().post(`/api/bookings/${id}/approve`).set(viewer.auth).expect(403);
    const gaps = await api().post(`/api/bookings/${id}/approve`).set(provOwner.auth).expect(422);
    expect(gaps.body.gaps.map((g: { code: string }) => g.code)).toEqual(expect.arrayContaining(['OPERATING_SURGEON_CREDENTIALS', 'OT_STAFFING_CONFIRMED', 'OT_INFECTION_CONTROL']));

    // Parties can only attest their own items; system items cannot be self-attested; references are mandatory
    await api().post(`/api/bookings/${id}/checklist`).set(reqOwner.auth).send({ items: [{ code: 'OT_STAFFING_CONFIRMED', satisfied: true, reference: 'x' }] }).expect(403);
    await api().post(`/api/bookings/${id}/checklist`).set(provOwner.auth).send({ items: [{ code: 'PROVIDER_FACILITY_LICENSED', satisfied: true }] }).expect(403);
    await api().post(`/api/bookings/${id}/checklist`).set(reqOwner.auth).send({ items: [{ code: 'OPERATING_SURGEON_CREDENTIALS', satisfied: true }] }).expect(400);

    await attestAll(app, reqOwner.auth, id, 'REQUESTER');
    await attestAll(app, provOwner.auth, id, 'PROVIDER');
    const approved = await api().post(`/api/bookings/${id}/approve`).set(provOwner.auth).expect(200);
    expect(approved.body.status).toBe('CONTRACT_PENDING');
    expect(approved.body.contract.number).toMatch(/^HNW-SA-/);
    expect(JSON.stringify(approved.body.contract.body)).toMatch(/No guarantee of emergency availability/);

    await api().post(`/api/bookings/${id}/pay`).set(reqOwner.auth).send({ purpose: 'ADVANCE', idempotencyKey: `adv-${id}` }).expect(409);
    await api().post(`/api/bookings/${id}/contract/accept`).set(provOwner.auth).expect(200);
    const signed = await api().post(`/api/bookings/${id}/contract/accept`).set(reqOwner.auth).expect(200);
    expect(signed.body.status).toBe('PAYMENT_PENDING');
    expect(signed.body.contract.status).toBe('SIGNED');

    // Failed payment leaves the booking unchanged
    const failed = await api().post(`/api/bookings/${id}/pay`).set(reqOwner.auth).send({ purpose: 'ADVANCE', idempotencyKey: `adv-fail-${id}`, simulateFailure: true }).expect(200);
    expect(failed.body.payment.status).toBe('FAILED');
    expect(failed.body.booking.status).toBe('PAYMENT_PENDING');

    const paid = await api().post(`/api/bookings/${id}/pay`).set(reqOwner.auth).send({ purpose: 'ADVANCE', idempotencyKey: `adv-${id}` }).expect(200);
    expect(paid.body.booking.status).toBe('CONFIRMED');
    expect(paid.body.booking.paidPaise).toBe(1_350_000);
    // Idempotent replay does not double-charge
    const replay = await api().post(`/api/bookings/${id}/pay`).set(reqOwner.auth).send({ purpose: 'ADVANCE', idempotencyKey: `adv-${id}` }).expect(200);
    expect(replay.body.booking.paidPaise).toBe(1_350_000);

    await api().post(`/api/bookings/${id}/start`).set(provOwner.auth).expect(200);
    const done = await api().post(`/api/bookings/${id}/complete`).set(provOwner.auth).send({ note: 'Procedure completed uneventfully' }).expect(200);
    expect(done.body.status).toBe('COMPLETED');
    const taxInvoice = done.body.invoices.find((i: { kind: string }) => i.kind === 'TAX_INVOICE');
    expect(taxInvoice.totalPaise).toBe(4_500_000);
    const inv = await api().get(`/api/invoices/${taxInvoice.id}`).set(reqOwner.auth).expect(200);
    expect(inv.body.number).toMatch(/^HNW\/INV\//);

    // Settlement blocked until balance is paid
    await api().post(`/api/admin/bookings/${id}/settle`).set(admin.auth).expect(409);
    await api().post(`/api/bookings/${id}/pay`).set(reqOwner.auth).send({ purpose: 'BALANCE', idempotencyKey: `bal-${id}` }).expect(200);

    await api().post(`/api/bookings/${id}/rating`).set(provOwner.auth).send({ overall: 5, quality: 5, punctuality: 5, compliance: 5, communication: 5 }).expect(403);
    await api().post(`/api/bookings/${id}/rating`).set(reqOwner.auth).send({ overall: 4, quality: 5, punctuality: 4, compliance: 5, communication: 4, comment: 'Well-run theatre' }).expect(201);
    await api().post(`/api/bookings/${id}/rating`).set(reqOwner.auth).send({ overall: 4, quality: 5, punctuality: 4, compliance: 5, communication: 4 }).expect(409);

    const settlement = await api().post(`/api/admin/bookings/${id}/settle`).set(admin.auth).expect(200);
    expect(settlement.body.grossPaise).toBe(4_500_000);
    expect(settlement.body.commissionPaise).toBe(450_000); // 10%
    expect(settlement.body.commissionGstPaise).toBe(81_000); // 18% of commission
    expect(settlement.body.netPaise).toBe(4_500_000 - 450_000 - 81_000);

    const final = await api().get(`/api/bookings/${id}`).set(reqOwner.auth).expect(200);
    expect(final.body.status).toBe('SETTLED');
    // Commission invoice is visible to the provider and admin only
    expect(final.body.invoices.some((i: { kind: string }) => i.kind === 'COMMISSION_INVOICE')).toBe(false);
    const provView = await api().get(`/api/bookings/${id}`).set(provOwner.auth).expect(200);
    expect(provView.body.invoices.some((i: { kind: string }) => i.kind === 'COMMISSION_INVOICE')).toBe(true);

    const tb = await api().get('/api/admin/ledger/trial-balance').set(admin.auth).expect(200);
    expect(tb.body.balanced).toBe(true);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: provider.id } });
    expect(org.ratingAvg).toBe(4);

    const perf = await api().get(`/api/orgs/${provider.id}/performance`).set(provOwner.auth).expect(200);
    expect(perf.body.ratings.count).toBe(1);
    expect(perf.body.acceptanceRate).toBe(100);
    const analytics = await api().get(`/api/orgs/${provider.id}/analytics`).set(provOwner.auth).expect(200);
    expect(analytics.body.utilization[0].bookedUnitHours).toBe(3);
  });
});

describe('booking concurrency', () => {
  it('never double-books a single-capacity resource under concurrent approvals', async () => {
    const provOwner = await makeUser(app);
    const provider = await makeVerifiedOrg(provOwner.user.id, 'HOSPITAL');
    const ot = await makeActiveResource(provider.id, 'OT_SUITE');
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const req = await makeUser(app);
      const org = await makeVerifiedOrg(req.user.id, 'HOSPITAL');
      const b = await api().post('/api/bookings').set(req.auth).send({ resourceId: ot.id, pricingPlanId: ot.pricing[0].id, requesterType: 'ORGANIZATION', requesterOrgId: org.id, startsAt: at(72), endsAt: at(75), purpose: 'Concurrent request test', acknowledgedNotices: true }).expect(201);
      await attestAll(app, req.auth, b.body.id, 'REQUESTER');
      await attestAll(app, provOwner.auth, b.body.id, 'PROVIDER');
      ids.push(b.body.id);
    }
    const results = await Promise.all(ids.map((id) => api().post(`/api/bookings/${id}/approve`).set(provOwner.auth)));
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 200)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(3);
    const held = await prisma.booking.count({ where: { resourceId: ot.id, status: 'CONTRACT_PENDING' } });
    expect(held).toBe(1);
  });

  it('allocates multi-unit bed capacity without exceeding it', async () => {
    const provOwner = await makeUser(app);
    const provider = await makeVerifiedOrg(provOwner.user.id, 'HOSPITAL');
    const beds = await makeActiveResource(provider.id, 'BED_POOL', { capacity: 3, unit: 'DAY', attributes: { bedType: 'ICU' } });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const req = await makeUser(app);
      const org = await makeVerifiedOrg(req.user.id, 'HOSPITAL');
      const b = await api().post('/api/bookings').set(req.auth).send({ resourceId: beds.id, pricingPlanId: beds.pricing[0].id, requesterType: 'ORGANIZATION', requesterOrgId: org.id, quantity: 2, startsAt: at(24), endsAt: at(96), purpose: 'Transfer of ICU patients', patient, acknowledgedNotices: true }).expect(201);
      await attestAll(app, req.auth, b.body.id, 'REQUESTER');
      await api().post(`/api/bookings/${b.body.id}/verify-bed`).set(provOwner.auth).expect(200);
      await attestAll(app, provOwner.auth, b.body.id, 'PROVIDER');
      ids.push(b.body.id);
    }
    const results = await Promise.all(ids.map((id) => api().post(`/api/bookings/${id}/approve`).set(provOwner.auth)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1); // 2 + 2 > 3
  });
});

describe('B2C hospital bed request', () => {
  it('requires hospital verification before approval and fresh re-verification before admission', async () => {
    const provOwner = await makeUser(app);
    const provider = await makeVerifiedOrg(provOwner.user.id, 'HOSPITAL');
    const beds = await makeActiveResource(provider.id, 'BED_POOL', { capacity: 10, unit: 'DAY', b2cEnabled: true, attributes: { bedType: 'PRIVATE' }, ratePaise: 800_000 });
    const member = await makeUser(app);

    await api().post('/api/bookings').set(member.auth).send({ resourceId: beds.id, pricingPlanId: beds.pricing[0].id, requesterType: 'MEMBER', startsAt: at(24), endsAt: at(72), purpose: 'Planned admission', acknowledgedNotices: true }).expect(400); // patient missing

    const b = await api().post('/api/bookings').set(member.auth).send({ resourceId: beds.id, pricingPlanId: beds.pricing[0].id, requesterType: 'MEMBER', startsAt: at(24), endsAt: at(72), urgency: 'URGENT', purpose: 'Planned admission advised by treating physician', patient, acknowledgedNotices: true }).expect(201);
    const id = b.body.id;

    // Patient data is encrypted at rest
    const row = await prisma.bookingPatientInfo.findUniqueOrThrow({ where: { bookingId: id } });
    expect(row.ciphertext).not.toContain('Asha');

    await attestAll(app, member.auth, id, 'REQUESTER');
    await attestAll(app, provOwner.auth, id, 'PROVIDER');
    const blocked = await api().post(`/api/bookings/${id}/approve`).set(provOwner.auth).expect(422);
    expect(blocked.body.gaps.map((g: { code: string }) => g.code)).toEqual(['BED_VERIFIED_BY_HOSPITAL']);
    await api().post(`/api/bookings/${id}/verify-bed`).set(member.auth).expect(403);
    await api().post(`/api/bookings/${id}/verify-bed`).set(provOwner.auth).expect(200);
    await api().post(`/api/bookings/${id}/approve`).set(provOwner.auth).expect(200);
    await api().post(`/api/bookings/${id}/contract/accept`).set(member.auth).expect(200);
    await api().post(`/api/bookings/${id}/contract/accept`).set(provOwner.auth).expect(200);
    const paid = await api().post(`/api/bookings/${id}/pay`).set(member.auth).send({ purpose: 'ADVANCE', idempotencyKey: `bed-${id}` }).expect(200);
    expect(paid.body.booking.status).toBe('AWAITING_ADMISSION_CONFIRMATION');

    // Simulate the earlier verification going stale
    await prisma.booking.update({ where: { id }, data: { bedVerifiedAt: new Date(Date.now() - 3 * 3_600_000) } });
    await api().post(`/api/bookings/${id}/confirm-admission`).set(provOwner.auth).expect(422);
    await api().post(`/api/bookings/${id}/verify-bed`).set(provOwner.auth).expect(200);
    const confirmed = await api().post(`/api/bookings/${id}/confirm-admission`).set(provOwner.auth).expect(200);
    expect(confirmed.body.status).toBe('CONFIRMED');
    expect(confirmed.body.patient.patientName).toBe('Asha Sample');
    expect(confirmed.body.notices.join(' ')).toMatch(/never guaranteed/);
    // Confirming a member's bed opens a hospital stay record for the pre-admission steps
    const stay = await prisma.admission.findUniqueOrThrow({ where: { bookingId: id } });
    expect(stay).toMatchObject({ status: 'PRE_ADMISSION', source: 'BED_BOOKING', userId: member.user.id, hospitalOrgId: provider.id });
    expect(stay.patientCipher).not.toContain('Asha');
    await api().post(`/api/admissions/${stay.id}/cancel`).set(member.auth).send({ reason: 'Changed plans' }).expect(400);

    // Platform support can see the booking but not the patient's clinical details
    const support = await makeUser(app, { role: 'SUPPORT_AGENT' });
    const sv = await api().get(`/api/bookings/${id}`).set(support.auth).expect(200);
    expect(sv.body.patient).toEqual({ restricted: true });
    // Unrelated users get 404
    const stranger = await makeUser(app);
    await api().get(`/api/bookings/${id}`).set(stranger.auth).expect(404);

    const mine = await api().get('/api/bookings/mine').set(member.auth).expect(200);
    expect(mine.body.map((x: { id: string }) => x.id)).toContain(id);
  });

  it('blocks B2C for doctor hiring but allows home nursing', async () => {
    const agencyOwner = await makeUser(app);
    const agency = await makeVerifiedOrg(agencyOwner.user.id, 'STAFFING_AGENCY');
    const surgeon = await makeProfessional(agency.id, 'SURGEON');
    const nurse = await makeProfessional(agency.id, 'NURSE');
    const sRes = await makeActiveResource(agency.id, 'STAFF_PROFESSIONAL', { professionalId: surgeon.id, attributes: { staffRole: 'SURGEON' }, b2cEnabled: false });
    const nRes = await makeActiveResource(agency.id, 'STAFF_PROFESSIONAL', { professionalId: nurse.id, attributes: { staffRole: 'NURSE' }, b2cEnabled: true, unit: 'DAY' });
    const member = await makeUser(app);
    await api().post('/api/bookings').set(member.auth).send({ resourceId: sRes.id, pricingPlanId: sRes.pricing[0].id, requesterType: 'MEMBER', startsAt: at(30), endsAt: at(34), purpose: 'Need a surgeon', patient, acknowledgedNotices: true }).expect(403);
    const ok = await api().post('/api/bookings').set(member.auth).send({ resourceId: nRes.id, pricingPlanId: nRes.pricing[0].id, requesterType: 'MEMBER', startsAt: at(30), endsAt: at(30 + 72), purpose: 'Home nursing after discharge', patient, acknowledgedNotices: true }).expect(201);
    const codes = (await prisma.bookingChecklistItem.findMany({ where: { bookingId: ok.body.id } })).map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining(['PROFESSIONAL_CREDENTIALS_VERIFIED', 'CARE_PLAN']));

    // Expired professional credential blocks approval
    await prisma.credential.updateMany({ where: { professionalId: nurse.id }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
    await attestAll(app, member.auth, ok.body.id, 'REQUESTER');
    await attestAll(app, agencyOwner.auth, ok.body.id, 'PROVIDER');
    const blocked = await api().post(`/api/bookings/${ok.body.id}/approve`).set(agencyOwner.auth).expect(422);
    expect(blocked.body.gaps.map((g: { code: string }) => g.code)).toContain('PROFESSIONAL_CREDENTIALS_VERIFIED');
  });
});

describe('cancellations, refunds and disputes', () => {
  async function confirmedBooking(hoursAhead: number) {
    const provOwner = await makeUser(app);
    const provider = await makeVerifiedOrg(provOwner.user.id, 'DIAGNOSTIC_LAB');
    const lab = await makeActiveResource(provider.id, 'LAB_TEST_CAPACITY', { b2cEnabled: true, unit: 'PROCEDURE', ratePaise: 200_000, advanceBps: 10_000 });
    const member = await makeUser(app);
    const b = await api().post('/api/bookings').set(member.auth).send({ resourceId: lab.id, pricingPlanId: lab.pricing[0].id, requesterType: 'MEMBER', startsAt: at(hoursAhead), endsAt: at(hoursAhead + 1), procedureCount: 5, purpose: 'Annual blood panel', patient, acknowledgedNotices: true }).expect(201);
    const id = b.body.id;
    await attestAll(app, member.auth, id, 'REQUESTER');
    await attestAll(app, provOwner.auth, id, 'PROVIDER');
    await api().post(`/api/bookings/${id}/approve`).set(provOwner.auth).expect(200);
    await api().post(`/api/bookings/${id}/contract/accept`).set(member.auth).expect(200);
    await api().post(`/api/bookings/${id}/contract/accept`).set(provOwner.auth).expect(200);
    await api().post(`/api/bookings/${id}/pay`).set(member.auth).send({ purpose: 'ADVANCE', idempotencyKey: `lab-${id}` }).expect(200);
    return { id, provOwner, member };
  }

  it('applies the agreed tier on requester cancellation and issues a credit note', async () => {
    const { id, member } = await confirmedBooking(48); // 24–72h → 50% under MODERATE
    const res = await api().post(`/api/bookings/${id}/cancel`).set(member.auth).send({ reason: 'Plans changed' }).expect(200);
    expect(res.body.status).toBe('CANCELLED');
    expect(res.body.paidPaise).toBe(1_000_000);
    expect(res.body.refundedPaise).toBe(500_000);
    expect(res.body.invoices.some((i: { kind: string }) => i.kind === 'CREDIT_NOTE')).toBe(true);
    await api().post(`/api/bookings/${id}/cancel`).set(member.auth).send({ reason: 'again' }).expect(409);
  });

  it('refunds in full when the provider cancels', async () => {
    const { id, provOwner } = await confirmedBooking(12);
    const res = await api().post(`/api/bookings/${id}/cancel`).set(provOwner.auth).send({ reason: 'Analyser breakdown' }).expect(200);
    expect(res.body.refundedPaise).toBe(res.body.paidPaise);
    expect(res.body.cancelledBy).toBe('PROVIDER');
  });

  it('holds settlement while a dispute is open and refunds on resolution', async () => {
    const { id, provOwner, member } = await confirmedBooking(20);
    const admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
    await api().post(`/api/bookings/${id}/start`).set(provOwner.auth).expect(200);
    await api().post(`/api/bookings/${id}/complete`).set(provOwner.auth).send({}).expect(200);
    const d = await api().post(`/api/bookings/${id}/disputes`).set(member.auth).send({ reason: 'QUALITY', description: 'Two of the five reports were delayed by a week', claimedPaise: 400_000 }).expect(201);
    await api().post(`/api/bookings/${id}/disputes`).set(member.auth).send({ reason: 'OTHER', description: 'duplicate dispute attempt' }).expect(409);
    await api().post(`/api/admin/bookings/${id}/settle`).set(admin.auth).expect(409);
    await api().post(`/api/admin/disputes/${d.body.id}/assign`).set(admin.auth).expect(200);
    const resolved = await api().post(`/api/admin/disputes/${d.body.id}/resolve`).set(admin.auth).send({ outcome: 'REFUND_PARTIAL', refundPaise: 400_000, resolutionNote: 'Turnaround SLA missed for two tests' }).expect(200);
    expect(resolved.body.refundPaise).toBe(400_000);
    const s = await api().post(`/api/admin/bookings/${id}/settle`).set(admin.auth).expect(200);
    expect(s.body.grossPaise).toBe(600_000);
    const tb = await api().get('/api/admin/ledger/trial-balance').set(admin.auth).expect(200);
    expect(tb.body.balanced).toBe(true);
  });
});

describe('availability management & real-time census', () => {
  it('rejects overlapping open windows, blocks dates and keeps census within capacity', async () => {
    const owner = await makeUser(app);
    const org = await makeVerifiedOrg(owner.user.id, 'HOSPITAL');
    const beds = await makeActiveResource(org.id, 'BED_POOL', { capacity: 20, unit: 'DAY', attributes: { bedType: 'GENERAL_WARD' }, windowDays: 5 });
    await api().post(`/api/orgs/${org.id}/resources/${beds.id}/availability`).set(owner.auth).send({ startsAt: at(24), endsAt: at(48) }).expect(409);
    await api().post(`/api/orgs/${org.id}/resources/${beds.id}/availability`).set(owner.auth).send({ startsAt: at(24), endsAt: at(30), kind: 'BLOCKED', note: 'Ward maintenance' }).expect(201);
    const search = await api().get('/api/marketplace/search').query({ vertical: 'HOSPITAL_BED', from: at(25).toISOString(), to: at(28).toISOString() }).expect(200);
    expect(search.body.results.map((r: { id: string }) => r.id)).not.toContain(beds.id);
    await api().post(`/api/orgs/${org.id}/resources/${beds.id}/census`).set(owner.auth).send({ availableUnits: 25 }).expect(400);
    await api().post(`/api/orgs/${org.id}/resources/${beds.id}/census`).set(owner.auth).send({ availableUnits: 7 }).expect(200);
    const detail = await api().get(`/api/marketplace/resources/${beds.id}`).expect(200);
    expect(detail.body.census.available).toBe(7);
    expect(detail.body.census.indicativeOnly).toBe(true);
    // other organisations cannot manage this listing
    const other = await makeUser(app);
    await api().post(`/api/orgs/${org.id}/resources/${beds.id}/census`).set(other.auth).send({ availableUnits: 1 }).expect(404);
  });

  it('expires stale requests and releases capacity', async () => {
    const owner = await makeUser(app);
    const admin = await makeUser(app, { role: 'SUPER_ADMIN' });
    const org = await makeVerifiedOrg(owner.user.id, 'EQUIPMENT_OWNER');
    const eq = await makeActiveResource(org.id, 'EQUIPMENT_RENTAL', { b2cEnabled: true, unit: 'DAY', attributes: { equipmentClass: 'HOME_CARE' } });
    const member = await makeUser(app);
    const b = await api().post('/api/bookings').set(member.auth).send({ resourceId: eq.id, pricingPlanId: eq.pricing[0].id, requesterType: 'MEMBER', startsAt: at(24), endsAt: at(24 * 8), purpose: 'Oxygen concentrator for home oxygen therapy', patient, acknowledgedNotices: true }).expect(201);
    await prisma.booking.update({ where: { id: b.body.id }, data: { statusChangedAt: new Date(Date.now() - 49 * 3_600_000) } });
    const r = await api().post('/api/admin/jobs/expire').set(admin.auth).expect(200);
    expect(r.body.expired).toBeGreaterThanOrEqual(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.body.id } })).status).toBe('EXPIRED');
  });
});
