import { describe, expect, it } from 'vitest';
import { TAB } from '../../navigation';
import { NAV_ITEMS, SETTINGS_SECTIONS } from '../navConfig';
import { firstStepOf, TOUR_CHAPTERS, TOUR_STEPS } from './tourSteps';

describe('kroki samouczka', () => {
  it('pokazuje każdą zakładkę z menu, w tej samej kolejności', () => {
    const tabs = TOUR_STEPS.filter((step) => step.chapter === 'TABS');
    expect(tabs.map((step) => step.place?.tab)).toEqual(NAV_ITEMS.map((item) => item.index));
    expect(tabs.map((step) => step.title)).toEqual(NAV_ITEMS.map((item) => item.label));
  });

  it('prowadzi przez działy Ustawień, w których coś się ustawia', () => {
    const shown = new Set(TOUR_STEPS.map((step) => step.place?.settingsSection).filter(Boolean));
    // Jakość danych, Reset i O programie nie służą do ustawiania programu pod siebie.
    const expected = SETTINGS_SECTIONS.map((section) => section.value).filter((value) => !['QUALITY', 'RESET', 'ABOUT'].includes(value));
    expect([...shown].sort()).toEqual([...expected].sort());
    for (const step of TOUR_STEPS) if (step.place?.settingsSection) expect(step.place.tab).toBe(TAB.SETTINGS);
  });

  it('ma unikalne identyfikatory, treść i co najmniej jeden cel w każdym kroku', () => {
    expect(new Set(TOUR_STEPS.map((step) => step.id)).size).toBe(TOUR_STEPS.length);
    for (const step of TOUR_STEPS) {
      expect(step.title.trim()).not.toBe('');
      expect(step.text.trim()).not.toBe('');
      expect(step.targets.length).toBeGreaterThan(0);
    }
  });

  it('trzyma rozdziały razem i w kolejności spisu treści', () => {
    const order = TOUR_STEPS.map((step) => step.chapter).filter((chapter, index, all) => chapter !== all[index - 1]);
    expect(order).toEqual(TOUR_CHAPTERS.map((chapter) => chapter.id));
    expect(firstStepOf('WINDOW')).toBe(0);
  });
});
