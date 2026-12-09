import type { MembershipOrder } from '@/lib/membership';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';

/** Payment breakdown for a membership order. */
export function Receipt({ o }: { o: MembershipOrder }) {
  return (
    <dl className="divide-y divide-navy-50 text-sm">
      {[
        ['Order', o.code],
        ['Plan', `${o.plan.name} (${humanize(o.kind).toLowerCase()})`],
        ['Card', `•••• ${o.membership.cardNumber.slice(-4)}`],
        ['Membership fee', formatINR(o.basePaise)],
        ...(o.creditPaise ? [['Credit for unused term', `− ${formatINR(o.creditPaise)}`]] : []),
        [`GST (${o.gstRateBps / 100}%)`, formatINR(o.gstPaise)],
        ['Total', formatINR(o.totalPaise)],
        ['Paid', o.paidAt ? fmtDateTime(o.paidAt) : '—'],
        ['Payment reference', o.gatewayRef ?? '—'],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-slate-600">{k}</dt><dd className={k === 'Total' ? 'font-bold text-navy' : 'text-right font-medium'}>{v}</dd></div>
      ))}
    </dl>
  );
}
