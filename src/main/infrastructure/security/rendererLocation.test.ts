import {describe,expect,it} from 'vitest';
import {developmentRendererUrl} from './rendererLocation';
describe('lokalny interfejs produkcyjny',()=>{
  it('ignoruje adres internetowy odziedziczony ze środowiska w paczce',()=>{
    expect(developmentRendererUrl(true,'https://example.invalid')).toBeNull();
  });
  it('ignoruje adres serwera developerskiego w paczce',()=>{
    expect(developmentRendererUrl(true,'http://localhost:5173')).toBeNull();
  });
  it('zachowuje normalny tryb developerski',()=>{
    expect(developmentRendererUrl(false,'http://localhost:5173')).toBe('http://localhost:5173');
    expect(developmentRendererUrl(false)).toBeNull();
  });
});
