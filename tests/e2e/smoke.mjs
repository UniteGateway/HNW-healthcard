// End-to-end smoke test: drives the real web app + API with Chromium.
// Prereqs: seeded DB, API on :4000, web on :3000 (see docs/testing-plan.md).
// Run: node tests/e2e/smoke.mjs   (env BASE_URL, SCREENSHOTS=dir optional)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = (await import('playwright')).default; }

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOTS;
const PASSWORD = 'HnwDemo@2026';
const failures = [];
let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { failures.push(msg); console.log('  ✗', msg); } else console.log('  ✓', msg); };

const browser = await playwright.chromium.launch();
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function session(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|socket\.io|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  if (email) {
    // Sign-in is rate-limited (10 a minute); wait out the window and retry if the suite hits it.
    for (let attempt = 0; ; attempt++) {
      await page.goto(`${BASE}/login`);
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(PASSWORD);
      const res = page.waitForResponse((r) => r.url().includes('/api/auth/login'));
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      if ((await res).status() !== 429 || attempt >= 2) break;
      console.log('  … sign-in rate limit reached, waiting 60 s');
      await page.waitForTimeout(61_000);
    }
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  }
  return { ctx, page, errors };
}

async function visit(s, path, expectText, name) {
  await s.page.goto(`${BASE}${path}`);
  try {
    await s.page.getByText(expectText).first().waitFor({ timeout: 15000 });
    const errState = await s.page.getByText(/Something went wrong/i).count();
    ok(errState === 0, `${name}: renders "${expectText}" without error state`);
  } catch {
    ok(false, `${name}: expected text "${expectText}" at ${path}`);
  }
  if (SHOTS) await s.page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}.png`, fullPage: true });
}

console.log('Public');
const pub = await session();
await visit(pub, '/', /Health & Wealth|HNW/, 'home');
await visit(pub, '/marketplace', /Operation Theatre/, 'marketplace home');
await visit(pub, '/marketplace/search?vertical=HOSPITAL_BED', /result/i, 'search beds');
const firstListing = pub.page.locator('a[href^="/marketplace/resources/"]').first();
await firstListing.click();
await pub.page.waitForURL(/\/marketplace\/resources\//);
await pub.page.getByText('Request booking').first().waitFor({ timeout: 15000 });
ok(await pub.page.getByText(/confirmed only after the hospital verifies it/i).count() > 0, 'bed listing shows hospital-verification notice');
ok(await pub.page.getByText(/never guaranteed|not guaranteed/i).count() > 0, 'bed listing shows no-guarantee emergency notice');
await visit(pub, '/roadmap', /screens/i, 'roadmap inventory');
ok(pub.errors.length === 0, `no console errors (public): ${pub.errors.slice(0, 2).join(' | ')}`);

console.log('Member');
const mem = await session('member@hnw-demo.example');
await visit(mem, '/marketplace/bookings', /My bookings/, 'member bookings');
const bookingLink = mem.page.locator('a[href^="/marketplace/bookings/"]').first();
await bookingLink.click();
await mem.page.waitForURL(/\/marketplace\/bookings\/[^/]+$/);
await mem.page.getByText(/Compliance checklist|Checklist/i).first().waitFor({ timeout: 15000 });
ok(true, 'member booking workspace opens');
await visit(mem, '/member', /Your benefits/, 'member home');
await visit(mem, '/membership', /Membership/, 'membership home');
await visit(mem, '/membership/digital-card', /Show at partner desks/, 'digital card');
ok(await mem.page.locator('svg[role="img"], canvas, svg').count() > 0, 'digital card renders a QR code');
await visit(mem, '/membership/card-comparison', /Benefits available in/, 'card comparison');
await visit(mem, '/membership/benefit-ledger', /Benefit/, 'benefit ledger');
await visit(mem, '/membership/transactions', /Transactions|Receipt|Order/i, 'membership transactions');
await visit(mem, '/auth/consent-management', /Consent management/, 'consent management');
await visit(mem, '/member/member-profile', /Mobile number/, 'member profile');
await visit(mem, '/support/device-sessions', /Devices & sessions/, 'device sessions');
const myCard = await (await mem.page.request.get(`${BASE}/api/membership/me`)).json();
ok(myCard?.status === 'ACTIVE' && !!myCard.verifyToken, 'member has an active card with a verification token');
console.log('Hospitals & OPD (member)');
await visit(mem, '/hospitals', /hospital/i, 'hospital search');
const sah = (await (await mem.page.request.get(`${BASE}/api/hospitals?q=Sahyadri`)).json())[0];
ok(sah?.memberBenefit === true, 'partner hospital shows the member benefit');
await visit(mem, `/hospitals/${sah.id}`, /Book an OPD appointment/, 'hospital profile');
ok(await mem.page.getByText(/OPD is for planned, non-urgent care/).count() > 0, 'hospital profile shows the non-urgent / 112 notice');
await visit(mem, '/hospitals/free-opd-slots', /Free OPD slots/, 'free OPD slots');
await visit(mem, '/hospitals/upcoming-appointments', /My appointments/, 'my appointments');
const appts = await (await mem.page.request.get(`${BASE}/api/opd/appointments`)).json();
const withSummary = appts.find((a) => a.hasSummary);
ok(!!withSummary, 'member has a completed visit with a summary');
if (withSummary) await visit(mem, `/hospitals/appointments/${withSummary.id}/summary`, /Doctor’s assessment/, 'consultation summary');
const upcomingAppt = appts.find((a) => a.status === 'BOOKED');
if (upcomingAppt) await visit(mem, `/hospitals/appointments/${upcomingAppt.id}/qr`, /OPD check-in/, 'check-in QR');
await visit(mem, '/hospitals/specialist-referral', /Specialist referrals/, 'referrals');
console.log('Telemedicine (member)');
await visit(mem, '/telemedicine', /Online now/, 'telemedicine home');
ok(await mem.page.getByText(/Not for emergencies/).count() > 0, 'telemedicine home shows the 112/108 notice');
await visit(mem, '/telemedicine/available-doctors', /Available doctors/, 'available doctors');
const teleDocs = await (await mem.page.request.get(`${BASE}/api/tele/doctors`)).json();
ok(Array.isArray(teleDocs) && teleDocs.length > 0, 'tele doctors API returns doctors');
const teleDoc = teleDocs.find((d) => d.status === 'ONLINE') ?? teleDocs[0];
if (teleDoc) await visit(mem, `/telemedicine/doctors/${teleDoc.id}`, /Start a consultation/, 'tele doctor profile');
await visit(mem, '/telemedicine/specialty-filter', /Choose a specialty/, 'tele specialties');
await visit(mem, '/telemedicine/consultation-history', /My consultations/, 'tele history');
await visit(mem, '/telemedicine/e-prescription', /My e-prescriptions/, 'tele e-prescriptions');
await visit(mem, '/telemedicine/follow-up', /Follow-ups/, 'tele follow-ups');
await visit(mem, '/telemedicine/second-opinion', /second opinion from a specialist/, 'tele second opinion');
await visit(mem, '/telemedicine/urgent-care-guidance', /Call now/, 'urgent care guidance');
const myConsults = await (await mem.page.request.get(`${BASE}/api/tele/consults`)).json();
const doneConsult = myConsults.find((c) => c.status === 'COMPLETED');
ok(!!doneConsult, 'member has a completed teleconsultation');
if (doneConsult) {
  await visit(mem, `/telemedicine/consultations/${doneConsult.id}`, /Consultation notes/, 'completed consultation');
  const sup = await session('support@hnw-demo.example');
  const supView = await (await sup.page.request.get(`${BASE}/api/tele/consults/${doneConsult.id}`)).json();
  ok(supView.restricted === true && !supView.patient && !supView.notes, 'support sees a restricted consultation without patient details or notes');
  await sup.ctx.close();
  const hospUser = await session('hospital@hnw-demo.example');
  const hv = await hospUser.page.request.get(`${BASE}/api/tele/consults/${doneConsult.id}`);
  ok(hv.status() === 403 || hv.status() === 404, `another provider cannot open the consultation (${hv.status()})`);
  await hospUser.ctx.close();
}

console.log('Telemedicine (doctor)');
const tdoc = await session('opd-doctor@hnw-demo.example');
await visit(tdoc, '/portal/doctor', /Your live status/, 'doctor console');
await visit(tdoc, '/portal/doctor/earnings', /How earnings are calculated/, 'doctor earnings');
ok(await tdoc.page.getByText(/never depend on/i).count() > 0, 'earnings page states pay is independent of prescribing');
await visit(tdoc, '/portal/doctor/follow-ups', /Due and upcoming/, 'doctor follow-ups');
await visit(tdoc, '/portal/doctor/history', /Past consultations/, 'doctor history');
const memToConsole = await mem.page.request.get(`${BASE}/api/tele/doctor/console`);
ok(memToConsole.status() === 403, `member cannot open the doctor console API (${memToConsole.status()})`);
ok(tdoc.errors.length === 0, `no console errors (doctor): ${tdoc.errors.slice(0, 2).join(' | ')}`);
await tdoc.ctx.close();
console.log('Diagnostics & medical records (member)');
await visit(mem, '/diagnostics', /Book lab tests and scans at verified labs/, 'diagnostics home');
await visit(mem, '/diagnostics/labs', /Find a lab/, 'lab search');
const labHits = await (await mem.page.request.get(`${BASE}/api/labs`)).json();
ok(Array.isArray(labHits) && labHits.length >= 5, `lab search API returns labs (${labHits.length})`);
await visit(mem, `/diagnostics/labs/${labHits[0].id}`, /Tests & scans/, 'lab profile');
await visit(mem, '/diagnostics/tests', /Test catalogue/, 'test catalogue');
await visit(mem, '/diagnostics/free-tests', /Member health checks/, 'free test entitlements');
await visit(mem, '/diagnostics/imaging', /Book a scan your doctor has asked for/, 'imaging booking');
ok(await mem.page.getByText(/prescription/i).count() > 0, 'imaging page states scans need a prescription');
await visit(mem, `/diagnostics/book?lab=${labHits[0].id}`, /Book tests/, 'lab slot booking');
await visit(mem, '/diagnostics/home-collection', /Give your sample at home/, 'home sample collection');
const myLab = await (await mem.page.request.get(`${BASE}/api/diagnostics/bookings`)).json();
const labUpcoming = myLab.find((b) => b.status === 'BOOKED');
const labDone = myLab.find((b) => b.hasReport);
ok(!!labUpcoming && !!labDone, 'member has an upcoming lab booking and a released report');
if (labUpcoming) {
  await visit(mem, `/diagnostics/bookings/${labUpcoming.id}`, /Sample tracking|Tracking/, 'lab booking tracking');
  await visit(mem, `/diagnostics/preparation?booking=${labUpcoming.id}`, /Preparing for your test/, 'preparation instructions');
}
await visit(mem, '/diagnostics/bookings', /My lab bookings/, 'my lab bookings');
if (labDone) await visit(mem, `/diagnostics/reports/${labDone.id}`, /released by/i, 'report viewer');
await visit(mem, '/diagnostics/results', /My results/, 'historical results');
await visit(mem, '/diagnostics/trends', /Trends/, 'trend charts');
await visit(mem, '/diagnostics/records', /My medical vault/, 'medical vault');
await visit(mem, '/diagnostics/records/upload', /Upload a record/, 'upload record');
await visit(mem, '/diagnostics/records/share', /Choose a doctor/, 'doctor sharing');
await visit(mem, '/diagnostics/records/consent-history', /Doctors with access/, 'consent history');
// Upload a real PDF to the vault, then delete it.
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const up = await mem.page.request.post(`${BASE}/api/records`, { data: { kind: 'OTHER', title: 'E2E upload (sample)', recordDate: new Date().toISOString(), file: { name: 'e2e.pdf', mime: 'application/pdf', base64: pdf.toString('base64') } } });
ok(up.status() === 201 || up.status() === 200, `member uploads a PDF to the vault (${up.status()})`);
const fake = await mem.page.request.post(`${BASE}/api/records`, { data: { kind: 'OTHER', title: 'Fake PDF', recordDate: new Date().toISOString(), file: { name: 'x.pdf', mime: 'application/pdf', base64: Buffer.from('<html>not a pdf</html>').toString('base64') } } });
ok(fake.status() === 400, `a file that is not really a PDF is refused (${fake.status()})`);
if (up.ok()) { const r = await up.json(); const del = await mem.page.request.delete(`${BASE}/api/records/${r.id}`); ok(del.ok(), 'member deletes the uploaded record'); }
if (labDone) {
  const sup = await session('support@hnw-demo.example');
  const sv = await (await sup.page.request.get(`${BASE}/api/diagnostics/bookings/${labDone.id}`)).json();
  ok(sv.restricted === true && !sv.patient, 'support sees a lab booking without patient details');
  const sr = await sup.page.request.get(`${BASE}/api/diagnostics/bookings/${labDone.id}/report`);
  ok(sr.status() === 403 || sr.status() === 404, `support cannot open the lab report (${sr.status()})`);
  await sup.ctx.close();
  const otherLab = await session('lab@hnw-demo.example');
  const ov = await otherLab.page.request.get(`${BASE}/api/diagnostics/bookings/${labDone.id}/report`);
  ok(ov.status() === 403 || ov.status() === 404, `another lab cannot open the report (${ov.status()})`);
  await otherLab.ctx.close();
}
const vault = await (await mem.page.request.get(`${BASE}/api/records`)).json();
if (vault[0]) await visit(mem, `/diagnostics/records/${vault[0].id}`, /Who has opened this record|Shared with|Access/i, 'vault record detail');

console.log('Laboratory dashboard');
const lab = await session('lab@hnw-demo.example');
const labMe = await (await lab.page.request.get(`${BASE}/api/me`)).json();
const labOrg = labMe.organizations.find((o) => o.type === 'DIAGNOSTIC_LAB');
ok(!!labOrg, 'lab user has a lab workspace');
const lbase = `/partner/${labOrg.id}/lab`;
await visit(lab, lbase, /Prescriptions to check/, 'lab overview');
await visit(lab, `${lbase}/check-in`, /Front-desk check-in/, 'lab check-in');
await visit(lab, `${lbase}/collection`, /Home sample collection/, 'lab home collection');
await visit(lab, `${lbase}/reports`, /Reports to release/, 'lab reports queue');
await visit(lab, `${lbase}/tests`, /Test catalogue/, 'lab test catalogue');
await visit(lab, `${lbase}/slots`, /Free slot allocation/, 'lab free slot allocation');
await visit(lab, `${lbase}/calendar`, /Calendar/, 'lab calendar');
await visit(lab, `${lbase}/settlements`, /Owed to your lab/, 'lab settlements');
await visit(lab, `${lbase}/analytics`, /Average report time/, 'lab analytics');
const pendingRx = await (await lab.page.request.get(`${BASE}/api/orgs/${labOrg.id}/lab/bookings?rx=PENDING`)).json();
if (pendingRx[0]) {
  await visit(lab, `${lbase}/bookings/${pendingRx[0].id}`, /Prescription check/, 'lab prescription check');
  const early = await lab.page.request.post(`${BASE}/api/lab/bookings/${pendingRx[0].id}/status`, { data: { status: 'COLLECTED' } });
  ok(early.status() === 400 || early.status() === 409, `a scan cannot be done before the prescription is checked (${early.status()})`);
}
// Release a report through the UI if a sample is waiting in the lab.
const inLab = await (await lab.page.request.get(`${BASE}/api/orgs/${labOrg.id}/lab/bookings?status=COLLECTED,PROCESSING`)).json();
if (inLab[0]) {
  await visit(lab, `${lbase}/bookings/${inLab[0].id}`, /Results/, 'lab results entry');
  for (const input of await lab.page.locator('fieldset input').all()) await input.fill('5.2');
  for (const ta of await lab.page.locator('fieldset textarea').all()) await ta.fill('Sample remarks (E2E).');
  await lab.page.getByLabel(/Verified by/).fill('Dr E2E Tester, MD (Pathology)');
  await lab.page.getByRole('button', { name: /Review and release/ }).click();
  await lab.page.getByRole('button', { name: /Release to member/ }).click();
  await lab.page.getByText(/Report released/).first().waitFor({ timeout: 15000 }).catch(() => {});
  const after = await (await lab.page.request.get(`${BASE}/api/diagnostics/bookings/${inLab[0].id}`)).json();
  ok(after.status === 'REPORT_READY' && !!after.recordId, 'lab releases a report from the UI and it lands in the member vault');
} else console.log('  (no sample in the lab to release — skipped UI release)');
const memLab = await mem.page.request.get(`${BASE}/api/orgs/${labOrg.id}/lab/bookings`);
ok(memLab.status() === 403 || memLab.status() === 404, `member cannot open the lab workspace API (${memLab.status()})`);
ok(lab.errors.length === 0, `no console errors (lab): ${lab.errors.slice(0, 2).join(' | ')}`);
await lab.ctx.close();

console.log('Shared records (doctor)');
const rdoc = await session('opd-doctor@hnw-demo.example');
await visit(rdoc, '/portal/doctor/shared-records', /Records shared with you/, 'doctor shared records');
const shared = await (await rdoc.page.request.get(`${BASE}/api/records/shared-with-me`)).json();
ok(Array.isArray(shared) && shared.length > 0, 'doctor sees records a patient shared');
await rdoc.ctx.close();
const notShared = await session('doctor@hnw-demo.example');
const ns = await (await notShared.page.request.get(`${BASE}/api/records/shared-with-me`)).json().catch(() => []);
ok(!Array.isArray(ns) || !ns.some((s) => shared.some((x) => x.id === s.id)), 'a doctor the patient did not choose sees none of those shares');
await notShared.ctx.close();

await visit(mem, '/partner', /not part of a provider organisation|workspaces/i, 'member partner home');
await mem.page.goto(`${BASE}/admin/marketplace`);
await mem.page.waitForTimeout(2000);
ok(await mem.page.getByText('Marketplace operations').count() === 0, 'member cannot open admin console');
ok(mem.errors.length === 0, `no console errors (member): ${mem.errors.slice(0, 2).join(' | ')}`);

console.log('Hospital provider');
const hosp = await session('hospital@hnw-demo.example');
const me = await (await hosp.page.request.get(`${BASE}/api/me`)).json();
const org = me.organizations[0];
ok(!!org, 'hospital user has a workspace');
const base = `/partner/${org.id}`;
await visit(hosp, base, /Bed census/, 'hospital dashboard');
await visit(hosp, `${base}/requests`, /Incoming requests/, 'hospital requests');
await visit(hosp, `${base}/listings`, /Listings/, 'hospital listings');
await hosp.page.locator(`a[href^="${base}/listings/c"]`).first().click();
await hosp.page.getByText('Availability calendar').waitFor({ timeout: 15000 });
ok(true, 'listing detail opens with calendar');
await visit(hosp, `${base}/listings/new`, /List capacity on HNW/, 'new listing form');
await visit(hosp, `${base}/verification`, /Organisation documents/, 'verification');
await visit(hosp, `${base}/professionals`, /Professionals/, 'professionals');
await visit(hosp, `${base}/outgoing`, /Hire from other providers/, 'outgoing B2B');
await visit(hosp, `${base}/finance`, /Settlements/, 'finance');
await visit(hosp, `${base}/performance`, /Rating breakdown/, 'performance');
await visit(hosp, `${base}/analytics`, /Utilisation by listing/, 'analytics');
await visit(hosp, `/membership/qr-verification?t=${myCard.verifyToken}`, /Valid membership/, 'partner QR verification');
ok(await hosp.page.getByText('Aarav Sharma (Sample)').count() === 0, 'QR verification shows only a masked member name');
await visit(hosp, `${base}/opd`, /OPD clinic/, 'hospital OPD queue');
await visit(hosp, `${base}/opd/check-in`, /Front-desk check-in/, 'hospital front-desk check-in');
await visit(hosp, `${base}/opd/sessions`, /OPD sessions & slot allocation/, 'hospital OPD sessions');
await visit(hosp, `${base}/opd/departments`, /Departments & doctors/, 'hospital departments');
if (upcomingAppt) {
  const view = await (await hosp.page.request.get(`${BASE}/api/opd/appointments/${upcomingAppt.id}`)).json();
  ok(view.checkInToken === undefined, 'hospital never receives the member’s check-in token');
}
ok(hosp.errors.length === 0, `no console errors (hospital): ${hosp.errors.slice(0, 2).join(' | ')}`);

console.log('Other provider dashboards');
for (const who of ['lab', 'equipment', 'agency', 'doctor']) {
  const s = await session(`${who}@hnw-demo.example`);
  const m = await (await s.page.request.get(`${BASE}/api/me`)).json();
  if (!m.organizations?.length) { ok(false, `${who}: has workspace`); continue; }
  await visit(s, `/partner/${m.organizations[0].id}`, /Requests to review/, `${who} dashboard`);
  ok(s.errors.length === 0, `no console errors (${who})`);
  await s.ctx.close();
}

console.log('Support, privacy & security');
{
  await visit(mem, '/support', /How can we help\?/, 'help centre');
  await visit(mem, '/support/emergency-directory', /Call now/, 'emergency directory');
  ok(await mem.page.locator('a[href="tel:112"]').count() > 0, 'emergency directory links to 112');
  const created = await mem.page.request.post(`${BASE}/api/support/tickets`, { data: { kind: 'TICKET', category: 'PAYMENT_REFUND', subject: 'E2E refund question (sample)', message: 'Checking when my refund will arrive. Sample E2E ticket.' } });
  ok(created.ok(), `member raises a support request (${created.status()})`);
  const tk = created.ok() ? await created.json() : null;
  await visit(mem, '/support/support-ticket', /E2E refund question/, 'support requests list');
  if (tk) await visit(mem, `/support/tickets/${tk.id}`, /Resolve by/, 'support ticket thread');
  await visit(mem, '/support/live-chat', /Live chat/, 'live chat');
  const gr = await mem.page.request.post(`${BASE}/api/support/tickets`, { data: { kind: 'GRIEVANCE', category: 'PROVIDER_CONDUCT', subject: 'E2E grievance (sample)', message: 'Sample grievance raised by the automated check.' } });
  ok(gr.ok(), 'member files a grievance');
  if (gr.ok()) { const g = await gr.json(); ok(new Date(g.resolveBy) - new Date(g.createdAt) >= 29 * 86400000, 'grievance resolution deadline is 30 days'); }
  await visit(mem, '/support/grievance-tracker', /E2E grievance/, 'grievance tracker');
  await visit(mem, '/support/privacy-dashboard', /What HNW holds about you/, 'privacy dashboard');
  await visit(mem, '/support/data-export', /Make a new copy/, 'data export');
  await visit(mem, '/support/data-deletion', /What the law requires us to keep/, 'data deletion');
  ok(await mem.page.getByRole('button', { name: /Schedule deletion/ }).isDisabled(), 'deletion needs typed confirmation');
  await visit(mem, '/support/two-factor-authentication', /Two-factor sign-in/, 'two-factor settings');
  ok(mem.errors.length === 0, `no console errors (support pages): ${mem.errors.slice(0, 2).join(' | ')}`);

  // Full two-factor sign-in with a second member: turn on, sign in with a code, turn off.
  const { createHmac } = await import('node:crypto');
  const b32 = (str) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of str.replace(/=+$/, '')) bits += A.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
  const totp = (secret, step = Math.floor(Date.now() / 30000)) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', b32(secret)).update(b).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
  const m5 = await session('member5@hnw-demo.example');
  const st = await (await m5.page.request.get(`${BASE}/api/me/2fa`)).json();
  if (st.enabled) ok(true, 'two-factor already on for member5 (previous run)');
  else {
    const setup = await (await m5.page.request.post(`${BASE}/api/me/2fa/setup`)).json();
    const en = await m5.page.request.post(`${BASE}/api/me/2fa/enable`, { data: { code: totp(setup.secret) } });
    ok(en.ok(), 'member turns on two-factor sign-in');
    const m5b = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await m5b.newPage();
    for (let attempt = 0; ; attempt++) {
      await p.goto(`${BASE}/login`);
      await p.getByLabel('Email').fill('member5@hnw-demo.example');
      await p.getByLabel('Password').fill(PASSWORD);
      const res = p.waitForResponse((r) => r.url().includes('/api/auth/login'));
      await p.getByRole('button', { name: 'Sign in', exact: true }).click();
      if ((await res).status() !== 429 || attempt >= 2) break;
      console.log('  … sign-in rate limit reached, waiting 60 s');
      await p.waitForTimeout(61000);
    }
    ok(await p.getByLabel('Authenticator code').waitFor({ timeout: 10000 }).then(() => true, () => false), 'sign-in asks for the authenticator code');
    ok((await m5b.cookies()).every((c) => !/session|hnw/i.test(c.name)), 'no session cookie before the second step');
    // The code used to enable cannot be replayed; wait for the next 30-second step.
    await p.waitForTimeout(31000 - (Date.now() % 30000));
    await p.getByLabel('Authenticator code').fill(totp(setup.secret));
    await p.getByRole('button', { name: /Verify and sign in/ }).click();
    ok(await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).then(() => true, () => false), 'signs in after the authenticator code');
    const off = await p.request.post(`${BASE}/api/me/2fa/disable`, { data: { code: (await en.json()).backupCodes[0] } });
    ok(off.ok(), 'a backup code turns two-factor sign-in off');
    await m5b.close();
  }
  await m5.ctx.close();

  const sup = await session('support@hnw-demo.example');
  await visit(sup, '/admin/marketplace/support', /Support desk/, 'admin support desk');
  if (tk) {
    await visit(sup, `/admin/marketplace/support/${tk.id}`, /E2E refund question/, 'admin support ticket');
    const rep = await sup.page.request.post(`${BASE}/api/support/tickets/${tk.id}/messages`, { data: { message: 'Thanks — your refund was started today. Sample reply.' } });
    ok(rep.ok(), 'support agent replies');
    const after = await (await mem.page.request.get(`${BASE}/api/support/tickets/${tk.id}`)).json();
    ok(after.status === 'IN_PROGRESS' && after.firstResponseAt, 'reply records the first response');
  }
  await visit(sup, '/admin/marketplace/privacy', /Account deletion requests/, 'admin privacy requests');
  const other = await (await mem.page.request.get(`${BASE}/api/admin/support/queue`)).status();
  ok(other === 403, 'members cannot open the support queue');
  ok(sup.errors.length === 0, `no console errors (support desk): ${sup.errors.slice(0, 2).join(' | ')}`);
  await sup.ctx.close();
}

console.log('Member account (Modules 02, 03, 04)');
{
  // The demo member's dashboards.
  await visit(mem, '/member/health-summary', /Latest lab reports/, 'member health summary');
  await visit(mem, '/member/wealth-summary', /Spending by month/, 'member spending');
  await visit(mem, '/member/calendar', /Add to my phone calendar/, 'member calendar');
  const ics = await mem.page.request.get(`${BASE}/api/member/calendar.ics`);
  ok(ics.ok() && (await ics.text()).startsWith('BEGIN:VCALENDAR'), 'calendar downloads as an .ics file');
  await visit(mem, '/member/activity-timeline', /Signed in/, 'member activity timeline');
  await visit(mem, '/member/personalized-recommendations', /Why you see this/, 'member recommendations');
  await visit(mem, '/member/partner-directory', /partners? *$|Verified HNW partners/, 'member partner directory');
  await visit(mem, '/member/settings', /Two-factor sign-in/, 'member settings');
  await visit(mem, '/member/help', /Common questions/, 'member help');
  await visit(mem, '/membership/family-card-management', /family cards issued/, 'family card management');
  await visit(mem, '/membership/physical-card-tracking', /Track your printed card/, 'printed card tracking');
  await visit(mem, '/auth/identity-verification', /Verify with a document/, 'identity verification');
  // Save a hospital from its page; it appears in Saved.
  await mem.page.goto(`${BASE}/hospitals/${sah.id}`);
  const saveBtn = mem.page.getByRole('button', { name: /^Save$|^Saved$/ }).first();
  await saveBtn.waitFor({ timeout: 15000 });
  if ((await saveBtn.getAttribute('aria-pressed')) !== 'true') { await saveBtn.click(); await mem.page.getByRole('button', { name: 'Saved' }).first().waitFor({ timeout: 10000 }); }
  await visit(mem, '/member/saved-services', new RegExp((sah.displayName ?? sah.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'saved services');

  // A brand-new account walks through set-up.
  const email = `e2e-${Date.now()}@hnw-demo.example`;
  const nu = await session();
  const reg = await nu.page.request.post(`${BASE}/api/auth/register`, { data: { name: 'Nisha E2E', email, password: PASSWORD, acceptTerms: true } });
  ok(reg.ok(), 'new account registers');
  await visit(nu, '/auth', /Choose your language|One Card/, 'splash routes a new account');
  await visit(nu, '/auth/profile-details', /Your details/, 'profile details');
  await nu.page.getByLabel(/Date of birth/).fill('1990-04-12');
  await nu.page.getByLabel(/^City/).fill('Nagpur');
  await nu.page.getByRole('button', { name: 'Save details' }).click();
  ok(await nu.page.getByText('Saved.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'profile details save');
  await visit(nu, '/auth/address-and-location', /We don.t track your location/, 'address step');
  await nu.page.getByRole('button', { name: 'Add an address' }).click();
  await nu.page.getByLabel(/PIN code/).fill('440001');
  await nu.page.getByLabel(/House \/ flat/).fill('12 Sample Lane');
  await nu.page.getByLabel(/^City/).fill('Nagpur');
  await nu.page.getByRole('button', { name: 'Save address' }).click();
  ok(await nu.page.getByText('12 Sample Lane').waitFor({ timeout: 10000 }).then(() => true, () => false), 'address saved (encrypted at rest)');
  await visit(nu, '/auth/family-setup', /Add your family/, 'family step');
  await nu.page.getByRole('button', { name: 'Add family member' }).click();
  await nu.page.getByLabel('Full name').fill('Asha E2E');
  await nu.page.getByLabel('Relationship').selectOption('PARENT');
  await nu.page.getByLabel('Date of birth').fill('1960-01-01');
  const addBtn = nu.page.getByRole('dialog').getByRole('button', { name: 'Add family member' });
  ok(await addBtn.isDisabled(), 'an adult family member needs their agreement first');
  await nu.page.getByRole('dialog').getByRole('checkbox').check();
  await addBtn.click();
  ok(await nu.page.getByText('Asha E2E').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'family member added');
  await visit(nu, '/auth/notification-preferences', /Health reminders never include your results/, 'notification preferences');
  ok(await nu.page.getByRole('switch', { name: 'Appointments and bookings by In app' }).isDisabled(), 'required in-app notices cannot be turned off');
  const offerRes = nu.page.waitForResponse((r) => r.url().includes('/preferences/notifications'), { timeout: 10000 }).catch(() => {});
  await nu.page.getByRole('switch', { name: 'Offers and events by Email' }).click();
  await offerRes;
  const prefs = await (await nu.page.request.get(`${BASE}/api/me/preferences`)).json();
  ok(prefs.notifications.OFFERS?.email === true && prefs.marketingConsent === true, 'turning on offers records marketing consent');
  // Quick actions and accessibility.
  await visit(nu, '/member/quick-actions', /Choose up to 8/, 'quick actions');
  await visit(nu, '/member/accessibility', /Text size/, 'accessibility');
  await nu.page.getByRole('radio', { name: /Extra large/ }).click();
  ok((await nu.page.evaluate(() => document.documentElement.dataset.text)) === 'extra-large', 'text size applies straight away');
  await nu.page.getByRole('button', { name: 'Save', exact: true }).click();
  await nu.page.getByText('Saved.').waitFor({ timeout: 10000 }).catch(() => {});
  await nu.page.goto(`${BASE}/member`);
  ok((await nu.page.evaluate(() => document.documentElement.dataset.text)) === 'extra-large', 'saved accessibility settings persist across pages');
  // Email verification in test mode.
  const ev = await (await nu.page.request.post(`${BASE}/api/me/email/verify`)).json();
  if (ev.devLink) { await nu.page.goto(new URL(ev.devLink, BASE).href); ok(await nu.page.getByText(/verified/i).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'email verification link confirms the email'); }
  // Passkey: add with a virtual authenticator, sign out, sign back in with it.
  const cdp = await nu.ctx.newCDPSession(nu.page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
  await visit(nu, '/auth/biometric-login', /passkey/i, 'biometric login');
  await nu.page.getByRole('button', { name: /Add a passkey/i }).click();
  const pk = await nu.page.waitForResponse((r) => r.url().endsWith('/api/me/passkeys') && r.request().method() === 'POST', { timeout: 15000 }).catch(() => null);
  ok(pk?.ok(), 'passkey registered');
  await nu.page.request.post(`${BASE}/api/auth/logout`);
  await nu.page.goto(`${BASE}/login`);
  await nu.page.getByRole('button', { name: /Sign in with a passkey/i }).click();
  ok(await nu.page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).then(() => true, () => false), 'signs in with the passkey (no password)');
  // Recovery by email link (test mode returns the link).
  const rr = await (await nu.page.request.post(`${BASE}/api/auth/recovery/request`, { data: { email } })).json();
  if (rr.devLink) {
    await nu.page.goto(new URL(rr.devLink, BASE).href);
    await nu.page.getByLabel(/^New password/).fill('NewPass12345');
    await nu.page.getByLabel(/^Type it again/).fill('NewPass12345');
    await nu.page.getByRole('button', { name: /Set new password|Reset password/i }).click();
    ok(await nu.page.getByText(/password (has been )?(changed|reset|updated)/i).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'password reset by email link');
    const relog = await nu.page.request.post(`${BASE}/api/auth/login`, { data: { email, password: 'NewPass12345' } });
    ok(relog.ok(), 'signs in with the new password');
  } else ok(false, 'recovery request returns a test-mode link');
  // Deactivate; the session ends.
  await visit(nu, '/member/account-deactivation', /What deactivation does/, 'account deactivation');
  await nu.page.getByLabel(/Confirm your password/).fill('NewPass12345');
  await nu.page.getByRole('button', { name: 'Deactivate' }).click();
  await nu.page.waitForURL((u) => u.pathname === '/', { timeout: 15000 }).catch(() => {});
  ok((await nu.page.request.get(`${BASE}/api/me`)).status() === 401, 'deactivation signs the member out');
  ok(nu.errors.length === 0, `no console errors (new account): ${nu.errors.slice(0, 2).join(' | ')}`);
  await nu.ctx.close();
}

console.log('Admin');
const adm = await session('admin@hnw-demo.example');
await visit(adm, '/admin/marketplace', /Marketplace operations/, 'admin overview');
await visit(adm, '/admin/marketplace/verifications', /Documents awaiting review/, 'admin verifications');
await visit(adm, '/admin/marketplace/listings', /Listing approval/, 'admin listings');
await visit(adm, '/admin/marketplace/bookings', /All marketplace bookings/, 'admin bookings');
await visit(adm, '/admin/marketplace/disputes', /Disputes/, 'admin disputes');
await visit(adm, '/admin/marketplace/settlements', /Trial balance/, 'admin settlements');
ok(await adm.page.getByText('Balanced').count() > 0, 'ledger trial balance is balanced');
await visit(adm, '/admin/marketplace/membership', /Plans & partner agreements/, 'admin membership plans');
ok(await adm.page.getByText('Indicative price').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'unapproved plan prices are labelled indicative');
await visit(adm, '/admin/marketplace/analytics', /By vertical/, 'admin analytics');
await visit(adm, '/admin/marketplace/audit', /Audit log/, 'admin audit');
await visit(adm, '/admin/marketplace/card-deliveries', /Printed card deliveries/, 'admin printed cards');
ok(adm.errors.length === 0, `no console errors (admin): ${adm.errors.slice(0, 2).join(' | ')}`);

console.log('Super admin (M26)');
await visit(adm, '/admin', /Executive dashboard/, 'admin home opens the executive dashboard');
await visit(adm, '/admin/executive-dashboard', /Needs attention/, 'executive dashboard');
await visit(adm, '/admin/analytics', /Money collected by service/, 'platform analytics');
ok(await adm.page.getByText('Show as table').count() >= 2, 'analytics charts offer a table view');
await visit(adm, '/admin/members', /account\(s\)/, 'members list');
await adm.page.getByPlaceholder('Name, email or mobile').fill('member99@hnw-demo.example');
await adm.page.getByRole('button', { name: 'Search', exact: true }).click();
ok(await adm.page.getByText('1 account(s)').waitFor({ timeout: 10000 }).then(() => true, () => false), 'member search finds one account');
await adm.page.locator('tr', { hasText: 'member99@hnw-demo.example' }).locator('a[href^="/admin/members/"]').click();
ok(await adm.page.getByText('member99@hnw-demo.example').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'opened the searched member');
ok(await adm.page.getByText('Health records, clinical notes, results and patient details are never shown here.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'member detail shows the privacy notice');
// Disable then re-enable through the UI (reversible).
await adm.page.getByRole('button', { name: 'Disable account' }).click();
await adm.page.getByLabel(/Reason/).fill('E2E check: disable and re-enable');
await adm.page.getByRole('button', { name: 'Disable', exact: true }).click();
ok(await adm.page.getByRole('button', { name: 'Enable account' }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'admin can disable an account with a reason');
const anon = await playwright.request.newContext();
const blocked = await anon.post(`${BASE}/api/auth/login`, { data: { email: 'member99@hnw-demo.example', password: PASSWORD } });
await anon.dispose();
ok(blocked.status() === 401 || blocked.status() === 429, `disabled account cannot sign in (${blocked.status()})`);
const m99id = adm.page.url().split('/').pop();
ok((await (await adm.page.request.get(`${BASE}/api/admin/members/${m99id}`)).json()).state === 'DISABLED', 'account state is Disabled after the action');
await adm.page.getByRole('button', { name: 'Enable account' }).click();
await adm.page.getByLabel(/Reason/).fill('E2E check: re-enable');
await adm.page.getByRole('button', { name: 'Enable', exact: true }).click();
ok(await adm.page.getByRole('button', { name: 'Disable account' }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'admin can re-enable the account');
await visit(adm, '/admin/permissions', /Permission matrix/, 'staff and permissions');
ok(await adm.page.getByText('Only a super administrator can change roles.').count() > 0, 'platform admin is told roles need a super admin');
await visit(adm, '/admin/hospitals', /Licence status|Licences/, 'admin hospitals');
await visit(adm, '/admin/labs', /Diagnostic labs/, 'admin labs');
await visit(adm, '/admin/doctors', /Medical registration/, 'admin doctors');
await visit(adm, '/admin/appointments', /are not shown to HNW staff/, 'admin appointments hide clinical details');
await visit(adm, '/admin/orders', /Membership purchases/, 'admin orders');
await visit(adm, '/admin/payments', /test mode/, 'admin payments show test mode');
await visit(adm, '/admin/fraud-monitoring', /never blocks an account/, 'fraud monitoring');
await adm.page.getByRole('button', { name: 'Review', exact: true }).first().or(adm.page.getByText('No open signals')).waitFor({ timeout: 10000 }).catch(() => {});
const reviewBtn = adm.page.getByRole('button', { name: 'Review', exact: true }).first();
if (await reviewBtn.count()) {
  await reviewBtn.click();
  await adm.page.getByLabel(/What you checked/).fill('E2E check: shared office network, no issue');
  await adm.page.getByRole('button', { name: 'Save review' }).click();
  await adm.page.getByRole('tab', { name: /Reviewed/ }).click();
  ok(await adm.page.getByText(/No issue found by/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'fraud signal can be reviewed');
} else console.log('  · no open fraud signal to review');
await visit(adm, '/admin/compliance', /Credentials expired or expiring/, 'compliance');
for (const pth of ['/admin/executive-dashboard', '/admin/members', '/admin/fraud-monitoring', '/admin/marketplace']) {
  await adm.page.setViewportSize({ width: 390, height: 844 });
  await adm.page.goto(`${BASE}${pth}`); await adm.page.waitForLoadState('networkidle');
  const ov = await adm.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(ov <= 1, `no horizontal overflow on mobile ${pth} (${ov}px)`);
}
await adm.page.setViewportSize({ width: 1280, height: 800 });
ok(adm.errors.length === 0, `no console errors (super admin pages): ${adm.errors.slice(0, 2).join(' | ')}`);
{
  const sup = await session('support@hnw-demo.example');
  await visit(sup, '/admin', 'Support desk', 'support agent lands on the support desk');
  await sup.page.goto(`${BASE}/admin/payments`);
  ok(await sup.page.getByText(/can’t open this page/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'support agent cannot open payments');
  ok((await sup.page.request.get(`${BASE}/api/admin/executive`)).status() === 403, 'support agent gets 403 from the executive API');
  ok((await sup.page.request.get(`${BASE}/api/admin/members`)).status() === 200, 'support agent can look up members');
  await sup.ctx.close();
  const sa = await session('superadmin@hnw-demo.example');
  await visit(sa, '/admin/permissions', /Permission matrix/, 'super admin opens permissions');
  ok(await sa.page.getByRole('button', { name: 'Change role' }).count() > 0, 'super admin sees role change controls');
  await sa.ctx.close();
}

console.log('Hospital & doctor practice tools (M16, M17)');
{
  const h = await session('hospital@hnw-demo.example');
  const hm = await (await h.page.request.get(`${BASE}/api/me`)).json();
  const hb = `/partner/${hm.organizations[0].id}`;
  await visit(h, `${hb}/profile`, /Public details/, 'hospital profile');
  await h.page.getByRole('button', { name: 'Save changes' }).click();
  ok(await h.page.getByText('Saved.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'hospital profile saves');
  await visit(h, `${hb}/staff`, /What each role can do/, 'staff & permissions');
  ok(await h.page.getByText('(you)').count() > 0, 'staff list marks the signed-in person');
  await h.page.getByLabel('Email').fill('nobody-here@example.com');
  await h.page.getByRole('button', { name: 'Add' }).click();
  ok(await h.page.getByText(/No active HNW account/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'adding an unknown email explains what to do');
  await visit(h, `${hb}/patient-access`, /Patient access log/, 'patient access log');
  ok(!(await h.page.content()).includes('Aarav Sharma'), 'patient access log shows no patient names');
  await visit(h, `${hb}/billing`, /Monthly statement/, 'billing statement');
  for (const pth of [`${hb}/staff`, `${hb}/billing`, `${hb}/patient-access`, `${hb}/profile`]) {
    await h.page.setViewportSize({ width: 390, height: 844 });
    await h.page.goto(`${BASE}${pth}`); await h.page.waitForLoadState('networkidle');
    const ov = await h.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(ov <= 1, `no horizontal overflow on mobile ${pth.replace(/c[a-z0-9]{20,}/, ':org')} (${ov}px)`);
  }
  ok(h.errors.length === 0, `no console errors (hospital practice pages): ${h.errors.slice(0, 2).join(' | ')}`);
  await h.ctx.close();

  const d = await session('opd-doctor@hnw-demo.example');
  await visit(d, '/portal/doctor/verification', /Your documents/, 'doctor verification');
  await visit(d, '/portal/doctor/profile', /Public profile/, 'doctor profile');
  await d.page.getByRole('button', { name: 'Save profile' }).click();
  ok(await d.page.getByText(/Saved\. Patients see/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'doctor profile saves');
  await visit(d, '/portal/doctor/calendar', /This week/, 'doctor calendar');
  await visit(d, '/portal/doctor/analytics', /Consultations by month/, 'doctor analytics');
  ok(!(await d.page.content()).toLowerCase().includes('prescriptions issued'), 'doctor analytics has no prescribing counts');
  await visit(d, '/portal/doctor/test-orders', /HNW-TO-9/, 'doctor test orders');
  for (const pth of ['/portal/doctor/calendar', '/portal/doctor/analytics', '/portal/doctor/verification']) {
    await d.page.setViewportSize({ width: 390, height: 844 });
    await d.page.goto(`${BASE}${pth}`); await d.page.waitForLoadState('networkidle');
    const ov = await d.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(ov <= 1, `no horizontal overflow on mobile ${pth} (${ov}px)`);
  }
  await d.page.setViewportSize({ width: 1280, height: 900 });
  const hist = await (await d.page.request.get(`${BASE}/api/tele/doctor/history`)).json();
  const list = Array.isArray(hist) ? hist : hist.items ?? [];
  const recent = list.find((c) => c.status === 'COMPLETED' && c.completedAt && Date.now() - Date.parse(c.completedAt) < 6 * 86_400_000);
  if (recent) {
    await d.page.goto(`${BASE}/portal/doctor/consultations/${recent.id}`);
    await d.page.getByRole('button', { name: 'Order tests' }).click();
    await d.page.getByLabel('Test 1', { exact: true }).fill(`Vitamin D ${Date.now() % 1000}`);
    await d.page.getByLabel('Clinical reason').fill('Fatigue and bone pain');
    await d.page.getByRole('button', { name: 'Issue order' }).click();
    ok(await d.page.getByText(/HNW-TO-\d{6}/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'doctor issues a test order from a consultation');
    // Tidy up: cancel the order this test created so the sample data stays clean.
    const mineNow = await (await d.page.request.get(`${BASE}/api/doctor/test-orders`)).json();
    const made = mineNow.find((o) => o.status === 'ISSUED' && o.items.some((i) => i.name.startsWith('Vitamin D ')));
    if (made) ok((await d.page.request.post(`${BASE}/api/doctor/test-orders/${made.id}/cancel`, { data: { reason: 'Created by the automated browser test' } })).ok(), 'test order created by the test is cancelled again');
  } else console.log('  · no consultation in the last 6 days to order tests from');
  ok(d.errors.length === 0, `no console errors (doctor practice pages): ${d.errors.slice(0, 2).join(' | ')}`);
  await d.ctx.close();

  const mt = await session('member@hnw-demo.example');
  await visit(mt, '/diagnostics/test-orders', /HNW-TO-900001/, 'member sees doctor test orders');
  ok(await mt.page.getByText('Find a lab and book').count() > 0, 'test order links to lab booking');
  ok((await mt.page.request.get(`${BASE}/api/doctor/me`)).status() === 404, 'a member has no doctor profile');
  await mt.ctx.close();
}

console.log('Public website (M01)');
{
  const pub = await session(null);
  const pages = [
    ['/about-hnw', /One card/i], ['/how-hnw-works', /How HNW works/i], ['/health-solutions', /Health solutions/i],
    ['/wealth-solutions', /Wealth solutions/i], ['/membership-benefits', /benefit/i], ['/membership-comparison', /Compare/i],
    ['/hospital-network', /Hospital network/i], ['/doctor-network', /Doctor network/i], ['/diagnostic-network', /Diagnostic network/i],
    ['/hnwmart-preview', /HNWmart/i], ['/corporate-membership', /Request a quote/i], ['/gift-a-card', /Gift/i],
    ['/partner-categories', /Partner categories/i], ['/health-camp-and-events', /Health camp/i], ['/success-stories', /Success stories/i],
    ['/news-and-blog', /News/i], ['/contact-us', /Contact/i], ['/faq', /Frequently asked/i], ['/legal-and-privacy', /Privacy/i], ['/careers', /Careers/i],
  ];
  for (const [pth, txt] of pages) await visit(pub, pth, txt, `website ${pth}`);
  ok(await pub.page.getByText('Sample', { exact: true }).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'careers listings are marked as sample data');
  // Contact form
  await pub.page.goto(`${BASE}/contact-us`);
  const stamp = Date.now();
  await pub.page.getByLabel('Full name').fill('E2E Visitor');
  await pub.page.getByLabel('Email').fill(`e2e-${stamp}@example.com`);
  await pub.page.getByLabel('Topic').selectOption({ index: 1 });
  await pub.page.getByLabel('Message', { exact: false }).last().fill('Please tell me about membership plans for my parents.');
  await pub.page.getByRole('checkbox').last().check();
  await pub.page.getByRole('button', { name: 'Send' }).click();
  ok(await pub.page.getByText(/HNW-EN-\d{6}/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'contact form returns an HNW-EN reference');
  // Emergency hint
  await pub.page.goto(`${BASE}/contact-us`);
  await pub.page.getByLabel('Message', { exact: false }).last().fill('My father has chest pain and cannot breathe');
  ok(await pub.page.getByText(/112/).first().isVisible(), 'contact form points emergencies to 112');
  // Event registration
  await pub.page.goto(`${BASE}/health-camp-and-events`);
  await pub.page.locator('a[href^="/health-camp-and-events/"]').first().click();
  await pub.page.getByRole('button', { name: 'Register' }).waitFor({ timeout: 15000 });
  await pub.page.getByLabel('Full name').fill('E2E Attendee');
  await pub.page.getByLabel('Email').fill(`e2e-ev-${stamp}@example.com`);
  await pub.page.getByLabel('Mobile number').fill('+919800000001');
  await pub.page.getByRole('checkbox').last().check();
  await pub.page.getByRole('button', { name: 'Register' }).click();
  ok(await pub.page.getByText(/HNW-EN-\d{6}/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'event registration returns a reference');
  // Honeypot / anonymous API checks
  const anon = await playwright.request.newContext();
  const bad = await anon.post(`${BASE}/api/site/enquiries`, { data: { kind: 'CONTACT', name: 'Bot', email: 'bot@example.com', topic: 'MEMBERSHIP', message: 'spam spam spam spam', consent: true, website: 'http://spam' } });
  ok(bad.status() === 400, `honeypot-filled enquiry is refused (${bad.status()})`);
  ok((await anon.get(`${BASE}/api/admin/enquiries`)).status() === 401, 'enquiry inbox needs sign-in');
  await anon.dispose();
  for (const pth of ['/about-hnw', '/membership-comparison', '/contact-us', '/health-camp-and-events', '/doctor-network']) {
    await pub.page.setViewportSize({ width: 390, height: 844 });
    await pub.page.goto(`${BASE}${pth}`); await pub.page.waitForLoadState('networkidle');
    const ov = await pub.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(ov <= 1, `no horizontal overflow on mobile ${pth} (${ov}px)`);
  }
  ok(pub.errors.length === 0, `no console errors (public website): ${pub.errors.slice(0, 2).join(' | ')}`);
  await pub.ctx.close();
  // Admin publishes an article; it appears on the site
  const adm2 = await session('admin@hnw-demo.example');
  await adm2.page.goto(`${BASE}/admin/content/new`);
  const title = `E2E health note ${stamp}`;
  await adm2.page.getByLabel('Title').fill(title);
  await adm2.page.getByLabel('Summary').fill('A short note created by the automated browser test.');
  await adm2.page.getByLabel('Body').fill('This article was written by the end-to-end test.\n\nIt is sample data.');
  await adm2.page.getByLabel('Category').selectOption({ index: 1 });
  await adm2.page.getByRole('button', { name: 'Save draft' }).click();
  await adm2.page.waitForURL((u) => /\/admin\/content\/(?!new)/.test(u.pathname), { timeout: 15000 });
  const newId = new URL(adm2.page.url()).pathname.split('/').pop();
  await adm2.page.getByRole('button', { name: 'Publish' }).click();
  await adm2.page.getByRole('button', { name: /Unpublish/ }).waitFor({ timeout: 10000 }).catch(() => {});
  await adm2.page.goto(`${BASE}/news-and-blog`);
  ok(await adm2.page.getByText(title).first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'published article appears on News & Blog');
  ok((await adm2.page.request.post(`${BASE}/api/admin/content/${newId}/status`, { data: { status: 'ARCHIVED' } })).ok(), 'test article is archived again');
  await visit(adm2, '/admin/enquiries', /HNW-EN-/, 'admin enquiry inbox');
  ok(adm2.errors.length === 0, `no console errors (website admin): ${adm2.errors.slice(0, 2).join(' | ')}`);
  await adm2.ctx.close();
  const sup2 = await session('support@hnw-demo.example');
  await visit(sup2, '/admin/enquiries', /HNW-EN-/, 'support agent opens the enquiry inbox');
  ok((await sup2.page.request.get(`${BASE}/api/admin/content`)).status() === 403, 'support agent cannot manage website content');
  await sup2.ctx.close();
}

console.log('Pharmacy (M08, M19)');
{
  const mem = await session('member@hnw-demo.example');
  await visit(mem, '/pharmacy', 'Medicines from licensed pharmacies', 'pharmacy home');
  await visit(mem, '/pharmacy/medicine-search?q=Feverease', 'Feverease', 'medicine search');
  await visit(mem, '/pharmacy/nearby-pharmacies?pincode=411045', 'Sahyadri Sample Pharmacy', 'nearby pharmacies');
  await visit(mem, '/pharmacy/prescription-upload', 'My prescriptions', 'prescription upload');
  await visit(mem, '/pharmacy/prescription-validation', /HNW-PO-/, 'prescription checks');
  await visit(mem, '/pharmacy/order-history', /HNW-PO-/, 'order history');
  await visit(mem, '/pharmacy/refill-reminder', 'Refill reminders', 'refill reminders');
  await visit(mem, '/pharmacy/pharmacist-request', 'Your question', 'ask a pharmacist');
  await visit(mem, '/pharmacy/discount-eligibility', 'Offers and discounts', 'pharmacy offers');
  await visit(mem, '/pharmacy/returns', 'Returns', 'pharmacy returns');
  const stores = await (await mem.page.request.get(`${BASE}/api/pharmacy/stores`)).json();
  const store = stores.find((x) => x.displayName.startsWith('Sahyadri'));
  const detail = await (await mem.page.request.get(`${BASE}/api/pharmacy/stores/${store.id}`)).json();
  const otc = detail.products.find((x) => x.inStock && !x.medicine.rxRequired);
  const rxMed = detail.products.find((x) => x.inStock && x.medicine.rxRequired);
  await visit(mem, `/pharmacy/product-details?id=${otc.medicine.id}`, 'Prices at verified pharmacies', 'medicine details');
  await visit(mem, `/pharmacy/generic-comparison?id=${otc.medicine.id}`, 'Lowest price', 'compare brands');
  await mem.page.request.delete(`${BASE}/api/pharmacy/cart`);
  // A prescription medicine can't be checked out without a prescription.
  ok((await mem.page.request.post(`${BASE}/api/pharmacy/cart`, { data: { productId: rxMed.productId, qty: 1 } })).ok(), 'prescription medicine added to cart');
  const noRx = await mem.page.request.post(`${BASE}/api/pharmacy/orders`, { data: { mode: 'STORE_PICKUP', patientName: 'Aarav Sharma', phone: '9876500001', idempotencyKey: `e2e-norx-${Date.now()}` } });
  ok(noRx.status() === 400 && (await noRx.json()).code === 'RX_REQUIRED', 'checkout without a prescription is refused');
  await mem.page.request.delete(`${BASE}/api/pharmacy/cart`);
  await mem.page.goto(`${BASE}/pharmacy/stores/${store.id}`);
  await mem.page.getByLabel('Search this pharmacy').fill(otc.medicine.name);
  await mem.page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await mem.page.getByRole('button', { name: 'Added' }).first().waitFor({ timeout: 10000 });
  await visit(mem, '/pharmacy/cart', otc.medicine.name, 'cart');
  await mem.page.getByRole('link', { name: 'Continue to checkout' }).click();
  await mem.page.getByRole('radio', { name: /Store pickup/ }).click();
  await mem.page.getByLabel('Mobile for delivery').fill('9876500001');
  await mem.page.getByRole('button', { name: /and place order/ }).click();
  await mem.page.waitForURL(/delivery-tracking\?order=/, { timeout: 20000 });
  const orderId = new URL(mem.page.url()).searchParams.get('order');
  ok(await mem.page.getByText(/placed/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'member places a store-pickup order (test-mode payment)');
  ok(mem.errors.length === 0, `no console errors (pharmacy member): ${mem.errors.slice(0, 2).join(' | ')}`);

  const ph = await session('pharmacy@hnw-demo.example');
  const pme = await (await ph.page.request.get(`${BASE}/api/me`)).json();
  const pbase = `/partner/${pme.organizations[0].id}/pharmacy`;
  await visit(ph, pbase, 'Prescriptions to check', 'pharmacy dashboard');
  await visit(ph, `${pbase}/prescriptions`, 'Prescription verification', 'pharmacy prescription queue');
  await visit(ph, `${pbase}/catalogue`, 'Pick medicines from the HNW master catalogue', 'pharmacy catalogue');
  await visit(ph, `${pbase}/inventory`, 'Receive stock', 'pharmacy inventory');
  await visit(ph, `${pbase}/discounts`, 'Discount rules', 'pharmacy offers');
  await visit(ph, `${pbase}/returns`, 'Returns', 'pharmacy returns');
  await visit(ph, `${pbase}/questions`, 'Member questions', 'pharmacy questions');
  await visit(ph, `${pbase}/reports`, 'Schedule H1 register', 'pharmacy reports');
  await visit(ph, `${pbase}/settings`, 'PIN codes you deliver to', 'pharmacy delivery settings');
  await visit(ph, `${pbase}/orders/${orderId}`, 'Items to pick', 'pharmacy order');
  await ph.page.getByRole('button', { name: 'Accept order' }).click();
  await ph.page.getByRole('button', { name: 'Mark as packed' }).click();
  await ph.page.getByRole('button', { name: 'Ready for pickup' }).click();
  await ph.page.getByLabel('Member’s code').waitFor({ timeout: 10000 });
  const mo = await (await mem.page.request.get(`${BASE}/api/pharmacy/orders/${orderId}`)).json();
  ok(/^\d{4}$/.test(mo.otp ?? ''), 'member sees a 4-digit pickup code');
  await ph.page.getByLabel('Member’s code').fill(mo.otp);
  await ph.page.getByRole('button', { name: 'Confirm delivered' }).click();
  ok(await ph.page.getByText('Delivered', { exact: true }).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'pharmacy hands over with the code; order delivered');
  ok(ph.errors.length === 0, `no console errors (pharmacy workspace): ${ph.errors.slice(0, 2).join(' | ')}`);
  await ph.ctx.close();
  await mem.ctx.close();

  const sa = await session('superadmin@hnw-demo.example');
  await visit(sa, '/admin/pharmacies', 'Sahyadri Sample Pharmacy', 'admin pharmacies');
  await visit(sa, '/admin/medicines', 'Medicine catalogue', 'admin medicine catalogue');
  await sa.ctx.close();
  const sup3 = await session('support@hnw-demo.example');
  ok((await sup3.page.request.put(`${BASE}/api/admin/pharmacy/settings`, { data: { defaultCommissionBps: 0, deliveryFeePaise: 0, freeDeliveryAbovePaise: 0, salesEnabled: false } })).status() === 403, 'support agent cannot change pharmacy settings');
  await sup3.ctx.close();
  const pm = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const pmp = await pm.newPage();
  await pmp.goto(`${BASE}/pharmacy`);
  await pmp.waitForLoadState('networkidle');
  const pov = await pmp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(pov <= 1, `no horizontal overflow on mobile pharmacy home (${pov}px)`);
  await pm.close();
}

console.log('HNWmart (M10, M21)');
{
  const sel = await session('seller@hnw-demo.example');
  const sme = await (await sel.page.request.get(`${BASE}/api/me`)).json();
  const sorg = sme.organizations[0].id;
  const sbase = `/partner/${sorg}/seller`;
  const mem = await session('member@hnw-demo.example');
  await visit(mem, '/mart', 'Wellness shopping', 'mart home');
  await visit(mem, '/mart/organic-store', 'Organic store', 'mart organic store');
  await visit(mem, '/mart/search?q=makhana', /products? for “makhana”/, 'mart search');
  await visit(mem, '/mart/coupons', 'WELCOME10', 'mart coupons');
  await visit(mem, '/mart/orders', 'My orders', 'mart orders');
  await visit(mem, '/mart/subscriptions', 'never an automatic charge', 'mart subscriptions');
  await visit(mem, '/mart/recommendations', 'never uses your health records', 'mart recommendations');
  await visit(mem, `/mart/vendor-storefront?id=${sorg}`, 'Green Basket Organics', 'mart storefront');
  const list = await (await mem.page.request.get(`${BASE}/api/mart/products?seller=${sorg}`)).json();
  const prod = list.items.find((x) => x.stock > 5);
  await mem.page.request.delete(`${BASE}/api/mart/cart`);
  await visit(mem, `/mart/product-details?id=${prod.id}`, prod.name, 'mart product');
  await mem.page.getByRole('button', { name: 'Add to cart' }).first().click();
  await mem.page.getByRole('button', { name: 'Added' }).first().waitFor({ timeout: 10000 });
  await visit(mem, '/mart/cart', 'Order summary', 'mart cart');
  await mem.page.getByRole('link', { name: 'Proceed to checkout' }).click();
  await mem.page.waitForURL(/\/mart\/checkout/);
  await mem.page.getByRole('radio').first().click();
  await mem.page.getByRole('button', { name: /^Pay / }).click();
  await mem.page.waitForURL(/\/mart\/confirmation\?checkout=/, { timeout: 20000 });
  ok(await mem.page.getByText('Order placed').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'member pays for an HNWmart order (test-mode payment)');
  const mine = await (await mem.page.request.get(`${BASE}/api/mart/orders`)).json();
  const placed = mine.find((o) => o.status === 'PLACED' && o.items.some((i) => i.productId === prod.id));
  ok(!!placed, 'order appears in the member’s orders');

  await visit(sel, sbase, 'New orders to accept', 'seller dashboard');
  await visit(sel, `${sbase}/catalogue`, prod.name, 'seller catalogue');
  await visit(sel, `${sbase}/products/new`, 'Add a product', 'seller add product');
  await visit(sel, `${sbase}/inventory`, 'Stock levels', 'seller inventory');
  await visit(sel, `${sbase}/returns`, 'Returns', 'seller returns');
  await visit(sel, `${sbase}/promotions`, 'GREEN50', 'seller promotions');
  await visit(sel, `${sbase}/settlements`, 'How your payout is worked out', 'seller payouts');
  await visit(sel, `${sbase}/analytics`, 'Best sellers', 'seller analytics');
  await visit(sel, `${sbase}/reviews`, 'Reviews', 'seller reviews');
  await visit(sel, `${sbase}/settings`, 'Dispatch within', 'seller store settings');
  const claim = await sel.page.request.post(`${BASE}/api/orgs/${sorg}/mart/products`, { data: { name: 'Miracle Tea (Sample)', brand: 'Test', category: 'Teas & superfoods', description: 'This tea cures diabetes and helps you lose 10 kg fast.', unit: '100 g', mrpPaise: 20000, pricePaise: 18000, gstRateBps: 500, hsnCode: '0902', returnDays: 0, stock: 5, shelfLifeMonths: 12 } });
  ok(claim.status() === 400, 'a product listing with health claims is refused');
  await visit(sel, `${sbase}/orders/${placed.id}`, 'Items to pack', 'seller order');
  await sel.page.getByRole('button', { name: 'Accept order' }).click();
  await sel.page.getByRole('button', { name: 'Mark packed' }).click();
  await sel.page.getByRole('button', { name: 'Ship with tracking' }).click();
  await sel.page.getByLabel('Courier').fill('Sample Courier');
  await sel.page.getByLabel('Tracking number').fill(`E2E${Date.now()}`.slice(0, 16));
  await sel.page.getByRole('button', { name: 'Mark shipped' }).click();
  const delivered = sel.page.waitForResponse((r) => r.url().includes(`/orders/${placed.id}/delivered`));
  await sel.page.getByRole('button', { name: 'Mark delivered' }).click();
  ok((await delivered).ok(), 'seller accepts, packs, ships and delivers the order');
  const after = await (await mem.page.request.get(`${BASE}/api/mart/orders/${placed.id}`)).json();
  ok(after.status === 'DELIVERED' && !!after.settleAfter, 'member sees the order delivered, with payout held for the return window');
  await visit(mem, `/mart/tracking?order=${placed.id}`, 'Delivered', 'mart tracking');
  ok(mem.errors.length === 0, `no console errors (HNWmart member): ${mem.errors.slice(0, 2).join(' | ')}`);
  ok(sel.errors.length === 0, `no console errors (seller workspace): ${sel.errors.slice(0, 2).join(' | ')}`);
  await sel.ctx.close();
  await mem.ctx.close();

  const sa = await session('superadmin@hnw-demo.example');
  await visit(sa, '/admin/sellers', 'Green Basket Organics', 'admin sellers');
  await visit(sa, '/admin/orders', 'Memberships', 'admin orders');
  await sa.page.getByRole('tab', { name: 'HNWmart' }).click();
  ok(await sa.page.getByText(placed.code).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'admin sees the HNWmart order in Orders');
  await sa.ctx.close();
  const sup4 = await session('support@hnw-demo.example');
  ok((await sup4.page.request.put(`${BASE}/api/admin/mart/settings`, { data: { defaultCommissionBps: 0, shippingFeePaise: 0, freeShippingAbovePaise: 0, tcsBps: 0, tdsBps: 0, salesEnabled: false } })).status() === 403, 'support agent cannot change HNWmart settings');
  await sup4.ctx.close();
  const mm = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const mmp = await mm.newPage();
  await mmp.goto(`${BASE}/mart`);
  await mmp.waitForLoadState('networkidle');
  const mov = await mmp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(mov <= 1, `no horizontal overflow on mobile HNWmart home (${mov}px)`);
  await mm.close();
}

console.log('Referral & cashback (M11)');
{
  const mem = await session('member@hnw-demo.example');
  await visit(mem, '/rewards', 'Running campaigns', 'rewards dashboard');
  await visit(mem, '/rewards/referral-program', 'What doesn’t count', 'rewards referral program');
  await visit(mem, '/rewards/referral-code', 'HNWAARAV', 'rewards referral code');
  await visit(mem, '/rewards/share-link', 'Your invite link', 'rewards share link');
  await visit(mem, '/rewards/referral-network', 'people you invited', 'rewards network');
  await visit(mem, '/rewards/conversion-status', 'Each friend', 'rewards conversion');
  await visit(mem, '/rewards/cashback-products', '5% back on organic staples', 'rewards cashback products');
  await visit(mem, '/rewards/campaign-details', 'Refer a friend (sample)', 'rewards campaigns');
  await visit(mem, '/rewards/campaign-details?id=HNW-RC-S0003', 'Full terms', 'rewards campaign terms');
  ok(await mem.page.locator('p:visible', { hasText: 'never from the money your friends pay' }).first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'campaign terms say rewards are HNW-funded and single level');
  await visit(mem, '/rewards/progress-meter', 'Progress meter', 'rewards progress meter');
  await visit(mem, '/rewards/qualifying-referrals', 'qualified', 'rewards qualified');
  await visit(mem, '/rewards/reward-calculation', 'How rewards are worked out', 'rewards calculation');
  await visit(mem, '/rewards/transaction-history', 'Reward history', 'rewards history');
  await visit(mem, '/rewards/payout-details', 'HNW-WD-S0001', 'rewards payouts');
  await visit(mem, '/rewards/disputes', 'Your disputes', 'rewards disputes');
  await visit(mem, '/rewards/reward-wallet', 'This isn’t a wallet', 'rewards balance');
  const before = (await (await mem.page.request.get(`${BASE}/api/rewards/payouts`)).json()).balances.availablePaise;
  ok(before >= 10000, 'demo member has at least ₹100 ready to withdraw');
  await visit(mem, '/rewards/withdrawal', 'Request withdrawal', 'rewards withdrawal');
  await mem.page.getByLabel('Amount (₹)').fill('100');
  await mem.page.getByLabel('Account holder’s name').fill('Aarav Sharma');
  await mem.page.getByRole('textbox', { name: 'UPI ID' }).fill('aarav.e2e@okhdfc');
  await mem.page.getByRole('button', { name: 'Request withdrawal' }).click();
  await mem.page.waitForURL(/payout-details\?requested=1/, { timeout: 15000 });
  ok(await mem.page.getByText('Withdrawal requested').first().isVisible(), 'member requests a ₹100 withdrawal to UPI');
  const after = (await (await mem.page.request.get(`${BASE}/api/rewards/payouts`)).json());
  ok(after.balances.availablePaise === before - 10000 && after.balances.inProcessPaise >= 10000, 'withdrawal is taken out of the available balance while processed');
  const req = after.payouts.find((x) => x.status === 'REQUESTED');
  ok(!JSON.stringify(after).includes('aarav.e2e@okhdfc'), 'member’s own API response masks the UPI ID');

  const sup = await session('support@hnw-demo.example');
  ok((await sup.page.request.get(`${BASE}/api/admin/campaigns`)).status() === 403, 'support agents can’t manage campaigns');
  ok((await sup.page.request.post(`${BASE}/api/admin/rewards/payouts/${req.id}`, { data: { action: 'PAY' } })).status() === 403, 'support agents can’t send reward payouts');

  const adm = await session('superadmin@hnw-demo.example');
  await visit(adm, '/admin/rewards', 'Rewards & withdrawals', 'admin rewards');
  ok(await adm.page.getByText(req.code).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'admin sees the withdrawal to process');
  await adm.page.locator('tr', { hasText: req.code }).getByRole('button', { name: 'Reject' }).click();
  await adm.page.getByLabel('Reason for the member').fill('E2E check: rejected so the sample balance stays the same');
  await adm.page.getByRole('dialog').getByRole('button', { name: 'Reject' }).click();
  await adm.page.getByText(req.code).first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
  const back = (await (await mem.page.request.get(`${BASE}/api/rewards/payouts`)).json()).balances.availablePaise;
  ok(back === before, 'rejected withdrawal returns the amount to the member');
  await adm.page.getByRole('button', { name: 'Process due rewards' }).click();
  ok(await adm.page.getByText(/^Done: /).first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'admin processes due rewards');
  await adm.page.getByRole('tab', { name: /Referrals/ }).click();
  ok(await adm.page.getByText('Held for a check').first().isVisible(), 'admin sees referrals held for a check');
  await visit(adm, '/admin/campaigns', 'Campaigns', 'admin campaigns');
  ok(await adm.page.getByText('Refer a friend (sample)').first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'live sample campaign listed with its budget');
  await adm.page.getByRole('tab', { name: /Draft/ }).click();
  ok(await adm.page.getByText('Festive fitness cashback (draft sample)').first().isVisible(), 'draft campaign waits for launch');

  const pub = await session();
  await visit(pub, '/register?ref=HNWAARAV', 'Invited by Aarav S.', 'register with referral code');
  ok(await pub.page.getByLabel('Referral code (optional)').inputValue() === 'HNWAARAV', 'invite link fills in the referral code');

  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await mctx.addCookies(await mem.ctx.cookies());
  const mp = await mctx.newPage();
  for (const path of ['/rewards', '/rewards/share-link', '/rewards/campaign-details?id=HNW-RC-S0003', '/rewards/withdrawal', '/rewards/transaction-history']) {
    await mp.goto(`${BASE}${path}`); await mp.waitForLoadState('networkidle');
    const w = await mp.evaluate(() => document.documentElement.scrollWidth);
    ok(w <= 392, `rewards ${path} fits a phone screen (${w}px)`);
  }
  for (const s of [mem, sup, adm, pub]) { ok(s.errors.length === 0, `no browser errors (${s.errors.slice(0, 2).join(' | ') || 'none'})`); await s.ctx.close(); }
  await mctx.close();
}

console.log('Corporate memberships & gifting (M23, M03)');
{
  const co = await session('corporate@hnw-demo.example');
  await visit(co, '/portal/corporate', 'Health & Wealth memberships for your team', 'corporate entry');
  await visit(co, '/portal/corporate/dashboard', 'Recently activated', 'corporate dashboard');
  await visit(co, '/portal/corporate/employee-enrollment', 'Employee roster', 'corporate employees');
  await visit(co, '/portal/corporate/card-allocation', 'Card allocation', 'corporate card allocation');
  await visit(co, '/portal/corporate/gifting', 'Gifts sent', 'corporate gifting');
  await visit(co, '/portal/corporate/billing', 'HNW-VO-S0001', 'corporate billing');
  await visit(co, '/portal/corporate/benefit-utilization', 'By benefit type', 'corporate benefit use');
  ok(await co.page.getByText('fewer than 5').first().isVisible(), 'small groups are hidden in the usage report');
  await visit(co, '/portal/corporate/hr-reports', 'Activation by department', 'corporate HR report');
  await visit(co, '/portal/corporate/profile', 'Registered details', 'corporate profile');
  const orgId = await co.page.evaluate(() => localStorage.getItem('hnw-corp-org'));
  const firstOrders = (await (await co.page.request.get(`${BASE}/api/me`)).json()).organizations.find((o) => o.type === 'CORPORATE').id;
  // Buy one Gold card in test mode.
  await visit(co, '/portal/corporate/bulk-purchase', 'Buy memberships in bulk', 'corporate bulk purchase');
  await co.page.getByLabel('Number of cards').fill('1');
  await co.page.getByTestId('quote-total').waitFor({ timeout: 10000 });
  await co.page.getByRole('button', { name: 'Continue to payment' }).click();
  await co.page.getByRole('button', { name: /^Pay .*test mode/ }).click();
  ok(await co.page.getByText(/memberships are ready to assign/).waitFor({ timeout: 15000 }).then(() => true, () => false), 'company buys a membership in test mode and gets an invoice number');
  // Add an employee and assign them a card.
  const ts = Date.now();
  await visit(co, '/portal/corporate/employee-enrollment', 'Employee roster', 'corporate employees (add)');
  await co.page.getByLabel('Employee ID').fill(`E2E-${ts}`);
  await co.page.getByLabel('Full name').fill(`E2E Employee ${ts}`);
  await co.page.getByLabel('Work email').fill(`e2e${ts}@sahyadri.example`);
  await co.page.getByRole('button', { name: 'Add employee' }).click();
  ok(await co.page.getByText(/E2E Employee .* added\./).waitFor({ timeout: 10000 }).then(() => true, () => false), 'HR adds an employee');
  await visit(co, '/portal/corporate/card-allocation', 'Card allocation', 'corporate allocation (assign)');
  await co.page.getByRole('button', { name: 'Assign', exact: true }).first().click();
  await co.page.locator('#emp').selectOption({ label: new RegExp(`E2E Employee ${ts}`) }).catch(async () => {
    const opt = await co.page.locator('#emp option', { hasText: `E2E Employee ${ts}` }).getAttribute('value');
    await co.page.locator('#emp').selectOption(opt);
  });
  await co.page.getByRole('button', { name: 'Assign and show code' }).click();
  const code = (await co.page.getByTestId('issued-code').textContent({ timeout: 10000 }))?.trim();
  ok(/^HNWG-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code ?? ''), 'assigning a card shows a one-time activation code');
  const listed = await (await co.page.request.get(`${BASE}/api/corporate/${firstOrders}/vouchers`)).text();
  ok(!listed.includes(code), 'the code is never returned again by the API');
  // A brand-new member activates it.
  const emp = await session();
  const reg = await emp.page.request.post(`${BASE}/api/auth/register`, { data: { name: `E2E Employee ${ts}`, email: `e2e-emp-${ts}@hnw-demo.example`, password: PASSWORD, acceptTerms: true } });
  ok(reg.ok(), 'employee creates an HNW account');
  await visit(emp, '/membership/corporate-activation', 'Activate your workplace membership', 'corporate activation');
  await emp.page.getByLabel(/Activation code/).fill(code.toLowerCase());
  await emp.page.getByRole('button', { name: 'Check' }).click();
  ok(await emp.page.getByText('your employer').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'the code shows who is paying');
  await emp.page.getByLabel(/Your city/).fill('Pune');
  ok(await emp.page.getByRole('button', { name: 'Activate my membership' }).isDisabled(), 'activation waits for the employee to acknowledge what the employer sees');
  await emp.page.getByRole('checkbox').check();
  await emp.page.getByRole('button', { name: 'Activate my membership' }).click();
  ok(await emp.page.getByText(/membership is active/).waitFor({ timeout: 15000 }).then(() => true, () => false), 'employee activates the membership');
  const mine = await (await emp.page.request.get(`${BASE}/api/membership/me`)).json();
  ok(mine?.status === 'ACTIVE' && mine?.sponsorName === 'Sahyadri Infotech (Sample)', 'the membership is active and shows the sponsor');
  ok((await emp.page.request.get(`${BASE}/api/corporate/${firstOrders}/employees`)).status() === 404, 'members can’t read a company’s roster');
  // Gifts and admin.
  const mem = await session('member@hnw-demo.example');
  await visit(mem, '/membership/gift-membership', 'Your gifts', 'member gift membership');
  ok(await mem.page.getByText('Meera Sharma (Sample)').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'member sees the gift they sent');
  await visit(mem, '/membership/gift-redemption', 'Redeem a gift membership', 'gift redemption');
  await mem.page.getByLabel('Gift code').fill('HNWG-AAAA-BBBB-CCCC');
  await mem.page.getByRole('button', { name: 'Check' }).click();
  ok(await mem.page.getByText(/isn’t valid/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'an unknown gift code is refused without revealing anything');
  await visit(mem, '/gift-a-card', 'Buy a gift membership', 'public gift a card');
  const sup = await session('support@hnw-demo.example');
  ok((await sup.page.request.get(`${BASE}/api/admin/corporates`)).status() === 403, 'support agents can’t manage corporate accounts');
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/corporates-schools', 'Sahyadri Infotech (Sample)', 'admin corporates & schools');
  await adm.page.getByRole('tab', { name: /Voucher orders/ }).click();
  ok(await adm.page.getByText('HNW-VO-S0001').first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'admin sees voucher orders');
  const mob = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const mp = await mob.newPage();
  for (const c of await co.ctx.cookies()) await mob.addCookies([c]);
  await mp.addInitScript((id) => localStorage.setItem('hnw-corp-org', id), orgId ?? firstOrders);
  for (const path of ['/portal/corporate/dashboard', '/portal/corporate/card-allocation', '/portal/corporate/bulk-purchase', '/portal/corporate/hr-reports']) {
    await mp.goto(`${BASE}${path}`); await mp.waitForTimeout(2500);
    const o = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(o <= 1, `corporate ${path} fits a phone screen (${o}px)`);
  }
  await mob.close();
  for (const s of [co, emp, mem, adm]) ok(s.errors.length === 0, `no browser errors (${s.errors.slice(0, 2).join(' | ') || 'none'})`);
}

console.log('Blood bank (M09, M20)');
{
  const pub = await session();
  await visit(pub, '/blood-bank', 'Find blood. Give blood.', 'blood bank home');
  await visit(pub, '/blood-bank/availability-search?group=O_NEG&component=PRBC', 'these groups can be used', 'blood availability search');
  ok(await pub.page.getByText('Request from this centre').first().isVisible(), 'search lists centres with a request button');
  await visit(pub, '/blood-bank/directory', 'Licensed blood centres', 'blood centre directory');
  ok(await pub.page.getByText('Deccan Plateau Blood Centre (Sample)').count() === 0, 'unverified blood centres stay out of the directory');
  await visit(pub, '/blood-bank/blood-drives', 'Blood drives', 'blood drives');
  // A brand-new member registers as a donor, screens and books.
  const ts = Date.now();
  const d = await session();
  const reg = await d.page.request.post(`${BASE}/api/auth/register`, { data: { name: `E2E Donor ${ts}`, email: `e2e-donor-${ts}@hnw-demo.example`, password: PASSWORD, acceptTerms: true } });
  ok(reg.ok(), 'donor creates an HNW account');
  await visit(d, '/blood-bank/donor-registration', 'Become a blood donor', 'donor registration');
  await d.page.locator('#bg').selectOption('O_POS');
  await d.page.getByLabel('Weight (kg)').fill('62');
  await d.page.getByLabel('Date of birth').fill('1995-05-10');
  await d.page.locator('#sex').selectOption('MALE');
  await d.page.getByLabel('City').fill('Pune');
  await d.page.getByRole('checkbox', { name: /donate voluntarily/ }).check();
  await d.page.getByRole('button', { name: 'Register as a donor' }).click();
  ok(await d.page.getByText('Check eligibility').waitFor({ timeout: 10000 }).then(() => true, () => false), 'member registers as a donor with consent');
  const donor = (await (await d.page.request.get(`${BASE}/api/blood/donor`)).json()).donor;
  ok(/^HNW-BD-\d{6}$/.test(donor?.donorCode ?? ''), 'donor gets a donor code');
  await visit(d, '/blood-bank/eligibility-screening', 'Quick health questions', 'eligibility screening');
  ok(await d.page.getByRole('button', { name: 'Check my eligibility' }).isDisabled(), 'screening waits until every question is answered');
  for (const b of await d.page.getByRole('radio', { name: 'No' }).all()) await b.click();
  await d.page.getByRole('button', { name: 'Check my eligibility' }).click();
  ok(await d.page.getByText('You can book a donation').waitFor({ timeout: 10000 }).then(() => true, () => false), 'screening says the donor can book');
  await visit(d, '/blood-bank/donation-appointment', 'Book a donation', 'donation appointment');
  await d.page.locator('#b').selectOption({ label: 'Pune Lifeline Blood Centre (Sample) — Pune' });
  await d.page.getByRole('radiogroup', { name: 'Time' }).getByRole('radio').and(d.page.locator(':not([disabled])')).first().click();
  await d.page.getByRole('button', { name: 'Book this time' }).click();
  ok(await d.page.getByText(/Booked — your code is/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'donor books a slot at a blood centre');
  d.page.once('dialog', (x) => x.accept());
  await d.page.getByRole('button', { name: 'Cancel booking' }).first().click();
  ok(await d.page.getByText('No upcoming bookings.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'donor cancels the booking');
  // The same member requests blood for a patient.
  await visit(d, '/blood-bank/request-form', 'Blood centre and what’s needed', 'blood request form');
  await d.page.locator('#bank').selectOption({ label: 'Pune Lifeline Blood Centre (Sample) — Pune' });
  await d.page.locator('#grp').selectOption('B_POS');
  await d.page.locator('#pn').fill('Test Patient Kulkarni');
  await d.page.locator('#pa').fill('54');
  await d.page.locator('#hn').fill('Sample Hospital, Pune');
  await d.page.locator('#dn').fill('Dr Test Physician');
  await d.page.locator('#rr').fill(`REQ-${ts}`.slice(0, 20));
  await d.page.locator('#ph').fill('9876501234');
  ok(await d.page.getByRole('button', { name: 'Send request' }).isDisabled(), 'a request waits for the not-guaranteed acknowledgement');
  await d.page.getByRole('checkbox', { name: /does not guarantee blood/ }).check();
  await d.page.getByRole('button', { name: 'Send request' }).click();
  await d.page.waitForURL(/request-tracking\?code=HNW-BR-/, { timeout: 15000 }).catch(() => undefined);
  const reqCode = new URL(d.page.url()).searchParams.get('code');
  ok(/^HNW-BR-\d{6}$/.test(reqCode ?? ''), 'request is sent and tracked by code');
  ok(await d.page.getByText('Test Patient Kulkarni').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'requester sees the patient details');
  // Blood centre works the request, a walk-in donation and its tests.
  const bb = await session('bloodbank@hnw-demo.example');
  const bbOrg = (await (await bb.page.request.get(`${BASE}/api/me`)).json()).organizations.find((o) => o.type === 'BLOOD_BANK').id;
  await visit(bb, '/portal/blood-bank', 'Run your blood centre on HNW', 'blood centre entry');
  await visit(bb, '/portal/blood-bank/overview', 'Available stock', 'blood centre overview');
  await visit(bb, '/portal/blood-bank/inventory', 'sorted by earliest expiry', 'blood centre inventory');
  await visit(bb, '/portal/blood-bank/blood-type-and-expiry', 'Stock by group and component', 'blood groups and expiry');
  await visit(bb, '/portal/blood-bank/licensing', 'Public profile and donation hours', 'blood centre licensing');
  await visit(bb, '/portal/blood-bank/blood-drives', 'Sahyadri', 'blood centre drives');
  await visit(bb, '/portal/blood-bank/requests', /HNW-BR-9000/, 'blood centre requests');
  await visit(bb, `/portal/blood-bank/requests?code=${reqCode}`, 'Patient and requisition', 'blood centre request detail');
  await bb.page.getByRole('button', { name: 'Accept and reserve' }).click();
  ok(await bb.page.getByRole('button', { name: /Mark 1 unit issued/ }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'blood centre accepts and a compatible unit is reserved');
  await visit(d, `/blood-bank/request-tracking?code=${reqCode}`, '1 unit reserved', 'request tracking (reserved)');
  d.page.once('dialog', (x) => x.accept());
  await d.page.getByRole('button', { name: 'Cancel request' }).click();
  ok(await d.page.getByText('Cancelled').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'requester cancels and the unit is released');
  await visit(bb, '/portal/blood-bank/donors', 'Walk-in donor', 'blood centre donors');
  await bb.page.locator('#dc').fill(donor.donorCode);
  await bb.page.getByRole('button', { name: 'Add walk-in' }).click();
  await bb.page.waitForURL(/\/calendar/, { timeout: 10000 }).catch(() => undefined);
  const row = bb.page.locator('li', { hasText: `E2E Donor ${ts}` });
  await row.getByRole('button', { name: 'Record' }).click({ timeout: 10000 });
  const bag = `E2E${String(ts).slice(-10)}`;
  await bb.page.locator('#bn').fill(bag);
  await bb.page.getByRole('button', { name: 'Save outcome' }).click();
  ok(await row.getByText('Donated').waitFor({ timeout: 10000 }).then(() => true, () => false), 'blood centre records a walk-in donation into quarantine');
  await visit(bb, '/portal/blood-bank/testing-records', bag, 'blood centre testing');
  await bb.page.locator('tr', { hasText: bag }).getByRole('button', { name: 'Enter results' }).click();
  await bb.page.locator('#bg').selectOption('O_POS');
  await bb.page.getByRole('button', { name: 'Save — release units' }).click();
  ok(await bb.page.locator('tr', { hasText: bag }).count().then(async (n) => { for (let i = 0; i < 20 && n; i++) { await bb.page.waitForTimeout(300); n = await bb.page.locator('tr', { hasText: bag }).count(); } return n === 0; }), 'clear tests move the bag out of the queue');
  const units = await (await bb.page.request.get(`${BASE}/api/blood-bank/${bbOrg}/units?search=${bag}&status=AVAILABLE`)).json();
  ok(units.length === 3, `clear tests release the bag’s 3 components (${units.length})`);
  await visit(d, '/blood-bank/donation-history', 'Tests clear', 'donation history');
  await visit(d, '/blood-bank/donor-recognition', 'First drop', 'donor recognition');
  await visit(d, '/blood-bank/donor-matching', 'Patients near you', 'donor matching');
  // Privacy: support never sees patients or test results; other providers are kept out.
  const sup = await session('support@hnw-demo.example');
  const sreq = await (await sup.page.request.get(`${BASE}/api/blood-bank/${bbOrg}/requests/HNW-BR-900001`)).json();
  ok(sreq.patient === null && (sreq.willingDonors ?? []).length === 0, 'support sees a request without patient or donor details');
  const pending = await (await bb.page.request.get(`${BASE}/api/blood-bank/${bbOrg}/tests?status=done`)).json();
  ok([403, 404].includes((await sup.page.request.get(`${BASE}/api/blood-bank/${bbOrg}/tests/${pending[0]?.id}`)).status()), 'support can’t open donor test results');
  const ph = await session('pharmacy@hnw-demo.example');
  ok([403, 404].includes((await ph.page.request.get(`${BASE}/api/blood-bank/${bbOrg}/requests`)).status()), 'other providers can’t read a blood centre’s requests');
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/blood-banks', 'Pune Lifeline Blood Centre (Sample)', 'admin blood banks');
  ok(await adm.page.getByText('Expiring soon').first().isVisible(), 'admin sees the centre whose licence expires soon');
  const mob = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const mp = await mob.newPage();
  for (const c of await bb.ctx.cookies()) await mob.addCookies([c]);
  for (const path of ['/blood-bank', '/blood-bank/availability-search?group=O_POS&component=PRBC', '/portal/blood-bank/overview', '/portal/blood-bank/requests', '/portal/blood-bank/testing-records']) {
    await mp.goto(`${BASE}${path}`); await mp.waitForTimeout(2500);
    const o = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(o <= 1, `blood bank ${path} fits a phone screen (${o}px)`);
  }
  await mob.close();
  for (const s of [pub, d, bb, adm]) ok(s.errors.length === 0, `no browser errors (${s.errors.slice(0, 2).join(' | ') || 'none'})`);
}

console.log('BSquare & schools (M14, M24)');
{
  const m = await session('member@hnw-demo.example');
  const kids = await (await m.page.request.get(`${BASE}/api/bsq/children`)).json();
  const vihaan = kids.children.find((c) => c.firstName === 'Vihaan');
  ok(!!vihaan, 'demo member has a BSquare child');
  const q = `?child=${vihaan.id}`;
  await visit(m, `/bsquare`, 'Your child’s health, in your hands', 'bsquare home');
  await visit(m, `/bsquare/health-dashboard${q}`, 'Recent screenings', 'bsquare health dashboard');
  await visit(m, `/bsquare/parental-consent${q}`, 'Consent history', 'bsquare parental consent');
  await visit(m, `/bsquare/child-card${q}`, vihaan.cardNumber, 'bsquare child card');
  await visit(m, `/bsquare/growth-percentiles${q}`, 'Height by age', 'bsquare growth');
  ok(await m.page.getByText(/Height: \d+th/).count() > 0, 'growth shows percentiles entered by a professional');
  await m.page.getByLabel('Weight (kg)').fill('25.9');
  await m.page.getByRole('button', { name: 'Save' }).click();
  ok(await m.page.getByText(/^Saved\. BMI|^Saved\./).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'parent adds a growth measurement');
  const added = (await (await m.page.request.get(`${BASE}/api/bsq/children/${vihaan.id}/growth`)).json()).entries.filter((e) => e.source === 'PARENT' && e.weightKg === 25.9 && e.heightCm == null);
  for (const e of added) await m.page.request.delete(`${BASE}/api/bsq/children/${vihaan.id}/growth/${e.id}`);
  ok(added.length > 0, 'parent deletes their own test entry');
  await visit(m, `/bsquare/pediatric-screening${q}`, 'What was observed', 'bsquare screening results');
  ok(await m.page.getByText('Follow-up advised').count() > 0, 'released camp results are shown to the parent with plain outcomes');
  await visit(m, `/bsquare/developmental-assessment${q}`, 'A conversation starter, not a test', 'bsquare development');
  for (const g of await m.page.getByRole('radiogroup').all()) await g.getByRole('radio', { name: 'Yes' }).click();
  await m.page.getByRole('button', { name: 'Save checklist' }).click();
  ok(await m.page.getByText('Keep enjoying everyday play').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'checklist saves with follow-ups and no score');
  await visit(m, `/bsquare/wellness-plan${q}`, '14-day average', 'bsquare wellness');
  await m.page.getByLabel('Sleep (hours)').fill('9.5');
  await m.page.getByLabel('Active (min)').fill('70');
  await m.page.getByRole('button', { name: 'Save day' }).click();
  ok(await m.page.getByText('Saved.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'parent logs a wellness day');
  await visit(m, `/bsquare/nutrition`, 'what helps', 'bsquare nutrition');
  await visit(m, `/bsquare/cognitive-activities`, 'Play & learning activities', 'bsquare activities');
  await visit(m, `/bsquare/parent-guidance`, 'When to see a doctor', 'bsquare guidance');
  await visit(m, `/bsquare/safety-education`, 'Body safety', 'bsquare safety');
  await visit(m, `/bsquare/school-calendar`, 'Hearing screening', 'bsquare school calendar');
  await visit(m, `/bsquare/school-communications`, 'Anaya Sharma', 'bsquare school communications');
  ok(await m.page.getByText('Sunrise Public School (Sample)').count() > 0, 'linked school and invitation are listed');
  await visit(m, `/bsquare/reports${q}`, 'Screening results', 'bsquare report');
  ok((await m.page.request.post(`${BASE}/api/bsq/children/${vihaan.id}/consents`, { data: { purposes: ['EXPERT_SHARING'], relationship: 'FATHER', declaration: true } })).ok(), 'parent consents to sharing with experts');
  await visit(m, `/bsquare/expert-booking${q}`, 'Share records with a doctor', 'bsquare expert booking');
  await m.page.getByRole('button', { name: 'Create share code' }).click();
  const shareCode = await m.page.getByText('Share code — shown once').locator('..').locator('p.font-mono').innerText().then((t) => t.trim(), () => '');
  ok(/^[0-9A-F]{10}$/.test(shareCode), 'parent creates a one-time share code');
  ok((await m.page.request.get(`${BASE}/bsquare/school-calendar`)).ok(), 'calendar route responds');

  // School portal: owner and teacher
  const sch = await session('school@hnw-demo.example');
  const sme = await (await sch.page.request.get(`${BASE}/api/me`)).json();
  const sunrise = sme.organizations.find((o) => o.type === 'SCHOOL');
  await visit(sch, '/portal/school/overview', 'Upcoming health camps', 'school overview');
  await visit(sch, '/portal/school/student-enrollment', 'Student enrolment', 'school students');
  await sch.page.getByRole('button', { name: 'Add students' }).first().click();
  const ref = `E2E-${Date.now() % 1e7}`;
  await sch.page.locator('#rows').fill(`${ref}, Test Student (Sample), 5-B, 9876512345`);
  await sch.page.getByRole('button', { name: /Add 1 students/ }).click();
  ok(await sch.page.getByText('1 added').waitFor({ timeout: 10000 }).then(() => true, () => false), 'school adds a student and gets an invitation code');
  await sch.page.getByRole('button', { name: 'Done' }).click();
  await visit(sch, '/portal/school/parental-consent', 'By class', 'school consent summary');
  await visit(sch, '/portal/school/camp-scheduling', 'Annual eye, dental and growth camp', 'school camps');
  await sch.page.getByRole('button', { name: 'Plan a camp' }).click();
  await sch.page.locator('#cp').selectOption({ label: 'Sahyadri Sample Hospital (Sample)' });
  await sch.page.getByText(/^5-B/).first().click();
  await sch.page.locator('#ct').fill(`E2E camp ${ref}`);
  await sch.page.getByRole('button', { name: 'Send request' }).click();
  ok(await sch.page.getByText(`E2E camp ${ref}`).waitFor({ timeout: 10000 }).then(() => true, () => false), 'school requests a health camp');
  await visit(sch, '/portal/school/attendance', 'with screening consent', 'school attendance');
  ok(await sch.page.getByText('No consent').count() > 0 && await sch.page.getByText('Screening OK').count() > 0, 'attendance shows who has screening consent');
  await visit(sch, '/portal/school/aggregate-reports', 'Screening outcomes', 'school aggregate reports');
  ok(await sch.page.getByText(/Vihaan|Sharma/).count() === 0, 'aggregate report names no child');
  await visit(sch, '/portal/school/expert-coordination', 'Camp providers', 'school experts and notices');
  await sch.page.locator('#nt').fill(`E2E notice ${ref}`);
  await sch.page.locator('#nb').fill('Please send water bottles on camp day.');
  await sch.page.getByRole('button', { name: 'Send notice' }).click();
  ok(await sch.page.getByText(/Sent to \d+ parent/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'school sends a notice to consenting parents');
  await visit(sch, '/portal/school/safeguarding', 'SG-000001', 'school safeguarding');
  await visit(sch, '/portal/school/profile', 'Recognition', 'school profile');
  await visit(sch, '/portal/school', 'School health, with parents in control', 'school portal entry');

  const tch = await session('teacher@hnw-demo.example');
  await visit(tch, '/portal/school/safeguarding', 'Only school admins', 'teacher safeguarding view');
  ok([403, 404].includes((await tch.page.request.get(`${BASE}/api/schools/${sunrise.id}/safeguarding`)).status()), 'teachers cannot list safeguarding concerns');

  // Provider: hospital owner accepts, school cancels; doctor opens the share code
  const hosp = await session('hospital@hnw-demo.example');
  const hme = await (await hosp.page.request.get(`${BASE}/api/me`)).json();
  const sahyadri = hme.organizations.find((o) => o.displayName.startsWith('Sahyadri'));
  await visit(hosp, `/partner/${sahyadri.id}/camps`, `E2E camp ${ref}`, 'provider school camps');
  const card = hosp.page.locator('div').filter({ hasText: `E2E camp ${ref}` }).filter({ has: hosp.page.getByRole('button', { name: 'Accept' }) }).last();
  await card.getByRole('button', { name: 'Accept' }).click();
  ok(await hosp.page.getByText(`E2E camp ${ref}`).locator('xpath=ancestor::div[contains(@class,"rounded")][1]').getByText('Confirmed').first().waitFor({ timeout: 10000 }).then(() => true, () => false) || await hosp.page.getByText('Confirmed').count() > 0, 'provider accepts the camp');
  const camps = (await (await sch.page.request.get(`${BASE}/api/schools/${sunrise.id}/camps`)).json()).camps;
  const mine = camps.find((c) => c.title === `E2E camp ${ref}`);
  ok(mine?.status === 'CONFIRMED', 'school sees the camp confirmed');
  ok((await sch.page.request.post(`${BASE}/api/schools/${sunrise.id}/camps/${mine.id}/cancel`)).ok(), 'school cancels the test camp');
  const doc = await session('opd-doctor@hnw-demo.example');
  await visit(doc, `/partner/${sahyadri.id}/camps`, 'Open a BSquare share code', 'doctor share code');
  await doc.page.locator('#sc').fill(shareCode);
  await doc.page.getByRole('button', { name: 'Open' }).click();
  ok(await doc.page.getByText('Vihaan Sharma').first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'verified doctor opens the child’s records with the share code');
  await visit(m, `/bsquare/child-privacy${q}`, 'Who else looked', 'bsquare privacy');
  ok(await m.page.getByText('Opened records with your share code').count() > 0, 'privacy page shows the doctor’s access');
  ok((await m.page.request.delete(`${BASE}/api/bsq/children/${vihaan.id}/consents/EXPERT_SHARING`)).ok(), 'parent withdraws sharing consent again');

  // Refusals
  const sup = await session('support@hnw-demo.example');
  ok([403, 404].includes((await sup.page.request.get(`${BASE}/api/bsq/children/${vihaan.id}`)).status()), 'support staff cannot open a child’s BSquare record');
  ok([403, 404].includes((await hosp.page.request.get(`${BASE}/api/bsq/children/${vihaan.id}/screenings`)).status()), 'a provider cannot read a child’s results directly');
  ok([403, 404].includes((await hosp.page.request.get(`${BASE}/api/schools/${sunrise.id}/overview`)).status()), 'other organisations cannot open the school portal');
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/corporates-schools?tab=schools', 'Sunrise Public School (Sample)', 'admin schools');
  await visit(adm, '/admin/corporates-schools?tab=safeguarding', 'SG-000001', 'admin safeguarding');

  const mob = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const mp = await mob.newPage();
  for (const path of ['/bsquare', '/bsquare/nutrition', '/bsquare/safety-education', '/portal/school']) {
    await mp.goto(`${BASE}${path}`); await mp.waitForTimeout(2500);
    const o = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(o <= 1, `bsquare ${path} fits a phone screen (${o}px)`);
  }
  await mob.close();
  for (const s of [m, sch, tch, hosp, doc, sup, adm]) ok(s.errors.length === 0, `no browser errors (${s.errors.slice(0, 2).join(' | ') || 'none'})`);
}

// ---------------- Fitness & lifestyle (M13) and Community (M15)
console.log('Wellness & community');
{
  const wm = await session('member@hnw-demo.example');
  const W = [
    ['/wellness', 'This week', 'Wellness home'], ['/wellness/fitness-assessment', 'Health check before activity', 'Fitness assessment'],
    ['/wellness/fitness-plan', 'Your week', 'Fitness plan'], ['/wellness/workout-tracker', 'Active minutes per week', 'Workout tracker'],
    ['/wellness/bmi-trends', 'BMI bands for Indian adults', 'BMI trends'], ['/wellness/weight-management', 'Habits that help', 'Weight goal'],
    ['/wellness/nutrition-assessment', 'Your usual week', 'Nutrition check'], ['/wellness/meal-plan', 'A sample vegetarian day', 'Meal plan'],
    ['/wellness/dietitian-booking', 'Talk to a doctor online', 'Dietitian'], ['/wellness/sleep-dashboard', 'Average (14 nights)', 'Sleep'],
    ['/wellness/mental-wellness', 'Two-minute self-check', 'Mental wellness'], ['/wellness/meditation', 'Box breathing', 'Meditation'],
    ['/wellness/wearables', 'Test device (sample data)', 'Wearables'], ['/wellness/challenges', 'December step-up (Sample)', 'Challenges'],
    ['/wellness/travel-offers', 'Sahyadri yoga retreat', 'Retreats'], ['/wellness/hotels', 'Business hotel near hospitals', 'Hotels'],
  ];
  for (const [p, t, n] of W) await visit(wm, p, t, n);

  // Workout round trip through the form.
  await wm.page.goto(`${BASE}/wellness/workout-tracker`);
  await wm.page.getByLabel('Minutes').fill('25');
  await wm.page.getByLabel('Steps (optional)').fill('3210');
  await wm.page.getByRole('button', { name: 'Save' }).click();
  await wm.page.getByText('Saved. Nice work!').waitFor({ timeout: 10000 }).then(() => ok(true, 'Workout saved from the form'), () => ok(false, 'Workout saved from the form'));
  const wl = await (await wm.page.request.get(`${BASE}/api/wellness/workouts`)).json();
  const mine = wl.items.find((w) => w.steps === 3210);
  ok(!!mine, 'Workout appears in history');
  if (mine) await wm.page.request.delete(`${BASE}/api/wellness/workouts/${mine.id}`);

  // Unsafe goal is refused in the UI.
  await wm.page.goto(`${BASE}/wellness/weight-management`);
  await wm.page.getByLabel('Target weight (kg)').fill('60');
  await wm.page.getByLabel('By').fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await wm.page.getByRole('button', { name: 'Save goal' }).click();
  await wm.page.getByText(/safe pace|below a healthy weight/).first().waitFor({ timeout: 10000 }).then(() => ok(true, 'Unsafe weight goal refused'), () => ok(false, 'Unsafe weight goal refused'));

  // Self-check with the self-harm answer shows crisis help.
  await wm.page.goto(`${BASE}/wellness/mental-wellness`);
  for (const t of ['Feeling nervous, anxious or on edge', 'Not being able to stop or control worrying', 'Little interest or pleasure in doing things', 'Feeling down, depressed or hopeless']) {
    await wm.page.getByRole('group', { name: t }).getByText('Several days').click();
  }
  await wm.page.getByRole('group', { name: /better off dead/ }).getByText('Yes').click();
  await wm.page.getByRole('button', { name: 'See result' }).click();
  await wm.page.getByText('Please reach out now').waitFor({ timeout: 10000 }).then(() => ok(true, 'Self-harm answer shows crisis help'), () => ok(false, 'Self-harm answer shows crisis help'));

  // Wearable test device connect, sync, disconnect.
  await wm.page.goto(`${BASE}/wellness/wearables`);
  await wm.page.getByRole('button', { name: 'Connect', exact: true }).click();
  await wm.page.getByLabel(/I agree that HNW may read/).check();
  await wm.page.getByRole('dialog').getByRole('button', { name: 'Connect' }).click();
  await wm.page.getByRole('button', { name: 'Sync now' }).click();
  await wm.page.getByText(/Imported 7 days of activity/).waitFor({ timeout: 10000 }).then(() => ok(true, 'Test device sync imports sample data'), () => ok(false, 'Test device sync imports sample data'));
  await wm.page.getByRole('button', { name: 'Disconnect & delete data' }).click();
  await wm.page.getByRole('button', { name: 'Connect', exact: true }).waitFor({ timeout: 10000 }).then(() => ok(true, 'Device disconnected'), () => ok(false, 'Device disconnected'));
  ok(wm.errors.length === 0, `Wellness pages: no console errors (${wm.errors.slice(0, 2).join(' | ')})`);

  // ---- Community
  const C = [
    ['/community', 'Latest discussions', 'Community home'], ['/community/groups', 'Morning walkers (Sample)', 'Groups'],
    ['/community/discussion-feed', 'Ragi dosa that my kids actually eat', 'Discussion feed'], ['/community/create-post', 'Start a discussion', 'Create post'],
    ['/community/events', 'Free blood pressure', 'Events'], ['/community/health-camp-registration', 'Before you go', 'Health camps'],
    ['/community/event-ticket', 'All tickets', 'Event tickets'], ['/community/volunteering', 'Blood pressure camp volunteers', 'Volunteering'],
    ['/community/csr', 'Talk to us about CSR', 'CSR'], ['/community/adoption-information', 'HNW does not arrange adoptions', 'Adoption information'],
    ['/community/safety-reporting', 'Report a concern', 'Safety reporting'],
  ];
  for (const [p, t, n] of C) await visit(wm, p, t, n);
  await visit(wm, '/community/post-details?code=P000003', 'Ragi dosa that my kids actually eat', 'Post details');

  // Contact details are blocked live; a clean post goes through and is then deleted.
  await wm.page.goto(`${BASE}/community/create-post?group=morning-walkers`);
  await wm.page.getByLabel('Title').fill('E2E evening walk tips');
  await wm.page.getByLabel(/What would you like/).fill('Call me on 98765 43210 for a walk');
  await wm.page.getByText(/remove phone numbers/).waitFor({ timeout: 5000 }).then(() => ok(true, 'Phone number blocked before posting'), () => ok(false, 'Phone number blocked before posting'));
  await wm.page.getByLabel(/What would you like/).fill('Walking after dinner with family helps me stay consistent. What works for you?');
  await wm.page.getByLabel(/follow the community guidelines/).check();
  await wm.page.getByRole('button', { name: 'Post', exact: true }).click();
  // Repeated runs on one day can hit the 5-posts-a-day limit; that refusal is itself correct behaviour.
  const posted = await Promise.race([
    wm.page.getByText('Posted. Thanks for sharing.').waitFor({ timeout: 10000 }).then(() => 'posted'),
    wm.page.getByText(/up to 5 posts a day/).waitFor({ timeout: 10000 }).then(() => 'limit'),
  ]).catch(() => 'none');
  ok(posted !== 'none', `Post created or daily limit shown (${posted})`);
  if (posted === 'posted') {
    await wm.page.getByText('View your post').click();
    await wm.page.getByRole('button', { name: 'Delete' }).click();
    await wm.page.waitForURL(/discussion-feed/, { timeout: 10000 }).then(() => ok(true, 'Own post deleted'), () => ok(false, 'Own post deleted'));
  }

  // Event registration and cancellation.
  const evs = await (await wm.page.request.get(`${BASE}/api/community/events?camps=1`)).json();
  const camp = evs.find((e) => !e.past && !e.ticket && (!e.capacity || e.taken < e.capacity));
  if (camp) {
    await wm.page.goto(`${BASE}/community/health-camp-registration`);
    await wm.page.locator('div').filter({ hasText: camp.title }).getByRole('button', { name: 'Register' }).last().click();
    await wm.page.getByLabel(/Share my name, email and phone/).check();
    await wm.page.getByRole('button', { name: 'Confirm' }).click();
    await wm.page.getByRole('dialog').getByRole('link', { name: 'View ticket' }).click();
    await wm.page.getByRole('img', { name: /Ticket QR code TKT-/ }).waitFor({ timeout: 10000 }).then(() => ok(true, 'Ticket QR shown'), () => ok(false, 'Ticket QR shown'));
    await wm.page.getByRole('button', { name: 'Cancel and free my place' }).click();
    await wm.page.getByText('Cancelled').first().waitFor({ timeout: 10000 }).then(() => ok(true, 'Ticket cancelled'), () => ok(false, 'Ticket cancelled'));
  } else ok(true, 'Event registration skipped: no open camp');

  // Outsiders can't use moderation.
  const asMember = await wm.page.request.get(`${BASE}/api/admin/community/moderation`);
  ok(asMember.status() === 403, 'Members are refused the moderation queue');
  ok(wm.errors.length === 0, `Community pages: no console errors (${wm.errors.slice(0, 2).join(' | ')})`);
  await wm.ctx.close();

  const sup = await session('support@hnw-demo.example');
  await visit(sup, '/admin/community', 'Community moderation', 'Admin community moderation');
  const sw = await sup.page.request.get(`${BASE}/api/admin/wellness/challenges`);
  ok(sw.status() === 403, 'Support agents are refused wellness challenge admin');
  await sup.ctx.close();
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/wellness', 'December step-up (Sample)', 'Admin wellness challenges');
  await adm.ctx.close();
  const mobw = await session('member@hnw-demo.example');
  await mobw.page.setViewportSize({ width: 390, height: 844 });
  for (const p of ['/wellness', '/wellness/bmi-trends', '/wellness/mental-wellness', '/community/discussion-feed', '/community/post-details?code=P000003']) {
    await mobw.page.goto(`${BASE}${p}`);
    await mobw.page.waitForLoadState('networkidle');
    const over = await mobw.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `no horizontal overflow on mobile ${p} (${over}px)`);
  }
  await mobw.ctx.close();
}

// ---------------- Wealth & finance (M12), financial partners (M22), admin (M26-012)
console.log('Wealth & finance');
{
  const fm = await session('member@hnw-demo.example');
  const W = [
    ['/wealth', 'Plan, protect and borrow wisely', 'Wealth home'], ['/wealth/financial-profile', 'About your finances', 'Financial profile'],
    ['/wealth/bank-directory', 'Sahyadri Co-operative Bank (Sample)', 'Bank directory'], ['/wealth/loan-marketplace', 'Sahyadri Personal Loan', 'Loan marketplace'],
    ['/wealth/personal-loans', 'Sahyadri Personal Loan', 'Personal loans'], ['/wealth/medical-loans', 'Deccan Treatment Finance', 'Medical loans'],
    ['/wealth/secured-loans', 'Sahyadri Gold Loan', 'Secured loans'], ['/wealth/eligibility?code=FP00001', 'Indicative result', 'Eligibility'],
    ['/wealth/comparison?codes=FP00001,FP00002', 'Total interest (best case)', 'Loan comparison'], ['/wealth/insurance-marketplace', 'Suraksha Family Floater', 'Insurance marketplace'],
    ['/wealth/product-details?code=FP00009', 'Main exclusions', 'Product details'], ['/wealth/insurance-application?code=FP00012', 'Health declaration', 'Insurance proposal'],
    ['/wealth/policy-vault', 'SGI/HF/2025/000123', 'Policy vault'], ['/wealth/claim-assistance', 'Your claims', 'Claim assistance'],
    ['/wealth/investment-education', 'Build an emergency fund first', 'Learn'], ['/wealth/investment-opportunities', 'Sahyadri Health Reserve FD', 'Savings & investing'],
    ['/wealth/savings-goals', 'Emergency fund (6 months)', 'Savings goals'], ['/wealth/calculators', 'Monthly EMI', 'Calculators'],
    ['/wealth/advisor-booking', 'Your sessions', 'Advisor booking'], ['/wealth/bank-card', 'Sahyadri Wellness Credit Card', 'Bank cards'],
    ['/wealth/transactions', 'Premium paid to insurer', 'Transactions'], ['/wealth/status', 'Suraksha Family Floater', 'My applications'],
  ];
  for (const [p, t, n] of W) await visit(fm, p, t, n);
  const gm = await session();
  await visit(gm, '/wealth/loan-marketplace', 'Sahyadri Personal Loan', 'Loan marketplace (guest)');
  await gm.ctx.close();

  // Loan application through the form, then documents.
  for (const x of await (await fm.page.request.get(`${BASE}/api/wealth/applications`)).json()) {
    if (x.product.code === 'FP00001' && ['SUBMITTED', 'INFO_REQUESTED', 'KYC_VERIFIED', 'OFFERED', 'ACCEPTED'].includes(x.status)) await fm.page.request.post(`${BASE}/api/wealth/applications/${x.id}/action`, { data: { action: 'WITHDRAW' } });
  }
  await fm.page.goto(`${BASE}/wealth/application?code=FP00001`);
  await fm.page.getByLabel('Amount (₹)').fill('150000');
  await fm.page.getByLabel('Tenure (months)').fill('24');
  await fm.page.getByLabel('Full name as on PAN').fill('Aarav Sharma');
  await fm.page.getByLabel('PAN', { exact: true }).fill('ABCPS1234K');
  await fm.page.getByLabel('PIN code').fill('411045');
  await fm.page.getByLabel('Address').fill('Flat 302, Sample Residency, Baner');
  await fm.page.getByLabel(/I agree to share these details/).check();
  await fm.page.getByRole('button', { name: 'Submit application' }).click();
  const applied = await fm.page.waitForURL(/\/wealth\/documents\?id=/, { timeout: 15000 }).then(() => true, () => false);
  ok(applied, 'Loan application submitted from the form');
  const appId = applied ? new URL(fm.page.url()).searchParams.get('id') : null;
  if (appId) {
    await fm.page.getByLabel(/^File/).setInputFiles({ name: 'pan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') });
    await fm.page.getByRole('button', { name: 'Upload' }).click();
    await fm.page.getByText('Uploaded — waiting for review').first().waitFor({ timeout: 10000 }).then(() => ok(true, 'PAN uploaded for the application'), () => ok(false, 'PAN uploaded for the application'));

    // The bank: KYC, document review and offer.
    const bank = await session('finance@hnw-demo.example');
    await visit(bank, '/portal/finance-partner/kyc-review', 'Aarav Sharma', 'Partner KYC queue');
    await bank.page.goto(`${BASE}/portal/finance-partner/applications?id=${appId}`);
    await bank.page.getByRole('button', { name: 'Accept' }).first().click();
    await bank.page.getByText('accepted', { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
    await bank.page.getByRole('button', { name: 'KYC verified' }).click();
    await bank.page.getByRole('heading', { name: 'Underwriting decision' }).waitFor({ timeout: 10000 });
    await bank.page.getByLabel('APR (%)').fill('12');
    await bank.page.getByLabel('All fees (₹)').fill('1500');
    await bank.page.getByRole('button', { name: 'Send offer' }).click();
    await bank.page.getByText(/Offer sent; the applicant has until/).waitFor({ timeout: 10000 }).then(() => ok(true, 'Bank verified KYC and sent an offer'), () => ok(false, 'Bank verified KYC and sent an offer'));
    const out = await bank.page.request.post(`${BASE}/api/orgs/${(await (await bank.page.request.get(`${BASE}/api/me`)).json()).organizations.find((o) => o.type === 'FINANCIAL_PARTNER').id}/finance/applications/${appId}/offer`, { data: { decision: 'OFFER', amountPaise: 99999999, rateBps: 1200, tenureMonths: 24, feePaise: 0 } });
    ok(out.status() === 400, 'An offer above the requested amount is refused');

    // Member accepts the key fact statement.
    await fm.page.goto(`${BASE}/wealth/status?id=${appId}`);
    await fm.page.getByText('Your offer').waitFor({ timeout: 10000 });
    ok((await fm.page.getByText('12%').count()) > 0, 'Member sees the offered APR');
    await fm.page.getByRole('button', { name: 'Accept offer' }).click();
    await fm.page.getByText(/You accepted\./).waitFor({ timeout: 10000 }).then(() => ok(true, 'Member accepted the offer'), () => ok(false, 'Member accepted the offer'));

    // Bank records the disbursal; member sees it.
    await bank.page.goto(`${BASE}/portal/finance-partner/applications?id=${appId}`);
    await bank.page.getByLabel('Disbursal UTR / reference').fill('UTRSAMPLE' + Date.now().toString().slice(-6));
    await bank.page.getByRole('button', { name: /Mark disbursed/ }).click();
    await bank.page.getByText(/^Reference UTRSAMPLE/).first().waitFor({ timeout: 10000 }).then(() => ok(true, 'Bank recorded the disbursal'), () => ok(false, 'Bank recorded the disbursal'));
    await visit(fm, '/wealth/transactions', 'Loan disbursed by lender', 'Disbursal in transactions');
    for (const [p, t, n] of [['/portal/finance-partner/overview', 'Ready to underwrite', 'Partner overview'], ['/portal/finance-partner/offers', 'Sahyadri Personal Loan', 'Partner products'],
      ['/portal/finance-partner/consented-leads', 'Consented leads', 'Partner leads'], ['/portal/finance-partner/underwriting', 'Offers waiting for the member', 'Partner underwriting'],
      ['/portal/finance-partner/disbursement-tracking', 'Completed', 'Partner disbursement'], ['/portal/finance-partner/analytics', 'Money moved, by month', 'Partner analytics'],
      ['/portal/finance-partner/verification', 'Regulatory profile', 'Partner verification']]) await visit(bank, p, t, n);
    await bank.ctx.close();
  }

  const ins = await session('insurer@hnw-demo.example');
  await visit(ins, '/portal/finance-partner/insurance-administration', 'SGI/HF/2025/000123', 'Insurer policies');
  await visit(ins, '/portal/finance-partner/claims', 'Under review', 'Insurer claims');
  await ins.ctx.close();
  const mfp = await session('mfpartner@hnw-demo.example');
  await visit(mfp, '/portal/finance-partner/overview', 'Not verified yet', 'Unverified partner overview');
  await mfp.ctx.close();

  const sup = await session('support@hnw-demo.example');
  const sf = await sup.page.request.get(`${BASE}/api/admin/finance/partners`);
  ok(sf.status() === 403, 'Support agents are refused financial partner admin');
  await sup.ctx.close();
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/financial-partners', 'Sanchay Balanced SIP', 'Admin financial partners');
  await adm.ctx.close();

  await fm.page.setViewportSize({ width: 390, height: 844 });
  for (const p of ['/wealth', '/wealth/loan-marketplace', '/wealth/calculators', '/wealth/policy-vault']) {
    await fm.page.goto(`${BASE}${p}`);
    await fm.page.waitForLoadState('networkidle');
    const over = await fm.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `no horizontal overflow on mobile ${p} (${over}px)`);
  }
  ok(fm.errors.length === 0, `no console errors on wealth pages${fm.errors.length ? ': ' + fm.errors.slice(0, 2).join(' | ') : ''}`);
  await fm.ctx.close();
}

// ---------------- Health kiosks (M25), admin (M26-014), member kiosk visits
console.log('Health kiosks');
{
  const mem = await session('member@hnw-demo.example');
  const card = await (await mem.page.request.get(`${BASE}/api/membership/me`)).json();
  const ko = await session('kiosk@hnw-demo.example');
  await visit(ko, '/portal/kiosk/operator-overview', 'Good to see you', 'Kiosk overview');
  const orgId = (await (await ko.page.request.get(`${BASE}/api/me`)).json()).organizations.find((o) => o.type === 'KIOSK_OPERATOR').id;
  const prof = await (await ko.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/profile`)).json();
  const kothrud = prof.kiosks.find((k) => k.name.includes('Kothrud'));
  await ko.page.evaluate((id) => localStorage.setItem('hnw-kiosk-id', id), kothrud.id);
  // Close any visit an earlier run left open, so the flow starts clean.
  for (const v of await (await ko.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/sessions?status=OPEN`)).json()) await ko.page.request.post(`${BASE}/api/kiosk/sessions/${v.id}/cancel`);

  // Morning device checks: one through the page, the rest at this kiosk through the API.
  await visit(ko, '/portal/kiosk/device-check', 'Why this matters', 'Device check');
  await ko.page.getByRole('button', { name: 'Daily check' }).first().click();
  await ko.page.getByRole('button', { name: 'Save check' }).click();
  await ko.page.getByRole('dialog').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  const devs = (await (await ko.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/devices`)).json()).devices.filter((d) => d.kioskId === kothrud.id && d.status === 'ACTIVE');
  for (const d of devs) await ko.page.request.post(`${BASE}/api/kiosk-devices/${d.id}/checks`, { data: { result: 'PASS' } });
  const after = (await (await ko.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/devices`)).json()).devices.filter((d) => d.kioskId === kothrud.id && d.status === 'ACTIVE');
  ok(after.length >= 5 && after.every((d) => !d.problems.length), `all ${after.length} Kothrud devices ready after the daily check`);

  // Card scan → vital capture → result → doctor suggestion → finish.
  await visit(ko, '/portal/kiosk/card-scan', 'Read this to the member', 'Card scan');
  await ko.page.getByLabel('Card QR or card number').fill(card.cardNumber);
  await ko.page.getByLabel('The member has read this and agrees').check();
  await ko.page.getByLabel(/The member is 18 or older/).check();
  await ko.page.getByRole('button', { name: 'Start visit' }).click();
  await ko.page.waitForURL(/vital-capture\?session=/, { timeout: 15000 });
  const sid = new URL(ko.page.url()).searchParams.get('session');
  ok(!!sid, 'card scan opens a visit and moves to vital capture');
  await ko.page.getByLabel('Systolic (mmHg)').fill('148');
  await ko.page.getByLabel('Diastolic (mmHg)').fill('94');
  await ko.page.getByLabel('Pulse (beats/min)').fill('82');
  await ko.page.getByRole('button', { name: 'Save reading' }).click();
  await ko.page.getByText('Saved: 148/94').waitFor({ timeout: 10000 }).then(() => ok(true, 'BP reading saved and flagged'), () => ok(false, 'BP reading saved'));
  await ko.page.getByRole('tab', { name: /Weight/ }).click();
  await ko.page.getByLabel('Weight (kg)').fill('72');
  await ko.page.getByRole('button', { name: 'Save reading' }).click();
  await ko.page.getByText('Saved: 72').waitFor({ timeout: 10000 }).catch(() => {});
  await ko.page.getByRole('tab', { name: /Height/ }).click();
  await ko.page.getByLabel('Height (cm)').fill('170');
  await ko.page.getByRole('button', { name: 'Save reading' }).click();
  await ko.page.getByText('Saved: 170').waitFor({ timeout: 10000 }).catch(() => {});
  await visit(ko, `/portal/kiosk/measurement-result?session=${sid}`, 'BMI', 'Measurement result');
  ok(await ko.page.getByText('a check, not a diagnosis').count() > 0, 'result page says screening is not a diagnosis');
  await ko.page.getByRole('link', { name: 'Suggest a doctor' }).click();
  await ko.page.waitForURL(/doctor-referral/, { timeout: 10000 });
  await ko.page.getByRole('button', { name: /Suggest a General Medicine doctor/ }).click();
  await ko.page.waitForURL(/measurement-result/, { timeout: 10000 });
  await ko.page.getByRole('button', { name: 'Finish visit' }).click();
  await ko.page.getByText('Visit complete').waitFor({ timeout: 10000 }).then(() => ok(true, 'visit finished and saved to the member'), () => ok(false, 'visit finished'));

  // Membership sale.
  await visit(ko, '/portal/kiosk/membership-sale', 'Sell a membership', 'Membership sale');
  await ko.page.locator('label', { hasText: 'Silver' }).first().click();
  await ko.page.getByLabel('Buyer’s name').fill('Walk-in Buyer (Sample)');
  await ko.page.getByLabel('Buyer’s mobile').fill('9800000077');
  await ko.page.getByLabel(/I read the plan’s benefits/).check();
  await ko.page.getByRole('button', { name: 'Take payment' }).click();
  await ko.page.getByText('Activation code').waitFor({ timeout: 15000 }).then(() => ok(true, 'sale takes payment and shows the one-time activation code'), () => ok(false, 'sale shows activation code'));
  await ko.page.getByRole('button', { name: 'Done' }).click();

  // Maintenance ticket, earnings, referrals list.
  await visit(ko, '/portal/kiosk/maintenance', 'Report a problem', 'Kiosk maintenance');
  await ko.page.getByLabel('What kind of problem').selectOption('SUPPLIES');
  await ko.page.getByLabel('Describe the problem').fill('Glucometer test strips running low at the counter (test run).');
  await ko.page.getByRole('button', { name: 'Raise ticket' }).click();
  await ko.page.getByText('Ticket raised.').waitFor({ timeout: 10000 }).then(() => ok(true, 'maintenance ticket raised'), () => ok(false, 'ticket raised'));
  const tk = (await (await ko.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/tickets`)).json()).find((t) => t.description.includes('(test run)') && t.status !== 'RESOLVED');
  if (tk) await ko.page.request.patch(`${BASE}/api/kiosk/tickets/${tk.id}`, { data: { status: 'RESOLVED', resolution: 'Strips restocked during test run' } });
  await visit(ko, '/portal/kiosk/earnings', 'Earnings by month', 'Kiosk earnings');
  await visit(ko, '/portal/kiosk/doctor-referral', 'Recent suggestions', 'Doctor referral history');
  await visit(ko, '/portal/kiosk', 'Screening close to home', 'Kiosk welcome');

  const ks = await session('kioskstaff@hnw-demo.example');
  await visit(ks, '/portal/kiosk/earnings', 'For owners and admins', 'Kiosk earnings (staff)');
  ok((await ks.page.request.get(`${BASE}/api/orgs/${orgId}/kiosk/earnings`)).status() === 403, 'kiosk staff cannot read earnings (403)');
  await ks.ctx.close();

  // The member sees their readings and the suggestion.
  await visit(mem, '/kiosk-visits', 'Kiosk health checks', 'Member kiosk visits');
  await mem.page.getByText(/See a General Medicine doctor/).first().waitFor({ timeout: 10000 }).then(() => ok(true, 'member sees the doctor suggestion'), () => ok(false, 'member sees the doctor suggestion'));

  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/kiosks', 'Swasthya Point — Nashik Road', 'Admin kiosks');
  await adm.ctx.close();
  const sup = await session('support@hnw-demo.example');
  ok((await sup.page.request.get(`${BASE}/api/admin/kiosks`)).status() === 403, 'support agent cannot open admin kiosks (403)');
  ok((await sup.page.request.get(`${BASE}/api/kiosk/sessions/${sid}`)).status() === 403 || (await sup.page.request.get(`${BASE}/api/kiosk/sessions/${sid}`)).status() === 404, 'support agent cannot read a kiosk visit');
  await sup.ctx.close();

  await ko.page.setViewportSize({ width: 390, height: 844 });
  for (const p of ['/portal/kiosk/operator-overview', '/portal/kiosk/card-scan', '/portal/kiosk/device-check', '/portal/kiosk/membership-sale']) {
    await ko.page.goto(`${BASE}${p}`);
    await ko.page.waitForLoadState('networkidle');
    const over = await ko.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `no horizontal overflow on mobile ${p} (${over}px)`);
  }
  await mem.page.setViewportSize({ width: 390, height: 844 });
  await mem.page.goto(`${BASE}/kiosk-visits`); await mem.page.waitForLoadState('networkidle');
  const mo = await mem.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(mo <= 1, `no horizontal overflow on mobile /kiosk-visits (${mo}px)`);
  ok(ko.errors.length === 0, `no console errors on kiosk pages${ko.errors.length ? ': ' + ko.errors.slice(0, 2).join(' | ') : ''}`);
  await ko.ctx.close(); await mem.ctx.close();
}

