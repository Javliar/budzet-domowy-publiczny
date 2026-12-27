import { TAB, type SettingsRouteSection, type TabId, type WealthSectionId } from '../../navigation';
import { NAV_ITEMS } from '../navConfig';

export type TourPlace = { tab: TabId; wealthSection?: WealthSectionId; settingsSection?: SettingsRouteSection };

export type TourChapterId = 'WINDOW' | 'TABS' | 'TASKS' | 'SETUP';

export type TourStep = {
  id: string;
  chapter: TourChapterId;
  title: string;
  text: string;
  bullets?: readonly string[];
  /** Wartości atrybutu data-tour elementów podświetlanych jednocześnie. */
  targets: readonly string[];
  /** Podświetlane, gdy żadnego z `targets` nie ma na ekranie (np. przycisk pojawia się dopiero po pierwszej operacji). */
  fallback?: string;
  /** Ekran, na który przechodzi samouczek. Bez niego zostaje tam, gdzie był. */
  place?: TourPlace;
  /** Dopisek pokazywany tylko w wąskim oknie, w którym menu jest schowane pod przyciskiem ☰. */
  narrowHint?: string;
};

export const TOUR_CHAPTERS: readonly { id: TourChapterId; title: string; description: string }[] = [
  { id: 'WINDOW', title: 'Okno programu', description: 'Menu, wyszukiwarka, cofanie, odświeżanie i ustawienia.' },
  { id: 'TABS', title: 'Co jest w której zakładce', description: 'Krótki spacer po wszystkich ekranach z menu.' },
  { id: 'TASKS', title: 'Najważniejsze czynności', description: 'Skąd wziąć dane i gdzie kliknąć, żeby coś dodać.' },
  { id: 'SETUP', title: 'Ustaw program pod siebie', description: 'Wygląd, kafle, konta, domownicy, kategorie i kopie.' }
];

const IN_MENU = 'W wąskim oknie ta zakładka jest w menu pod przyciskiem ☰ w lewym górnym rogu.';

type TabGuide = Pick<TourStep, 'text' | 'bullets'> & { extraTargets?: readonly string[] };

/** Opis każdej zakładki z menu. Typ wymusza wpis dla nowej zakładki, a test pilnuje zgodności z menu. */
const TAB_GUIDES: Record<Exclude<TabId, typeof TAB.SETTINGS>, TabGuide> = {
  [TAB.DASHBOARD]: {
    text: 'Ekran startowy. Pokazuje, ile masz, ile wydajesz i co wymaga uwagi.',
    bullets: ['„Dostosuj” włącza i wyłącza kafle.', '„Pełny raport” prowadzi do szczegółowych wykresów.']
  },
  [TAB.ACCOUNTS]: {
    text: 'Konta bankowe, karty i gotówka oraz lista wszystkich transakcji.',
    bullets: ['Kliknij kafel konta, żeby zobaczyć tylko jego transakcje.', 'Filtry są w nagłówkach tabeli, a „Kolumny” wybiera, co ma być widać.']
  },
  [TAB.PLANNER]: {
    text: 'Opłaty, które wracają co miesiąc albo co rok, terminy podatkowe oraz notatki.',
    bullets: ['To plan i przypomnienia. Wpisy z Planera nie zmieniają sald kont.'],
    extraTargets: ['section-RECURRING', 'section-NOTES']
  },
  [TAB.PORTFOLIO]: {
    text: 'Akcje, ETF-y i gotówka na rachunkach maklerskich: pozycje, ich wartość i wynik.',
    bullets: ['Tu wczytasz raport od brokera albo dopiszesz transakcję ręcznie.', 'Ceny pobierają się z internetu i mogą być opóźnione.']
  },
  [TAB.SAVINGS]: {
    text: 'Lokaty bankowe, obligacje skarbowe i inne oszczędności, z naliczonymi odsetkami i datą końca.',
    bullets: ['Każdy rodzaj oszczędności dodajesz osobnym przyciskiem u góry.']
  },
  [TAB.WEALTH]: {
    text: 'Dwie części: budżety i cele oraz majątek, czyli wszystko, co masz, minus to, co jest do spłaty.',
    bullets: ['„Budżety i cele”: miesięczne limity na kategorie i odkładanie na konkretny cel.', '„Majątek”: mieszkanie, samochód, pożyczki i inne rzeczy spoza kont.'],
    extraTargets: ['section-BUDGETS', 'section-WEALTH']
  },
  [TAB.REPORTS]: {
    text: 'Wykresy i zestawienia za wybrany miesiąc, rok albo własny zakres dat.',
    bullets: ['„Konta i transakcje” pokazuje wpływy, wydatki i kategorie.', '„Oszczędzanie i portfel” pokazuje inwestycje, wpłaty i dywidendy.']
  },
  [TAB.TAX]: {
    text: 'Pomoc w rocznym PIT: co już wiadomo, czego brakuje i ile może wyjść podatku.',
    bullets: ['„Przegląd roku” to skrót, a „Rozliczenie PIT” prowadzi krok po kroku.', 'To pomocnicze wyliczenie. Program nie wysyła zeznania do urzędu.']
  },
  [TAB.LOANS]: {
    text: 'Harmonogram kredytu, nadpłaty i symulator, który liczy, ile odsetek oszczędzi nadpłata.',
    bullets: ['Zacznij od „Dodaj kredyt” i danych z umowy.']
  },
  [TAB.HELP]: {
    text: 'Instrukcje do każdej części programu, z wyszukiwarką. Działają bez internetu.',
    bullets: ['Przyciskiem „Uruchom samouczek” wrócisz tu do tego oprowadzania.'],
    extraTargets: ['start-tour']
  }
};

