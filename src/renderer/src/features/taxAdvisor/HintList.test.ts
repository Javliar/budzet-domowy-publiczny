import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HintList } from './AdvisorSummary';

describe('lista podpowiedzi', () => {
  it('pokazuje legendę i każdą podpowiedź z jej rodzajem', () => {
    const h = renderToStaticMarkup(createElement(HintList, { hints: [{ id: 'a', kind: 'WARN', text: 'Uwaga demo' }, { id: 'b', kind: 'SAVING', text: 'Oszczędność demo' }, { id: 'c', kind: 'INFO', text: 'Info demo' }] }));
    for (const kind of ['WARN', 'SAVING', 'INFO']) expect(h).toContain(`data-hint="${kind}"`);
    expect(h).toContain('oszczędność');
    expect(h).toContain('Uwaga demo');
  });
});