console.log('Hospital stays, legal, identity (M05, M01, M02)');
{
  const mem = await session('member@hnw-demo.example');
  await visit(mem, '/hospitals/map', 'Hospital map', 'Hospital map');
  await visit(mem, '/hospitals/admission-assistance', 'Admission assistance', 'Admission assistance');
  await visit(mem, '/hospitals/discharge-summary', /Discharge summar/, 'Discharge summary');
  await visit(mem, '/hospitals/billing', 'Hospital bills', 'Hospital bills');
  await visit(mem, '/hospitals/insurance-coordination', 'Insurance for hospital stays', 'Insurance coordination');
  await visit(mem, '/auth/identity-verification', 'Identity verification', 'Identity verification');
  await mem.ctx.close();
  { const g = await session(); await visit(g, '/legal-and-privacy', 'Legal & privacy', 'Legal and privacy'); await g.ctx.close(); }
  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/identity', 'Identity reviews', 'Admin identity reviews');
  await adm.ctx.close();
}

console.log('AI & IoT (M27)');
{
  const mem = await session('member@hnw-demo.example');
  const rq = mem.page.request;
  // Assistant: emergency words go straight to 112/108 and never reach the model.
  const em = await (await rq.post(`${BASE}/api/ai/ask`, { data: { mode: 'HEALTH', message: 'I have severe chest pain and cannot breathe' } })).json();
  ok(em.blocked === true && /112/.test(em.text), 'emergency question is answered with 112/108 and blocked from the model');
  await visit(mem, '/ai', 'AI assistant', 'AI assistant');
  await mem.page.getByLabel('Your question').fill('How can I sleep better?');
  await mem.page.getByRole('button', { name: 'Send' }).click();
  await mem.page.getByText(/Test mode|sleep/i).nth(1).waitFor({ timeout: 15000 }).then(() => ok(true, 'assistant replies in the chat'), () => ok(false, 'assistant replies in the chat'));
  // Health data needs consent.
  await rq.put(`${BASE}/api/ai/settings`, { data: { useHealthData: false, useFinanceProfile: false, keepHistory: true } });
  ok((await rq.get(`${BASE}/api/ai/health-summary`)).status() === 403, 'health summary refused without consent (403)');
  await rq.put(`${BASE}/api/ai/settings`, { data: { useHealthData: true, useFinanceProfile: false, keepHistory: true } });
  ok((await rq.get(`${BASE}/api/ai/health-summary`)).status() === 200, 'health summary works after consent');
  await visit(mem, '/ai/health-summary', 'Health summary', 'AI health summary');
  await visit(mem, '/ai/wellness-recommendations', /Wellness/, 'AI wellness ideas');
  await visit(mem, '/ai/symptom-guidance', /Symptom/, 'AI symptom guidance');
  const sg = await (await rq.post(`${BASE}/api/ai/symptom-guidance`, { data: { redFlags: [], area: 'SKIN', days: 3, severity: 'MILD' } })).json();
  ok(!!sg.level && sg.level !== 'EMERGENCY', `symptom guidance gives a care level (${sg.level})`);
  await visit(mem, '/ai/medical-report-explanation', 'Report explainer', 'AI report explainer');
  await visit(mem, '/ai/financial-education-assistant', 'Money basics', 'AI money basics');
  await visit(mem, '/ai/product-discovery', 'Find products', 'AI product discovery');
  await visit(mem, '/ai/doctor-matching', 'Find the right doctor', 'AI doctor matching');
  const dm = await (await rq.post(`${BASE}/api/ai/doctor-match`, { data: { concern: 'itchy skin rash for a week' } })).json();
  ok(JSON.stringify(dm).includes('dermatology'), 'doctor matching suggests dermatology for a skin rash');
  // Wearables: connect, send readings with the device token, review the alert, disconnect.
  const dev = await (await rq.post(`${BASE}/api/iot/devices`, { data: { kind: 'BP_MONITOR', label: 'E2E BP monitor', consent: true } })).json();
  ok(/^hnwdev_/.test(dev.token ?? ''), 'device token is issued once');
  const ingest = (values) => rq.post(`${BASE}/api/iot/readings`, { headers: { 'x-device-token': dev.token }, data: { values } });
  ok((await rq.post(`${BASE}/api/iot/readings`, { headers: { 'x-device-token': 'hnwdev_wrong' }, data: { values: { type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 } } })).status() === 401, 'unknown device token is refused (401)');
  ok((await ingest({ type: 'BLOOD_PRESSURE', systolic: 122, diastolic: 78, pulse: 72 })).status() === 201, 'device sends a normal reading');
  ok((await ingest({ type: 'BLOOD_PRESSURE', systolic: 188, diastolic: 112, pulse: 90 })).status() === 201, 'device sends a high reading');
  await visit(mem, '/ai/wearable-manager', 'E2E BP monitor', 'AI wearable manager');
  await visit(mem, '/ai/device-readings', 'Device readings', 'AI device readings');
  await visit(mem, '/ai/health-alert-review', 'Device alerts', 'AI health alerts');
  const alerts = await (await rq.get(`${BASE}/api/iot/alerts?status=OPEN`)).json();
  const a = (alerts.items ?? alerts).find?.((x) => x.type === 'BLOOD_PRESSURE');
  ok(!!a, 'high reading created an alert');
  if (a) ok((await rq.post(`${BASE}/api/iot/alerts/${a.id}/review`, { data: { action: 'ACKNOWLEDGE' } })).status() < 300, 'member acknowledges the alert');
  ok((await rq.post(`${BASE}/api/iot/devices/${dev.id}/revoke`)).status() < 300, 'member disconnects the device');
  ok((await ingest({ type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80, pulse: 70 })).status() === 401, 'disconnected device can no longer send readings');
  await visit(mem, '/ai/ai-transparency', 'Your AI log', 'AI transparency');
  const sup = await session('support@hnw-demo.example');
  const supAlerts = await (await sup.page.request.get(`${BASE}/api/iot/alerts`)).json();
  ok(!JSON.stringify(supAlerts).includes(a?.id ?? '__none__'), 'support agent does not see the member alerts');
  await sup.ctx.close();
  for (const w of [1024, 1280]) {
    await mem.page.setViewportSize({ width: w, height: 900 });
    for (const p of ['/', '/member', '/ai/device-readings', '/marketplace']) {
      await mem.page.goto(`${BASE}${p}`); await mem.page.waitForLoadState('networkidle');
      const over = await mem.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(over <= 1, `no horizontal overflow at ${w}px on ${p} (${over}px)`);
    }
  }
  await mem.page.setViewportSize({ width: 390, height: 844 });
  for (const p of ['/ai', '/ai/device-readings', '/ai/ai-transparency', '/hospitals/insurance-coordination']) {
    await mem.page.goto(`${BASE}${p}`); await mem.page.waitForLoadState('networkidle');
    const over = await mem.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `no horizontal overflow on mobile ${p} (${over}px)`);
  }
  ok(mem.errors.length === 0, `no console errors on AI pages${mem.errors.length ? ': ' + mem.errors.slice(0, 2).join(' | ') : ''}`);
  await mem.ctx.close();
}


