import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FxStatusDto } from '@shared/types/dto';
import { FxNotice } from './FxNotice';

const status:FxStatusDto={complete:true,source:'NBP',missingCurrencies:[],warnings:[],rates:[
  {currency:'USD',rate:4,date:'2026-10-12',mode:'CURRENT'},
  {currency:'USD',rate:4.1,date:'2025-11-20',mode:'HISTORICAL'}
]};
describe('komunikaty kursów na wszystkich ekranach',()=>{
  it('nie pokazuje stałych opisów poprawnych przeliczeń',()=>{
    expect(renderToStaticMarkup(createElement(FxNotice,{statuses:[status,undefined]}))).toBe('');
  });
  it('zachowuje ostrzeżenie o niepełnej sumie',()=>{
    const html=renderToStaticMarkup(createElement(FxNotice,{statuses:[{...status,complete:false,missingCurrencies:['USD'],warnings:['Brak kursu USD.']}]}));
    expect(html).toContain('Podsumowanie niepełne');
    expect(html).toContain('Brak kursu USD.');
    expect(html).not.toContain('Historia w PLN:');
  });
  it('zachowuje ostrzeżenie o nieudanym odświeżeniu',()=>{
    expect(renderToStaticMarkup(createElement(FxNotice,{statuses:[{...status,warnings:['Nie udało się odświeżyć kursów.']}]}))).toContain('Nie udało się odświeżyć kursów.');
  });
});
