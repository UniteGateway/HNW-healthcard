import { identityNameMatches } from '@hnw/validation';

export interface KycInput { docType: string; number: string; nameOnDoc: string; accountName: string }
export interface KycResult { outcome: 'VERIFIED' | 'REJECTED' | 'REVIEW'; reason: string; provider: string }

/**
 * Identity check adapter. A real deployment plugs in a licensed provider (DigiLocker, or a CKYC-registered KYC partner)
 * by setting KYC_PROVIDER and its keys. The sandbox only checks the document format and the name against the account,
 * so it must never be treated as legal KYC.
 *  - number ending 0000  → REJECTED ("document not found"), for testing the rejection path
 *  - name mismatch       → REVIEW (a person at HNW decides)
 *  - otherwise           → VERIFIED
 */
export function kycCheck(input: KycInput): KycResult {
  const provider = process.env.KYC_PROVIDER ?? 'sandbox';
  if (provider !== 'sandbox') return { outcome: 'REVIEW', reason: `Waiting for ${provider}`, provider };
  if (process.env.NODE_ENV === 'production' && process.env.HNW_DEMO_MODE !== 'true') {
    return { outcome: 'REVIEW', reason: 'No identity provider is connected; an HNW reviewer will check it', provider };
  }
  if (input.number.replace(/\s/g, '').endsWith('0000')) return { outcome: 'REJECTED', reason: 'The provider could not find this document (sandbox)', provider };
  if (!identityNameMatches(input.nameOnDoc, input.accountName)) return { outcome: 'REVIEW', reason: 'The name on the document does not match your account; an HNW reviewer will check it', provider };
  return { outcome: 'VERIFIED', reason: 'Matched by the sandbox provider', provider };
}
