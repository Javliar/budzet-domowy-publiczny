import type { CategorizationRuleDto, CategoryDto } from '@shared/types/dto';

/**
 * Startowy słownik kategorii: ogólnopolskie sieci, znane usługi i zwykłe słowa z tytułów przelewów.
 * Dopasowanie pomija wielkość liter i polskie znaki, więc wystarczy jedna forma słowa. Krótkie słowa zawarte w innych
 * (np. „pit” w „kapitał”, „kurs” w „kurs waluty”) są pominięte, bo błędna kategoria szkodzi bardziej niż jej brak.
 */
export type DefaultCategory = {
  name: string;
  kind: CategoryDto['kind'];
  color: string;
  icon: string;
  counterparty?: readonly string[];
  description?: readonly string[];
  operationType?: readonly string[];
};

export type DefaultCategorizationRule = {
  categoryName: string;
  categoryKind: CategoryDto['kind'];
  field: CategorizationRuleDto['field'];
  matchType: CategorizationRuleDto['matchType'];
  pattern: string;
  priority: number;
};

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  { name: 'Wynagrodzenie', kind: 'INCOME', color: '#2e7d32', icon: 'payments', description: ['wynagrodzenie', 'pensja', 'umowa o pracę', 'umowa zlecenie', 'umowa o dzieło'] },
  { name: 'Zwroty i inne wpływy', kind: 'INCOME', color: '#00897b', icon: 'undo', description: ['zwrot podatku', 'zwrot nadpłaty', 'zwrot za zakupy', 'cashback', 'refund'] },
  { name: 'Zakupy spożywcze', kind: 'EXPENSE', color: '#ef6c00', icon: 'shopping_cart', counterparty: ['Biedronka', 'Lidl', 'Żabka', 'Auchan', 'Carrefour', 'Kaufland', 'Dino Polska', 'Netto', 'Aldi', 'Stokrotka', 'Lewiatan', 'E.Leclerc', 'Intermarche', 'Polomarket', 'Delikatesy Centrum'], description: ['biedronka', 'lidl', 'żabka', 'auchan', 'carrefour', 'kaufland', 'stokrotka', 'lewiatan', 'delikatesy'] },
  { name: 'Transport i paliwo', kind: 'EXPENSE', color: '#1565c0', icon: 'local_gas_station', counterparty: ['Orlen', 'Circle K', 'Shell', 'Moya', 'Uber *Trip', 'Uber Trip', 'Bolt.eu', 'FreeNow', 'PKP Intercity', 'Koleo', 'SkyCash', 'moBILET', 'Jakdojade'], description: ['stacja paliw', 'parking', 'jakdojade', 'koleo', 'bilet miesięczny', 'bilet jednorazowy', 'autostrada'] },
  { name: 'Mieszkanie i rachunki', kind: 'EXPENSE', color: '#6d4c41', icon: 'home', counterparty: ['Tauron', 'PGE Obrót', 'Enea', 'Energa', 'E.ON Polska', 'PGNiG', 'Orange Polska', 'T-Mobile', 'Polkomtel', 'P4 Sp', 'Netia', 'Vectra', 'UPC Polska'], description: ['czynsz', 'energia elektryczna', 'opłata za gaz', 'opłata za wodę', 'internet domowy', 'wspólnota mieszkaniowa', 'spółdzielnia mieszkaniowa'] },
  { name: 'Subskrypcje', kind: 'EXPENSE', color: '#7b1fa2', icon: 'subscriptions', counterparty: ['Netflix', 'Spotify', 'Disney Plus', 'HBO Max', 'Prime Video', 'Apple.com/bill', 'Google One', 'YouTube Premium'], description: ['netflix', 'spotify', 'disney plus', 'hbo max', 'prime video', 'apple.com/bill', 'youtube premium', 'subskrypcja'] },
  { name: 'Zdrowie', kind: 'EXPENSE', color: '#c62828', icon: 'medical_services', counterparty: ['Apteka', 'Lux Med', 'Medicover', 'Enel-Med', 'Super-Pharm', 'Dr.Max', 'ZnanyLekarz'], description: ['apteka', 'lekarz', 'dentysta', 'stomatolog', 'przychodnia', 'badania laboratoryjne'] },
  { name: 'Restauracje i jedzenie poza domem', kind: 'EXPENSE', color: '#ad1457', icon: 'restaurant', counterparty: ['McDonald', 'KFC', 'Burger King', 'Pizza Hut', 'Starbucks', 'Costa Coffee', 'Pyszne.pl', 'Glovo', 'Wolt', 'Uber *Eats', 'Uber Eats', 'Restauracja', 'Pizzeria'], description: ['mcdonald', 'burger king', 'pizza hut', 'starbucks', 'pyszne.pl', 'glovo', 'uber eats', 'restauracja', 'pizzeria', 'kawiarnia', 'bar mleczny'] },
  { name: 'Pozostałe zakupy', kind: 'EXPENSE', color: '#5e35b1', icon: 'shopping_bag', counterparty: ['Allegro', 'Amazon', 'AliExpress', 'OLX', 'Temu', 'x-kom', 'Morele', 'Poczta Polska', 'InPost'], description: ['allegro', 'amazon', 'aliexpress', 'x-kom', 'morele.net'] },
  { name: 'Podatki i opłaty', kind: 'EXPENSE', color: '#455a64', icon: 'account_balance', counterparty: ['Urząd Skarbowy', 'Urząd Miasta', 'Urząd Gminy', 'Zakład Ubezpieczeń Społecznych', 'Ministerstwo Finansów'], description: ['urząd skarbowy', 'podatek dochodowy', 'podatek od nieruchomości', 'składka zus', 'opłata skarbowa', 'prowizja za', 'opłata za prowadzenie'] },
  { name: 'Darowizny', kind: 'EXPENSE', color: '#00838f', icon: 'volunteer_activism', counterparty: ['Fundacja', 'Caritas', 'Polski Czerwony Krzyż', 'UNICEF', 'WOŚP'], description: ['darowizna', 'zbiórka charytatywna'] },
  { name: 'Rozrywka i kultura', kind: 'EXPENSE', color: '#3949ab', icon: 'theaters', counterparty: ['Cinema City', 'Multikino', 'Helios', 'Empik', 'eBilet', 'Ticketmaster', 'Steam'], description: ['bilet do kina', 'cinema city', 'multikino', 'teatr', 'koncert', 'muzeum'] },
  { name: 'Edukacja i kursy', kind: 'EXPENSE', color: '#0277bd', icon: 'school', counterparty: ['Udemy', 'Coursera'], description: ['szkolenie', 'czesne', 'kurs językowy', 'korepetycje', 'podręcznik'] },
  { name: 'Sport i rekreacja', kind: 'EXPENSE', color: '#2e7d32', icon: 'fitness_center', counterparty: ['Decathlon', 'Benefit Systems'], description: ['siłownia', 'karnet sportowy', 'basen', 'decathlon'] },
  { name: 'Ubrania', kind: 'EXPENSE', color: '#6f5b95', icon: 'checkroom', counterparty: ['Reserved', 'H&M', 'Zara Polska', 'CCC', 'eobuwie', 'Modivo', 'Zalando', 'Sinsay', 'Vinted'], description: ['reserved', 'zalando', 'eobuwie', 'modivo', 'sinsay', 'odzież', 'obuwie'] },
  { name: 'Dom i wyposażenie', kind: 'EXPENSE', color: '#4f7c70', icon: 'home', counterparty: ['IKEA', 'Castorama', 'Leroy Merlin', 'Market OBI', 'OBI Centrala', 'JYSK', 'Pepco', 'Media Expert', 'RTV Euro AGD', 'Action Polska'], description: ['ikea', 'castorama', 'leroy merlin', 'jysk', 'pepco', 'media expert', 'meble'] },
  { name: 'Uroda i pielęgnacja', kind: 'EXPENSE', color: '#b56f8c', icon: 'spa', counterparty: ['Rossmann', 'Hebe', 'Sephora', 'Douglas', 'Booksy'], description: ['rossmann', 'sephora', 'fryzjer', 'kosmetyczka', 'kosmetyki'] },
  { name: 'Podróże i noclegi', kind: 'EXPENSE', color: '#4c78a8', icon: 'flight', counterparty: ['Booking.com', 'Airbnb', 'Ryanair', 'Wizz Air', 'PLL LOT', 'Itaka', 'Rainbow Tours', 'TUI Poland'], description: ['booking.com', 'airbnb', 'ryanair', 'wizz air', 'hotel', 'nocleg', 'biuro podróży'] },
  { name: 'Prezenty i uroczystości', kind: 'EXPENSE', color: '#b07d35', icon: 'redeem', counterparty: ['Kwiaciarnia'], description: ['prezent dla', 'na prezent', 'kwiaciarnia', 'wesele', 'urodziny'] },
  { name: 'Transfer wewnętrzny', kind: 'TRANSFER', color: '#607d8b', icon: 'swap_horiz', description: ['przelew własny', 'przelew między własnymi rachunkami', 'wypłata gotówki', 'wpłata gotówki', 'założenie lokaty', 'likwidacja lokaty', 'spłata karty kredytowej'], operationType: ['wypłata z bankomatu', 'wpłata we wpłatomacie', 'przelew własny'] }
];

const FIELDS = [['counterparty', 'COUNTERPARTY', 20], ['operationType', 'OPERATION_TYPE', 5], ['description', 'DESCRIPTION', 50]] as const;

/** Transfery sprawdzamy przed wydatkami: wypłata z bankomatu przy sklepie nie jest zakupem w tym sklepie. */
const TRANSFER_PRIORITY = 5;

export const DEFAULT_CATEGORIZATION_RULES: readonly DefaultCategorizationRule[] = DEFAULT_CATEGORIES.flatMap((category) =>
  FIELDS.flatMap(([key, field, priority]) => (category[key] ?? []).map((pattern) => ({
    categoryName: category.name,
    categoryKind: category.kind,
    field,
    matchType: 'CONTAINS' as const,
    pattern,
    priority: category.kind === 'TRANSFER' ? TRANSFER_PRIORITY : priority
  }))));