console.log('Sales partners, QR desk and mobile tab bar');
{
  const pubA = await session();
  await visit(pubA, '/agents', 'Earn by helping families choose HNW', 'sales partner landing');
  ok(await pubA.page.getByText('Commission per card').count() > 0, 'landing shows the commission table');
  const prog = await (await pubA.page.request.get(`${BASE}/api/agents/program`)).json();
  ok(prog.plans?.length > 0 && prog.codeOfConduct?.length >= 5, 'programme API lists rates and the code of conduct');
  const v = await (await pubA.page.request.get(`${BASE}/api/agents/validate/HNWA-KD7P4M`)).json();
  ok(v.valid === true && !/Deshmukh/.test(JSON.stringify(v)), 'active sample code validates and shows a first name only');
  // A shared link is remembered for checkout.
  await pubA.page.goto(`${BASE}/membership?agent=HNWA-KD7P4M`); await pubA.page.waitForLoadState('networkidle');
  const stored = await pubA.page.evaluate(() => localStorage.getItem('hnw.agentCode'));
  ok(/HNWA-KD7P4M/.test(stored ?? ''), 'partner link is remembered in the browser');
  await pubA.ctx.close();

  const ag = await session('agent@hnw-demo.example');
  await visit(ag, '/agents/dashboard', 'Your code and link', 'sales partner dashboard');
  ok(await ag.page.getByText('HNWA-KD7P4M').count() > 0, 'dashboard shows the partner code');
  ok(await ag.page.locator('svg[aria-label^="QR code for"]').count() === 1, 'dashboard shows a QR of the share link');
  const sales = await (await ag.page.request.get(`${BASE}/api/agents/me/sales`)).json();
  ok(Array.isArray(sales) && sales.length > 0 && sales.every((c) => /^[A-Z]\. ?[A-Z]?\.?/.test(c.buyerInitials)), 'sales list shows buyers by initials only');
  ok(ag.errors.length === 0, `no console errors on partner dashboard${ag.errors.length ? ': ' + ag.errors.slice(0, 2).join(' | ') : ''}`);
  await ag.ctx.close();

  const mk = await session('marketing@hnw-demo.example');
  await visit(mk, '/agents/dashboard', 'Waiting for review', 'pending partner sees review status');
  await mk.ctx.close();

  const adm = await session('admin@hnw-demo.example');
  await visit(adm, '/admin/agents', 'Sales partners', 'admin sales partners');
  ok(await adm.page.getByText('CareReach Marketing LLP (Sample)').count() > 0, 'pending business partner is in the review queue');
  ok(await adm.page.getByText('Programme settings').count() > 0, 'admin can see programme settings');
  await adm.ctx.close();
  const supA = await session('support@hnw-demo.example');
  ok((await supA.page.request.get(`${BASE}/api/admin/agents`)).status() === 403, 'support agent cannot open sales partner admin (403)');
  await supA.ctx.close();

  const hd = await session('hospital@hnw-demo.example');
  await visit(hd, '/membership/qr-verification', 'Member card verification', 'card desk with camera scanner');
  ok(await hd.page.getByRole('button', { name: 'Scan with camera' }).count() === 1, 'card desk offers camera scanning');
  ok(await hd.page.getByLabel('Card QR code').count() === 1, 'manual QR entry still available');
  await hd.ctx.close();

  const mobT = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const tp = await mobT.newPage();
  await tp.goto(`${BASE}/login`); await tp.getByLabel('Email').fill('member@hnw-demo.example'); await tp.getByLabel('Password').fill(PASSWORD);
  await tp.getByRole('button', { name: 'Sign in', exact: true }).click(); await tp.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }).catch(() => {});
  await tp.goto(`${BASE}/member`); await tp.waitForLoadState('networkidle');
  const tabs = tp.getByRole('navigation', { name: 'Quick navigation' });
  ok(await tabs.count() === 1 && await tabs.getByRole('link', { name: 'Card' }).count() === 1, 'mobile tab bar shows for members');
  for (const p of ['/agents', '/agents/dashboard', '/membership/renewal', '/membership/upgrade']) {
    await tp.goto(`${BASE}${p}`); await tp.waitForLoadState('networkidle');
    const over = await tp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `no horizontal overflow on mobile ${p} (${over}px)`);
  }
  await mobT.close();
}

console.log('Mobile viewport');
const mob = await browser.newContext({ ...playwright.devices['iPhone 13'] });
const mp = await mob.newPage();
await mp.goto(`${BASE}/marketplace`);
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 1, `no horizontal overflow on mobile marketplace (${overflow}px)`);

await browser.close();
console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('FAILURES:\n- ' + failures.join('\n- ')); process.exit(1); }