const tabSteps: TourStep[] = NAV_ITEMS.map((item) => {
  const { extraTargets = [], ...guide } = TAB_GUIDES[item.index as keyof typeof TAB_GUIDES];
  return { id: `tab-${item.index}`, chapter: 'TABS', title: item.label, ...guide, targets: [`nav-${item.index}`, ...extraTargets], place: { tab: item.index }, narrowHint: IN_MENU };
});

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'window-menu', chapter: 'WINDOW', title: 'Menu z zakładkami',
    text: 'Stąd otwierasz każdy ekran programu. Zakładki są w grupach: Codziennie, Inwestycje, Planowanie i Wsparcie.',
    bullets: ['Klawisze Alt+1 do Alt+9 otwierają dziewięć pierwszych zakładek z listy.', 'Podwójna strzałka na dole zwija menu do samych ikon.'],
    targets: ['nav'], fallback: 'menu', narrowHint: 'W wąskim oknie menu otwiera przycisk ☰ w lewym górnym rogu.'
  },
  {
    id: 'window-search', chapter: 'WINDOW', title: 'Szybkie przejście',
    text: 'Wpisz nazwę ekranu albo działu ustawień, na przykład „kopia” lub „raporty”, i przejdź tam od razu. Skrót: Ctrl+K.',
    bullets: ['Transakcji szukasz w zakładce „Konta i transakcje”, filtrami w tabeli.'],
    targets: ['search']
  },
  {
    id: 'window-undo', chapter: 'WINDOW', title: 'Cofanie pomyłek',
    text: 'Po imporcie, usunięciu albo zmianie wielu pozycji pojawia się tu przycisk ze strzałką w tył. Przywraca dane sprzed tej operacji.',
    bullets: ['Cofa też wszystko, co zrobiono później. Program pokaże to przed zatwierdzeniem.'],
    targets: ['undo'], fallback: 'topbar', narrowHint: 'W wąskim oknie tego przycisku nie ma. Poszerz okno, żeby go zobaczyć.'
  },
  {
    id: 'window-refresh', chapter: 'WINDOW', title: 'Świeże ceny i kursy',
    text: 'Ten przycisk pobiera aktualne ceny, kursy walut i oprocentowanie obligacji. Obok widać, czy dane są aktualne.',
    bullets: ['Transakcje z banku wczytujesz z pliku. Program nie loguje się do banku.'],
    targets: ['refresh'], fallback: 'menu', narrowHint: 'W wąskim oknie znajdziesz go na dole menu ☰.'
  },
  {
    id: 'window-settings', chapter: 'WINDOW', title: 'Motyw, ustawienia i profil',
    text: 'W prawym górnym rogu przełączasz jasny i ciemny wygląd oraz otwierasz Ustawienia. Na dole menu, przy nazwie profilu, zmienisz profil.',
    targets: ['theme', 'settings', 'profile-menu'], fallback: 'topbar', narrowHint: 'W wąskim oknie Ustawienia i zmiana profilu są na dole menu ☰.'
  },

  ...tabSteps,

  {
    id: 'task-account', chapter: 'TASKS', title: 'Dodaj konto',
    text: 'Od tego zaczynasz. Podaj nazwę, bank i rodzaj konta. Rachunek maklerski dodajesz w tym samym miejscu, jako typ „Inwestycyjne”.',
    targets: ['add-account', 'section-ACCOUNTS'], place: { tab: TAB.SETTINGS, settingsSection: 'ACCOUNTS' }
  },
  {
    id: 'task-import', chapter: 'TASKS', title: 'Wczytaj wyciąg z banku',
    text: 'Pobierz z banku historię jako plik CSV lub XLSX. Potem wybierz konto i kliknij „Importuj wyciąg”.',
    bullets: ['Najpierw zobaczysz podgląd. Zapis następuje dopiero po zatwierdzeniu.', 'Przycisk jest szary, dopóki nie wybierzesz jednego konta.'],
    targets: ['import-statement', 'accounts-card'], place: { tab: TAB.ACCOUNTS }
  },
  {
    id: 'task-manual', chapter: 'TASKS', title: 'Dopisz transakcję ręcznie',
    text: 'Przydaje się przy gotówce. Wybierz konto, kliknij „+ Dodaj transakcję” i wpisz datę, kwotę oraz kategorię.',
    targets: ['add-transaction'], fallback: 'page-toolbar', place: { tab: TAB.ACCOUNTS }
  },
  {
    id: 'task-categorize', chapter: 'TASKS', title: 'Popraw kategorię i zapamiętaj ją',
    text: 'Kategorię wybierasz z listy w kolumnie „Kategoria”. Różdżka obok („Zapisz jako regułę”) sprawi, że podobne transakcje dostaną ją same.',
    bullets: ['„Zaznacz kilka” zmienia wiele transakcji naraz.'],
    targets: ['transactions'], fallback: 'page-toolbar', place: { tab: TAB.ACCOUNTS }
  },
  {
    id: 'task-budget', chapter: 'TASKS', title: 'Ustal budżet albo cel',
    text: 'Budżet to miesięczny limit na kategorię, na przykład na jedzenie. Cel to kwota, którą chcesz odłożyć do wybranego dnia.',
    targets: ['add-budget', 'add-goal'], fallback: 'page-toolbar', place: { tab: TAB.WEALTH, wealthSection: 'BUDGETS' }
  },
  {
    id: 'task-recurring', chapter: 'TASKS', title: 'Zapisz stałą opłatę',
    text: 'Czynsz, prąd albo abonament wpisujesz raz, a program odlicza dni do kolejnej płatności i przypomina przed terminem.',
    targets: ['add-recurring'], fallback: 'section-RECURRING', place: { tab: TAB.PLANNER }
  },
  {
    id: 'task-broker', chapter: 'TASKS', title: 'Wczytaj raport od brokera',
    text: 'Gdy masz rachunek maklerski, wybierz go i kliknij „Importuj z brokera”. Raport XTB zawiera też wpłaty i dywidendy, więc nie musisz ich dopisywać.',
    bullets: ['Nie inwestujesz? Pomiń tę zakładkę, reszta programu działa bez niej.'],
    targets: ['import-broker'], fallback: 'page-toolbar', place: { tab: TAB.PORTFOLIO }
  },
  {
    id: 'task-backup', chapter: 'TASKS', title: 'Zrób kopię danych',
    text: 'Dane są tylko na tym komputerze. „Utwórz kopię lokalną” zapisuje kopię na tym samym dysku, a plik .tbbackup z hasłem możesz przenieść na inny.',
    targets: ['create-backup'], fallback: 'section-BACKUP', place: { tab: TAB.SETTINGS, settingsSection: 'BACKUP' }
  },

  {
    id: 'setup-look', chapter: 'SETUP', title: 'Wygląd okna',
    text: 'Wybierz jasny albo ciemny motyw i zdecyduj, czy menu ma być pełne, czy zwinięte do ikon. Program zapamięta wybór.',
    targets: ['theme', 'sidebar-toggle'], fallback: 'topbar', narrowHint: 'Zwijanie menu do ikon działa tylko w szerokim oknie.'
  },
  {
    id: 'setup-dashboard', chapter: 'SETUP', title: 'Kafle na Dashboardzie',
    text: 'Kliknij „Dostosuj” i zostaw włączone tylko kafle, z których korzystasz. Wyłączenie kafla niczego nie usuwa.',
    targets: ['customize-dashboard'], place: { tab: TAB.DASHBOARD }
  },
  {
    id: 'setup-accounts', chapter: 'SETUP', title: 'Konta',
    text: 'W Ustawieniach, w dziale „Konta”, przy każdym koncie zmienisz nazwę, właściciela i bank, z którego wczytujesz pliki.',
    bullets: ['Karcie kredytowej ustawisz limit, a rachunkowi maklerskiemu rodzaj podatkowy, na przykład IKE.', 'Konto, którego już nie używasz, możesz dezaktywować. Historia zostaje.'],
    targets: ['accounts-table'], place: { tab: TAB.SETTINGS, settingsSection: 'ACCOUNTS' }
  },
  {
    id: 'setup-household', chapter: 'SETUP', title: 'Domownicy',
    text: 'Dodaj osoby z domu i przypisz im konta. W Raportach zobaczysz potem finanse jednej osoby albo wszystkich razem.',
    bullets: ['Te same osoby widać w Podatkach.'],
    targets: ['household', 'section-HOUSEHOLD'], place: { tab: TAB.SETTINGS, settingsSection: 'HOUSEHOLD' }
  },
  {
    id: 'setup-categories', chapter: 'SETUP', title: 'Kategorie i reguły',
    text: 'Dodaj własne kategorie, a zbędne wyłącz. Reguły niżej przypisują kategorię po opisie, odbiorcy albo kwocie.',
    targets: ['categories', 'section-CATEGORIES'], place: { tab: TAB.SETTINGS, settingsSection: 'CATEGORIES' }
  },
  {
    id: 'setup-preferences', chapter: 'SETUP', title: 'Preferencje',
    text: 'Tu wybierasz, czy ceny mają się pobierać przy starcie, z jakiego okresu Dashboard pokazuje dane i o czym ma przypominać Centrum uwagi.',
    bullets: ['„Koncentracja portfela” ustala, od jakiego udziału jednej spółki zobaczysz ostrzeżenie.'],
    targets: ['preferences', 'section-DASHBOARD'], place: { tab: TAB.SETTINGS, settingsSection: 'DASHBOARD' }
  },
  {
    id: 'setup-backup', chapter: 'SETUP', title: 'Automatyczne kopie',
    text: 'Ustaw kopię co tydzień albo co miesiąc i zdecyduj, czy stare kopie mają się usuwać same.',
    targets: ['backup-schedule', 'section-BACKUP'], place: { tab: TAB.SETTINGS, settingsSection: 'BACKUP' }
  },
  {
    id: 'setup-profile', chapter: 'SETUP', title: 'Profil i hasło',
    text: 'Każdy profil ma osobne dane. Kłódka w wierszu profilu ustawia hasło, o które program zapyta przy starcie.',
    bullets: ['Zapisz hasło w bezpiecznym miejscu.', 'Samouczek uruchomisz ponownie w Pomocy albo w Ustawieniach, w dziale „O programie”.'],
    targets: ['profiles', 'section-SYSTEM'], place: { tab: TAB.SETTINGS, settingsSection: 'SYSTEM' }
  }
];

export const firstStepOf = (chapter: TourChapterId): number => TOUR_STEPS.findIndex((step) => step.chapter === chapter);
