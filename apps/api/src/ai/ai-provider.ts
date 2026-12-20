import Anthropic from '@anthropic-ai/sdk';
import type { AiMode } from '@hnw/validation';

export interface AiTurn { role: 'user' | 'assistant'; content: string }
export interface AiReply { text: string; provider: string; model: string | null; refused: boolean }

const SYSTEM_BASE = `You are the HNW member assistant, used in India. Keep answers short (under 180 words), warm and plain.
Rules you always follow:
- You give general information and help people find the right HNW service. You never diagnose a condition, name what someone "has", recommend a medicine or dose, or interpret a test result beyond what the lab marked.
- If anything sounds urgent, say to call 112 (or 108 for an ambulance) first.
- For money topics you explain concepts only. You never tell someone to buy, sell or invest in a specific product, never promise returns, and say that loans, insurance and investments come only from licensed partners.
- Never ask for full Aadhaar, card numbers, passwords or OTPs.
- If you are unsure, say so and suggest a doctor (teleconsultation or OPD) or a registered adviser.`;
const MODE_HINT: Record<AiMode, string> = {
  GENERAL: 'The member may ask about any HNW service: membership, OPD, teleconsultation, labs, pharmacy, HNWmart, rewards or wellness.',
  HEALTH: 'This conversation is about health and wellbeing. Be extra careful to give general information only.',
  FINANCE: 'This conversation is financial education: budgeting, saving, how loans, EMIs, insurance and mutual funds work, and how to compare products.',
};

/**
 * The language-model adapter. With AI_PROVIDER=claude and an Anthropic credential it calls the Claude API;
 * otherwise a deterministic sandbox answers from a small library of HNW help texts. The safety checks and
 * output guard in AiService run the same way for both.
 */
export interface AiProvider { readonly name: string; reply(mode: AiMode, history: AiTurn[], message: string, context?: string): Promise<AiReply> }

export class ClaudeProvider implements AiProvider {
  readonly name = 'claude';
  private readonly client = new Anthropic();
  private readonly model = process.env.AI_MODEL || 'claude-opus-5-5';

  async reply(mode: AiMode, history: AiTurn[], message: string, context?: string): Promise<AiReply> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...history.map((t) => ({ role: t.role, content: t.content })),
      { role: 'user', content: context ? `${message}\n\n<member_context>\n${context}\n</member_context>` : message },
    ];
    const res = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 2000,
      system: [{ type: 'text', text: SYSTEM_BASE, cache_control: { type: 'ephemeral' } }, { type: 'text', text: MODE_HINT[mode] }],
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages,
    });
    if (res.stop_reason === 'refusal') return { text: 'I can’t help with that here. For health questions please speak to a doctor; in an emergency call 112.', provider: this.name, model: res.model, refused: true };
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
    return { text, provider: this.name, model: res.model, refused: false };
  }
}

const SANDBOX_ANSWERS: Array<[RegExp, string]> = [
  [/\b(opd|appointment|book (a )?doctor|hospital)\b/, 'You can book a free or paid OPD visit under Hospitals → Find a hospital. Pick a hospital and doctor, choose a slot and show the QR code at the reception. Your membership card lists how many free OPD visits you have left.'],
  [/\b(tele|online doctor|video|call a doctor)\b/, 'Open Telemedicine to see doctors who are online now. Join the queue for an audio, video or chat consultation. The doctor can share notes and, where appropriate, an e-prescription.'],
  [/\b(lab|test|blood test|report|scan|mri|ct)\b/, 'Book tests under Diagnostics. Some tests can be collected at home. Reports appear in your Medical vault, where you can share them with a doctor for a limited time.'],
  [/\b(medicine|pharmacy|prescription)\b/, 'Order medicines under Pharmacy. Prescription medicines need a valid prescription from an HNW doctor or one you upload; a licensed pharmacist checks it before dispatch.'],
  [/\b(card|membership|plan|renew|upgrade)\b/, 'Your digital card is under Membership. Benefits depend on your plan and city and are shown only where a partner agreement is active.'],
  [/\b(budget|save|saving|emi|loan|interest)\b/, 'A simple start: list your monthly income and fixed costs, set aside an emergency fund of 3–6 months of expenses, and compare loans by their total cost (interest plus fees), not just the EMI. The Calculators page can help.'],
  [/\b(insurance|policy|claim|premium)\b/, 'Health insurance pays hospital bills up to the sum insured, subject to the policy terms (waiting periods, exclusions, room-rent limits). Always read the policy wording; HNW shows plans only from licensed insurers.'],
  [/\b(mutual fund|sip|stock|invest)\b/, 'Investments can go up or down. A SIP invests a fixed amount regularly. Diversify, match the investment to your time horizon, and check the fund’s documents. HNW does not give personal investment advice; a SEBI-registered adviser can.'],
  [/\b(sleep|stress|exercise|diet|walk|weight)\b/, 'Small steady habits help most: 7–8 hours of sleep, about 150 minutes of moderate activity a week, plenty of vegetables and water. The Wellness section can build a plan with you.'],
  [/\b(reward|cashback|refer)\b/, 'Rewards come from campaigns with clear terms and a budget. A reward is held until the refund window ends, then you can withdraw it to your bank.'],
];

export class SandboxProvider implements AiProvider {
  readonly name = 'sandbox';
  async reply(mode: AiMode, _history: AiTurn[], message: string, context?: string): Promise<AiReply> {
    const t = message.toLowerCase();
    const hit = SANDBOX_ANSWERS.find(([re]) => re.test(t));
    const base = hit?.[1] ?? (mode === 'FINANCE'
      ? 'I can explain budgeting, saving, loans, EMIs, insurance and how investments work. What would you like to understand?'
      : 'I can help you find HNW services—doctors, labs, medicines, wellness and money basics. Could you tell me a little more about what you need?');
    const text = context ? `${base}\n\nFrom your HNW account: ${context}` : base;
    return { text: `${text}\n\n(Test mode: answers come from a fixed help library, not a live AI model.)`, provider: this.name, model: null, refused: false };
  }
}

export function makeAiProvider(): AiProvider {
  const wantClaude = process.env.AI_PROVIDER === 'claude';
  const hasCredential = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);
  return wantClaude && hasCredential ? new ClaudeProvider() : new SandboxProvider();
}
