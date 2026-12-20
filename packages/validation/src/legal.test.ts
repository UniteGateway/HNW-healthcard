import { describe, expect, it } from 'vitest';
import { parseLegalBody, pendingAcceptances } from './legal';

describe('legal documents', () => {
  it('parses paragraphs, bullets and headings', () => {
    expect(parseLegalBody('## What we collect\n\nFirst line\nsame paragraph\n\n- one\n- two')).toEqual([
      { type: 'h', text: 'What we collect' },
      { type: 'p', text: 'First line same paragraph' },
      { type: 'ul', items: ['one', 'two'] },
    ]);
  });
  it('asks for acceptance of new versions of required documents only', () => {
    const current = [{ slug: 'terms', version: 2 }, { slug: 'privacy', version: 1 }, { slug: 'refunds', version: 3 }];
    expect(pendingAcceptances(current, [{ slug: 'terms', version: 1 }, { slug: 'privacy', version: 1 }])).toEqual([{ slug: 'terms', version: 2, previouslyAccepted: 1 }]);
    expect(pendingAcceptances(current, [])).toHaveLength(2);
  });
});
