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
    await page.goto(`${BASE}/login`);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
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
ok(adm.errors.length === 0, `no console errors (admin): ${adm.errors.slice(0, 2).join(' | ')}`);

console.log('Mobile viewport');
const mob = await browser.newContext({ ...playwright.devices['iPhone 13'] });
const mp = await mob.newPage();
await mp.goto(`${BASE}/marketplace`);
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 1, `no horizontal overflow on mobile marketplace (${overflow}px)`);

await browser.close();
console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('FAILURES:\n- ' + failures.join('\n- ')); process.exit(1); }
