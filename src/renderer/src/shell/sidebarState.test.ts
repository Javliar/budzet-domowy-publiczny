import { describe, expect, it } from 'vitest';
import { initialSidebarCollapsed } from './sidebarState';

describe('zwijany pasek boczny', () => {
  it('zwinięty tylko po zapamiętanym wyborze użytkownika', () => {
    expect(initialSidebarCollapsed('1')).toBe(true);
    expect(initialSidebarCollapsed('0')).toBe(false);
    expect(initialSidebarCollapsed(null)).toBe(false);
    expect(initialSidebarCollapsed('coś')).toBe(false);
  });
});
