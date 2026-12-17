/**
 * Sample doctor-ordered tests (Modules 07/17). Idempotent: keyed by fixed HNW-TO-9xxxxx codes.
 * Fictional sample data only.
 */
import type { PrismaClient } from '@prisma/client';
import { decryptJson, encryptJson } from '../src/common/crypto';

const DAY = 86_400_000;

export async function seedPractice(prisma: PrismaClient) {
  const consults = await prisma.teleConsult.findMany({ where: { code: { in: ['HNW-TC-900001', 'HNW-TC-900002'] }, status: 'COMPLETED' }, include: { provider: true } });
  const orders = [
    { code: 'HNW-TO-900001', consult: 'HNW-TC-900001', items: [{ name: 'HbA1c', category: 'PATHOLOGY', modality: null }, { name: 'Lipid profile', category: 'PATHOLOGY', modality: null }], clinicalReason: 'Follow-up of raised fasting sugar', instructions: 'Fast for 10 hours before the lipid profile', urgency: 'ROUTINE', imaging: false },
    { code: 'HNW-TO-900002', consult: 'HNW-TC-900002', items: [{ name: 'X-ray chest PA view', category: 'IMAGING', modality: 'XRAY' }], clinicalReason: 'Cough for three weeks with low-grade fever', instructions: '', urgency: 'SOON', imaging: true },
  ];
  let created = 0;
  for (const o of orders) {
    const c = consults.find((x) => x.code === o.consult);
    if (!c || (await prisma.testOrder.findUnique({ where: { code: o.code } }))) continue;
    const patient = decryptJson<{ patientName: string }>(c.patientCipher).patientName;
    const issuedAt = c.endedAt ?? new Date(Date.now() - 2 * DAY);
    await prisma.testOrder.create({
      data: {
        code: o.code, userId: c.userId, professionalId: c.provider.professionalId, orgId: c.orgId, teleConsultId: c.id,
        cipher: encryptJson({ patientName: patient, items: o.items, clinicalReason: o.clinicalReason, instructions: o.instructions || undefined }),
        itemCount: o.items.length, imaging: o.imaging, urgency: o.urgency, issuedAt, validUntil: new Date(Date.now() + 25 * DAY), isDemo: true,
      },
    });
    created++;
  }
  return { testOrders: created };
}
