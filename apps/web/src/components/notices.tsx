import { Notice } from '@hnw/ui';
import { EMERGENCY_NOTICE } from '@hnw/validation';
import { Siren } from 'lucide-react';

export function EmergencyNotice({ compact }: { compact?: boolean }) {
  return (
    <Notice tone="danger" title={compact ? undefined : 'Not an emergency service'}>
      <span className="inline-flex items-start gap-2">
        <Siren className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{EMERGENCY_NOTICE}</span>
      </span>
    </Notice>
  );
}

export function DemoNotice() {
  return (
    <Notice tone="warning" className="text-xs">
      Sample data — every provider, professional, credential, price and review on this demo is fictional.
    </Notice>
  );
}
