import { CHILD_RELIEF_DETAILS } from '@shared/childRelief';
export type HelpArticleSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type HelpArticle = {
  id: string;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  sections: HelpArticleSection[];
};

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'pit38-w-portfelu', category: 'Portfel inwestycyjny', title: 'PIT-38 w portfelu i symulacja sprzedaży',
    summary: 'Sprawdź przychód, koszty i roczny szacunek podatku oraz wpływ hipotetycznej sprzedaży.',
    keywords: ['PIT-38', 'podatek', 'sprzedaż', 'FIFO', 'strata', 'NBP', 'prowizja'],
    sections: [
      { heading: 'Jak zacząć', paragraphs: ['W Portfelu Inwestycyjnym wybierz zakładkę PIT-38 i rozwiń PIT-38 — podsumowanie inwestycji. Wybierz rok, osobę i zwykłe rachunki, a następnie Oblicz szacunek. Osobę, właścicieli kont, daty, kursy i pełną historię przygotujesz przez Uzupełnij ewidencję podatkową. IKE i IKZE mają odrębne zasady.'] },
      { heading: 'Co oznaczają cztery kwoty', paragraphs: ['Przychód, koszty z prowizjami i dochód dotyczą wybranych kont. Roczny podatek zawsze dotyczy wszystkich zwykłych rachunków osoby, także gdy podgląd zawężono. Koszty wynikają z potwierdzonych partii zakupu, a nie z wpłat na konto. Kwoty walutowe wymagają osobnych historycznych kursów NBP według potwierdzonych dat.', 'Niepełna ewidencja pokazuje tylko rozpoznaną część operacji, z ostrzeżeniem. Brakujące dane nie oznaczają zerowego podatku. Starsze lata bez pakietu reguł nie mają wyliczonego zobowiązania.'] },
      { heading: 'Sprawdź hipotetyczną sprzedaż', paragraphs: ['Dla bieżącego roku i kompletnej ewidencji zaznacz otwartą pozycję, podaj ilość oraz prowizję sprzedaży w PLN — również 0, jeżeli jej nie ma. Symulacja używa potwierdzonych pozostałych partii FIFO i bieżącej wyceny. Pokazuje roczny podatek przed i po sprzedaży, uwzględniając potwierdzone odliczenia strat.', 'To nie zlecenie ani zalecenie sprzedaży. Cena, kurs i prowizja rzeczywistej operacji mogą się zmienić. Danina solidarnościowa oraz inne przychody kapitałowe wymagają osobnej kontroli. Nie zmieniamy sald, transakcji ani wykorzystania strat.'] }
    ]
  },
  {
    id: 'poprawnosc-wycen', category: 'Portfel Inwestycyjny', title: 'Poprawność wycen i starsze notowania',
    summary: 'Co oznacza niepełna wycena i jak sprawdzić zapisane notowania.',
    keywords: ['waluta', 'pensy', 'niepełna wycena', 'notowania', 'spójność'],
    sections: [
      { heading: 'Niepełna wycena zamiast pozornie pełnej sumy', paragraphs: ['Gdy brakuje notowania albo kursu walutowego, kafel portfela pokazuje Niepełna wycena. Nie pokazujemy wtedy pełnej sumy ani udziałów majątku, które pomijałyby część aktywów. Odśwież ceny i kursy walut; nie zmieniaj ręcznie samej etykiety waluty. Ceny w pensach brytyjskich są przeliczane na funty przed zapisem.'] },
      { heading: 'Sprawdź starsze notowania', paragraphs: ['W Portfelu Inwestycyjnym kliknij Sprawdź spójność zapisanych notowań. Kontrola odczytuje ostatnią zapisaną cenę i wskazuje znane oznaki nieprawidłowej waluty albo jednostki. Niczego nie zmienia i nie potwierdza całej historii. Przed poprawianiem dawnych danych wykonaj kopię. Bieżące odświeżenie ceny nie naprawia automatycznie wszystkich historycznych wycen.'] }
    ]
  },
  {
    id: 'podatki-wywiad-dokumenty-postep', category: 'Podatki i finansowanie', title: 'Zarobki z PIT-11, dokumenty i kontrola danych',
    summary: 'Gdzie wpisać zarobki, jak przygotować dokumenty i sprawdzić, skąd biorą się kwoty.',
    keywords: ['wywiad', 'cele', 'dokumenty', 'postęp', 'PIT-11', 'duplikat', 'miesiące', 'kontrola roczna', 'jak policzono', 'prognoza'],
    sections: [
      { heading: 'Zacznij od Przeglądu roku', paragraphs: ['Zakładka Podatki i finansowanie otwiera się na Przeglądzie roku. Zobaczysz tam przewidywany zwrot lub dopłatę, podatek z inwestycji, limity IKE i IKZE, terminy oraz część „Na co uważać”. Przycisk „Popraw” przy pozycji otwiera właściwy krok.', 'Przełącznik u góry prowadzi do Rozliczenia PIT, czyli sześciu kroków. Kroki opisuje artykuł „Doradca podatkowy”. Przycisk „Dane szczegółowe” na pulpicie rozliczenia otwiera pełne formularze: osoby, pojedyncze wypłaty, dokumenty i plany.'] },
      { heading: 'Zarobki: krok 2 rozliczenia', paragraphs: ['Jeden PIT-11 to jeden wpis z kwotami przepisanymi z formularza („Dodaj PIT-11”). Jeśli nie masz jeszcze PIT-11, wybierz „Pensje brutto z miesięcy”: w tabeli 12 miesięcy wpisujesz pensję brutto i ewentualną premię, a Szybkie wypełnienie wpisze tę samą kwotę do grudnia. Obok widać zaliczkę i kwotę na rękę. Taki wpis jest prognozą. Gdy otworzysz go ponownie i zapiszesz, zastąpi poprzednią wersję, bez dublowania.', 'Trzeci sposób to „Z wpływów na konto”: z kwot na rękę program odtwarza brutto, składki i zaliczki. To przybliżenie, więc po otrzymaniu PIT-11 wpisz kwoty z dokumentu.', 'Jeżeli w danym roku kończysz 26 lat, okno PIT-11 poprosi o kwoty w dwóch częściach: do dnia urodzin i po nich, bo ulga obejmuje tylko przychód do tego dnia. W trwającym roku wpis z dokumentu dostaje dzisiejszą datę, a część przypadająca na przyszłość jest zapisywana jako prognoza.', 'Pojedyncze wypłaty z datami i przychody bez płatnika wpiszesz w Dane szczegółowe → Przychody. Nie dodawaj tego samego przychodu jako PIT-11 i jako pojedynczych wypłat. Program ostrzeże o takim podwojeniu.'] },
      { heading: 'Inwestycje, IKE i IKZE', paragraphs: ['Wpłaty na IKE, IKZE i PPK sprawdzisz w kroku 4. Krok 5 pokazuje PIT-38 i podatek przy wyjściu z każdego konta, a krok 6 pozwala sprawdzić, co zmieni wpłata, wypłata albo sprzedaż.'] },
      { heading: 'Zmień IKE lub IKZE dla istniejącego konta', paragraphs: ['W Ustawieniach → Konta kliknij ołówek obok nazwy konta. W osobnym oknie wybierz rodzaj podatkowy: Zwykły rachunek, IKE albo IKZE i zapisz konto. Oznaczenia IKE/IKZE są dostępne dla rachunków inwestycyjnych, obligacyjnych i oszczędnościowych. Wybieraj zgodnie z umową; sama etykieta nie potwierdza prawa do wypłaty bez podatku.', 'Zmiana oznaczenia nie tworzy transakcji ani transferu. Właściciela i pozostałe warunki potwierdzasz osobno w module podatkowym.'] },
      { heading: 'Przygotuj dokumenty dla osób i rachunków', paragraphs: ['Lista dokumentów wynika z wybranych celów, osób, kont i wpisanych wpłat IKZE. Przy pozycji możesz zanotować krótką nazwę źródła i zaznaczyć jego sprawdzenie. Nie zapisuj PESEL, numerów dokumentów ani skanów.', 'Oznaczenie dokumentu jako sprawdzonego jest deklaracją użytkownika, nie potwierdzeniem autentyczności. Przycisk Sprawdziłem ten krok zapisuje przegląd. Braki, niespójność albo późniejsza zmiana powiązanych danych dają status Do sprawdzenia, nie gwarancję poprawnego podatku.'] },
      { heading: 'Porównaj wypłaty z rocznym dokumentem', paragraphs: ['W Dane szczegółowe → Przychody otwórz Dodaj lub popraw dokument kontrolny. Wybierz osobę i rodzaj przychodu. Przepisz roczny przychód brutto, koszty, składki społeczne i zaliczki. Przy kilku płatnikach tego samego rodzaju źródła przygotuj ich łączne kwoty. Kontrola nie dodaje nowej wypłaty i nie podwaja przychodu.', 'Oczekiwane miesiące są opcjonalne: zaznacz tylko te, w których faktycznie oczekujesz wypłaty. Aplikacja nie zakłada, że każdy pracuje przez cały rok. Różnica sum lub brak miesiąca wymaga sprawdzenia dokumentów, dat i prognoz; nie jest automatycznie dowodem błędu.', 'Możliwe duplikaty są wskazówką. Dwie identyczne wypłaty mogą być prawidłowe, dlatego aplikacja sama ich nie usuwa. Przycisk przy wskazówce otwiera konkretny wpis albo odpowiedni krok.'] },
      { heading: 'Zrozum podsumowanie i kwoty', paragraphs: ['Podsumowanie wskazuje najbliższy krok, wynik dla osób, porównanie wskazanej pary i rozdzielenie danych z dokumentów, ręcznych wpisów oraz prognoz. Brak wyliczenia nie jest podatkiem 0 zł. Wspólne rozliczenie może być porównane dopiero po potwierdzeniu jego warunków.', 'W sekcji Jak powstały te kwoty? zobaczysz sposób liczenia, źródła i dane wejściowe, moment obliczenia i ograniczenia. PIT-38 pozostaje oddzielny od skali. Rezerwa podatkowa w planie nie oznacza automatycznie pokrycia wszystkich podatków gospodarstwa.', 'Program nie odczytuje dokumentów automatycznie, kwoty przepisujesz ręcznie. Prognoza jest nadal prognozą, nawet gdy wszystkie kroki są oznaczone jako uzupełnione.'] }
    ]
  },
  {
    id: 'podatek-wedlug-kont', category: 'Podatki i finansowanie', title: 'Podatek według kont: zwykłe, IKE, IKZE, PPK',
    summary: 'Ile zapłacisz przy obecnym stanie, co zmieni wypłata lub wpłata i jak porównać źródła pieniędzy, także przy wspólnym rozliczeniu.',
    keywords: ['IKE', 'IKZE', 'PPK', 'zwrot', 'wypłata', 'PIT-38', 'według kont', 'wspólne rozliczenie', 'małżonek', 'próg', '120000', 'limit', 'koniec roku', 'optymalizacja'],
    sections: [
      { heading: 'Gdzie to znaleźć', paragraphs: ['Podatki i finansowanie → Rozliczenie PIT. Krok 5 „Inwestycje” pokazuje podatek dla każdego konta, a krok 6 „Decyzje: co jeśli…” pozwala zmieniać kwoty. Rodzaj rachunku (Zwykły, IKE, IKZE, PPK) ustawiasz w Ustawieniach → Konta.'] },
      { heading: 'Jak liczymy podatek na każdym rachunku', bullets: [
        'Zwykły rachunek: zysk ze sprzedaży i dywidendy rozliczasz w PIT-38 (19%) do 30 kwietnia; strata w tym samym roku obniża zysk.',
        'IKE: sprzedaże i dywidendy w środku są bez podatku i nie trafiają do PIT-38. Przy wcześniejszym zwrocie instytucja pobiera 19% od zysku = wartość rachunku minus suma Twoich wpłat. Zysk obejmuje wszystkie lata — np. akcje sprzedane z zyskiem w IKE w 2025 r. nie były wtedy opodatkowane, więc ten zysk zostanie opodatkowany raz, przy wypłacie.',
        'IKZE: wpłaty obniżają PIT według skali. Zwrot przed 65. rokiem życia dotyczy całego rachunku i cała kwota jest doliczana do dochodu (12%/32%). Po 65. roku życia — 10% ryczałtu.',
        'PPK: przed 60. rokiem życia 30% części pracodawcy trafia do ZUS, dopłaty państwa wracają, a od zysku pobierane jest 19%.'
      ] },
      { heading: 'Rozliczenie indywidualne i wspólne', paragraphs: ['Przy wspólnym rozliczeniu małżonków próg 120 000 zł dotyczy połowy łącznego dochodu pary, a nie każdej osoby osobno. Dlatego zwrot IKZE czy dopłatę do IKZE pokazujemy w dwóch osobnych wariantach: indywidualnym (dla tej osoby) i wspólnym (dla pary). Warianty nie są sumowane. Wariant wspólny pojawia się, gdy w kroku 1 „Ty i rodzina” wskażesz małżonka i potwierdzisz warunki.'] },
      { heading: 'Próg podatkowy i „co jeśli”', paragraphs: ['Krok 6 pokazuje pasek progu podatkowego: jak podstawa opodatkowania ma się do progu 120 000 zł, za którym nadwyżkę opodatkowuje się według 32%. Przy każdej możliwości ustawiasz kwotę suwakiem albo wpisujesz ją ręcznie, a trzy karty porównują: nic nie robisz, wynik po Twoich decyzjach i pieniądze do Twojej dyspozycji.', 'Wypłata z IKZE powiększa dochód i może przesunąć Cię za próg. Przed 65. rokiem życia przepisy przewidują zwrot całego rachunku, więc kwota częściowa jest poglądowa. Wypłata z IKE nie zmienia progu, bo 19% od zysku pobiera instytucja.'] },
      { heading: 'Skąd wziąć pieniądze na cel', paragraphs: ['Krok 5 → „Szczegóły PIT-38” → „Skąd wziąć pieniądze na cel”. Podaj kwotę, termin i źródła, a program pokaże trzy warianty z kwotą na rękę i podatkiem. Program nie wie, który wariant jest dla Ciebie najlepszy. Pokazuje tylko różnice w kwotach.'] },
      { heading: 'Wpłaty na IKZE', paragraphs: ['Wpłaty w roku bierzemy z raportów brokera dla rachunku oznaczonego jako IKZE albo z kwoty wpisanej ręcznie w kroku „Ulgi i odliczenia”. Limit liczymy od wyższej z nich. Do odliczenia potrzebne jest potwierdzenie wpłat od instytucji.'] },
      { heading: 'Uwaga', paragraphs: ['To symulacja na danych z aplikacji, nie porada podatkowa ani rekomendacja transakcji. Sprzedaż i natychmiastowe odkupienie wyłącznie dla korzyści podatkowej może zostać zakwestionowane (art. 119a Ordynacji podatkowej).'] }
    ]
  },
  {
    id: 'oki-osobiste-konto-inwestycyjne', category: 'Podatki i finansowanie', title: 'OKI — osobiste konto inwestycyjne (od 2027)',
    summary: 'Jak oznaczyć rachunek OKI, jak aplikacja liczy podatek od wartości aktywów i czym OKI różni się od IKE i zwykłego rachunku.',
    keywords: ['OKI', 'osobiste konto inwestycyjne', 'podatek od wartości aktywów', '0,85%', '100 000', '25 000', 'kwota wolna', 'Belka', '2027', 'zeznanie'],
    sections: [
      { heading: 'Najważniejsze zasady', bullets: [
        'OKI działa od 1 stycznia 2027 r. (ustawa o osobistych kontach inwestycyjnych, Dz.U. 2026 poz. 1098).',
        'Zyski ze sprzedaży, dywidendy i wypłaty z OKI nie podlegają 19% podatkowi i nie trafiają do PIT-38. Pieniądze wypłacisz w dowolnym momencie.',
        'Zamiast tego płacisz podatek od średniej wartości aktywów na wszystkich OKI. W 2027 r. stawka to 0,85%, w kolejnych latach 19% stopy referencyjnej NBP z 31 października poprzedniego roku (najmniej 0,1%).',
        'Kwota wolna to 100 000 zł na osobę, ale tylko dla części aktywów: akcji spółek z kapitałem zakładowym w złotych, obligacji i gotówki w złotych oraz funduszy i ETF-ów, które co najmniej w 70% inwestują w takie aktywa.',
        'Akcje zagraniczne, waluty obce i fundusze rynków zagranicznych nie mają kwoty wolnej: podatek liczy się od całej ich wartości.',
        'Lokaty w złotych i oszczędnościowe obligacje skarbowe na OKI korzystają z kwoty wolnej najwyżej do 25 000 zł (w ramach tych 100 000 zł).',
        'Instytucja przekazuje informację do końca lutego. Zeznanie składasz i podatek płacisz od 15 marca do 31 maja następnego roku.',
        'Na OKI kupisz akcje, obligacje, ETF-y i fundusze dopuszczone ustawą — bez instrumentów pochodnych i kryptowalut. Obecnych akcji nie przeniesiesz: trzeba je sprzedać na zwykłym rachunku (19% od zysku w PIT-38) i kupić ponownie na OKI.'
      ] },
      { heading: 'Jak oznaczyć rachunek w aplikacji', paragraphs: ['Ustawienia → Konta → rodzaj podatkowy „OKI (od 2027)”. Rachunek musi być inwestycyjny, oszczędnościowy albo obligacyjny. Konta oszczędnościowe i obligacyjne oznaczone jako OKI traktujemy jako aktywa oszczędnościowe (limit 25 000 zł w kwocie wolnej).'] },
      { heading: 'Gdzie zobaczysz podatek', paragraphs: ['Podatki i finansowanie → Rozliczenie PIT → krok 4 (IKE, IKZE, PPK) pokazuje kartę „OKI — podatek od wartości aktywów”: obecną wartość, nadwyżkę ponad kwotę wolną i szacunek podatku z terminem zeznania. Podstawą jest średnia z wycen dziennych: dzień bez wyceny liczymy ostatnią znaną wartością, a dni do końca roku obecną, więc to szacunek. Konto otwarte w trakcie roku liczymy od dnia otwarcia — wpisz datę w „Dane szczegółowe” → „Rachunki i właściciele” (Edytuj); bez daty liczymy cały rok. Wpłaty z raportu brokera wypłacone tego samego dnia doliczamy, bo tak każe ustawa. Aplikacja sama przypisuje akcje i gotówkę do kwoty wolnej; przy ETF-ach i funduszach wskaż to na liście „Które aktywa mają kwotę wolną”. Dopóki tego nie zrobisz, liczymy ostrożnie, bez kwoty wolnej, i pokazujemy też niższy wariant.'] },
      { heading: 'Co jest jeszcze niejasne', paragraphs: ['Stawkę na 2028 r. poznamy po 31 października 2027 r. Aplikacja jej nie zgaduje: wpiszesz stopę NBP albo stawkę z Monitora Polskiego, a do tego czasu nie pokaże podatku. Od 2030 r. kwoty wolne rosną ze wskaźnikiem cen i też je wpiszesz.', 'Ustawa o OKI nie przewiduje odliczenia podatku pobranego za granicą od dywidend. Rozstrzyga informacja z Twojej instytucji. To szacunek, nie porada podatkowa.'] }
    ]
  },
  {
    id: 'doradca-podatkowy', category: 'Podatki i finansowanie', title: 'Doradca podatkowy — Twój rok krok po kroku',
    summary: 'Pulpit roku, 6 kroków z panelem „Twój podatek teraz” i podsumowanie roku jak gotowy PIT.',
    keywords: ['doradca', 'pulpit', 'kroki', 'podsumowanie', 'zwrot', 'dopłata', 'bilans', 'wspólne rozliczenie', 'ulga na dzieci', 'wpływy na konto', 'co jeśli', 'decyzje'],
    sections: [
      { heading: 'Jak to działa', paragraphs: ['Podatki i finansowanie otwierają się na Przeglądzie roku. Przełącz u góry na „Rozliczenie PIT” albo kliknij „Przejdź do rozliczenia”. Zobaczysz pulpit: zwrot lub dopłata z PIT-37, podatek z PIT-38, bilans roku i to, czy wynik opiera się na dokumentach, czy na prognozach. Niżej lista 6 kroków (przy każdym — co wnosi do podatku) i to, co jeszcze możesz zrobić do 31 grudnia. W każdym kroku po prawej stoi panel „Twój podatek teraz”; po każdym zapisie pokazuje też ostatnią zmianę.'] },
      { heading: 'Kroki', bullets: [
        '1. Ty i rodzina — osoby, wiek (ulga dla młodych liczona sama), małżeństwo z porównaniem „osobno / wspólnie” (wystarczy ślub do 31 grudnia i wspólność majątkowa do końca roku) i dzieci z ulgą na dzieci.',
        '2. Praca i wynagrodzenia — dla każdego miejsca pracy: PIT-11, pensje brutto z miesięcy albo wpływy na konto (z kwot netto odtwarzamy brutto, składki i zaliczki). Działalność nierejestrowaną wpiszesz osobnym przyciskiem: przychód minus koszty, PIT-36, bez zaliczek i ZUS.',
        '3. Ulgi i odliczenia — IKZE, internet, darowizny, inne; przy każdej pozycji kwota, o którą spada podatek.',
        '4. IKE, IKZE, PPK — wpłaty z kont w aplikacji albo wpisane ręcznie, pozostały limit i oszczędność z dopłaty do IKZE.',
        '5. Inwestycje — PIT-38 przy obecnym stanie i koszt wyjścia z każdego konta teraz; tu uzupełnisz daty i kursy transakcji. Ołówek przy „W tym roku” pokazuje sprzedaże, z których wyszedł zysk, i pozwala wpisać kwoty z PIT-8C.',
        '6. Decyzje — zaznacz i ustaw kwotę (także częściową): dopłata do IKZE, sprzedaż ze stratą, sprzedaż części pozycji, wypłata z IKE lub IKZE. Trzy karty pokazują: wynik, jeśli nic nie zrobisz; zwrot, PIT-38 i podatek instytucji po decyzjach; ile pieniędzy trafi do Ciebie po wszystkich podatkach. Przy każdej spółce widać rachunek, wartość, wynik i wpływ sprzedaży na podatek.'
      ] },
      { heading: 'Podsumowanie roku', paragraphs: ['Podsumowanie pokazuje zeznania tak, jak będą wyglądały: PIT-37 w kolumnach osób (przychód, koszty, składki, dochód, odliczenia, podstawa, podatek, ulga na dzieci, zaliczki, zwrot), porównanie z rozliczeniem osobnym, PIT-38, ile zostaje netto, terminy oraz listę dokumentów do zebrania.'] },
      { heading: 'Ulga na dzieci', paragraphs: ['Kwoty na rok: 1 112,04 zł na pierwsze i drugie dziecko, 2 000,04 zł na trzecie i 2 700 zł na każde kolejne.', ...CHILD_RELIEF_DETAILS, 'Do ulgi bierzemy liczbę dzieci z kroku 1 albo liczbę osób dodanych jako dziecko lub osoba na utrzymaniu, większą z tych dwóch. Rzeczywistą kwotę poprawisz w e-PIT albo w PIT/O.'] }
    ]
  },
  {
    id: 'zlecenia-odliczenia-straty', category: 'Podatki i finansowanie', title: 'Zlecenia, odliczenia, straty z lat ubiegłych i wypłaty',
    summary: 'Umowa zlecenia w prognozie, ulga internetowa i darowizny, straty PIT-38 z historii transakcji, wypłata z IKE/IKZE i skąd wziąć pieniądze na cel.',
    keywords: ['zlecenie', 'umowa zlecenia', 'student', 'internet', 'darowizny', 'odliczenia', 'strata', 'straty', 'lata ubiegłe', 'IKE', 'IKZE', 'wypłata', 'zwrot', 'finansowanie', 'cel', 'warianty'],
    sections: [
      { heading: 'Umowa zlecenia', paragraphs: ['W prognozie z miesięcy wybierz rodzaj umowy. Przy zleceniu koszty to 20% przychodu po składkach, a zleceniodawca pobiera zaliczkę zawsze 12% — jeśli przekroczysz próg 120 000 zł, różnicę dopłacisz w zeznaniu. Wybierz składki: typowe (emerytalna i rentowa), z chorobową, tylko zdrowotna (gdy masz też etat co najmniej z minimalną pensją) albo bez składek (student do 26 lat).'] },
      { heading: 'Odliczenia od dochodu', paragraphs: ['W kroku 3 „Ulgi i odliczenia” wpiszesz ulgę internetową (do 760 zł w roku, w dwóch kolejnych latach; od 2027 jest zniesiona i za 2027 odliczysz ją tylko, jeśli pierwszy raz użyłeś jej za 2026), darowizny (do 6% dochodu) i inne odliczenia od dochodu. Limity stosujemy sami; potrzebne jest potwierdzenie, że masz dokumenty.'] },
      { heading: 'Straty z lat ubiegłych', paragraphs: ['Jeśli zaimportowałeś całą historię transakcji i zaznaczyłeś to w „Zakres PIT-38”, przycisk Wylicz z historii policzy wynik sprzedaży w każdym roku i zaproponuje odliczenie strat z ostatnich 5 lat (do 50% straty rocznie). Porównaj propozycję ze swoimi zeznaniami przed dodaniem.'] },
      { heading: 'Wypłata z IKE / IKZE', paragraphs: ['Krok 6 „Decyzje: co jeśli…” liczy wypłatę o wybranej kwocie. Dokładniejszy podgląd jest w kroku 5 → „Szczegóły PIT-38”: wybierz rachunek i co chcesz zrobić. Wynik pokazuje: ile trafi na konto, ile podatku pobierze instytucja, ile dopłacisz w zeznaniu PIT (zwrot IKZE liczymy razem z Twoimi zarobkami z PIT-37, osobno i wspólnie) i ile zostanie po wszystkich podatkach.'] },
      { heading: 'Skąd wziąć pieniądze na cel', paragraphs: ['Znajdziesz to w kroku 5 → „Szczegóły PIT-38”. Podaj kwotę i termin, zaznacz źródła. Pokażemy warianty: Najtaniej, Bez ruszania IKE i IKZE oraz Najszybciej — z kwotą na rękę i podatkiem do zapłaty później. Wariant zapiszesz jako plan jednym przyciskiem. To szacunek, nie rekomendacja sprzedaży.'] }
    ]
  },
  {
    id: 'pit36-pit38-wyplaty', category: 'Podatki i finansowanie', title: 'PIT-36, PIT-38 i wybór źródeł finansowania',
    summary: 'Jak potwierdzić partie zakupów, uwzględnić straty oraz porównać sprzedaż, wykup i zwrot IKE/IKZE.',
    keywords: ['PIT-36', 'PIT36', 'PIT-38', 'PIT38', 'dywidendy', 'prowizje', 'XTB', 'import', 'FIFO', 'straty', 'NBP', 'IKE', 'IKZE', 'zwrot', 'wypłata', 'warianty'],
    sections: [
      { heading: 'Transakcje z importu brokera w PIT-38', paragraphs: ['Przycisk Przygotuj transakcje z importu (Podatki → Rozliczenie PIT → krok 5 → „Szczegóły PIT-38” oraz Portfel → PIT-38) uzupełnia dla wszystkich kupna i sprzedaży ze zwykłych rachunków osoby datę przychodu i kosztu z historii brokera, kurs NBP z ostatniego dnia roboczego przed tą datą oraz kolejność operacji z tego samego dnia. Wystarczy jedno potwierdzenie zamiast potwierdzania każdej transakcji osobno. Transakcje potwierdzone wcześniej ręcznie zostają bez zmian.', 'Jeśli broker rozlicza sprzedaż później (T+1 lub T+2, zwłaszcza na przełomie roku), popraw datę tej transakcji przyciskiem Daty i NBP. Wynik porównaj z PIT-8C lub zestawieniem rocznym brokera.', 'Dywidendy zagraniczne z raportów XTB są liczone w PIT-38: 19% przychodu minus podatek pobrany za granicą (nie mniej niż zero), kursem NBP z dnia poprzedzającego wypłatę. Dywidendy polskich spółek i odsetki od wolnych środków mają podatek pobrany przez płatnika — pokazujemy je tylko informacyjnie. Prowizje raportowane osobnym wierszem są doliczane do kosztów transakcji.', 'Jeżeli pojawi się ostrzeżenie o operacjach zapisanych jako inne (np. Stock sale, DIVIDENT), zaimportuj raport XTB ponownie — aplikacja rozpozna je teraz poprawnie i nie zdubluje wcześniejszych operacji.'] },
      { heading: 'PIT-36 to nie PIT-38', paragraphs: [
        'Kalkulator PIT dotyczy skali PIT-36/PIT-37. Krajowe dochody według skali bez płatnika wskazują PIT-36. Zwrot z IKZE powiększa przychód według skali; nie jest zyskiem ze sprzedaży akcji. Możesz wskazać formularz w Ustawieniach rocznych, ale sam wybór nie odblokowuje nieobsługiwanych źródeł.',
        'Działalność gospodarcza, zagranica, rozliczenie samotnego rodzica, dochody dzieci i inne szczególne przypadki wymagają osobnej weryfikacji. Aplikacja nie przygotowuje kompletnego zeznania dla tych sytuacji. Wspólny PIT wymaga warunków obojga małżonków, nie tylko zaznaczenia opcji.',
        'PIT-38 w Inwestycjach i wypłatach ma osobną ewidencję sprzedaży zwykłych akcji i ETF. Dywidendy zagraniczne są liczone tylko z raportów XTB. Funduszy, krypto i instrumentów pochodnych pokazana kwota nie obejmuje. To szacunek wskazanego zakresu, nie wysłane zeznanie.'
      ] },
      { heading: 'Przygotuj ewidencję PIT-38', paragraphs: [
        'Przypisz właścicieli i rodzaje rachunków. Potwierdź pełną historię od pierwszego zakupu, także na kontach, z których już sprzedano papiery. Samo zestawienie otwartych pozycji nie wystarczy. Transfery papierów, splity, darowizny i spadki wymagają dodatkowego rozliczenia.',
        'W Historii i warunkach potwierdź, że FIFO jest właściwe. Program rozlicza partie osobno dla konta i instrumentu. Nie łączy IKE z rachunkiem zwykłym. Sprzedaż bez udokumentowanego zakupu blokuje podatek, zamiast przypisywać zerowy koszt.',
        'Przy transakcji wybierz Daty i NBP. Wpisz datę podatkową i datę poniesienia prowizji z dokumentów oraz kolejność kilku operacji z jednego dnia. Pobierz kursy. Kwota brutto ilość × cena jest podpowiedzią — popraw ją do dokładnej kwoty bez prowizji z dokumentu, zwłaszcza przy ułamkowych akcjach. Potwierdź też walutę i wysokość prowizji z importu.',
        'Serwer sprawdza kurs z ostatniego wcześniejszego notowania NBP. Nie używa kursu bieżącego do dawnych kosztów. Dlatego wynik podatkowy w PLN może różnić się od wyniku portfela. Brak kursu lub potwierdzenia oznacza brak wyliczenia, nie 0 zł.'
      ] },
      { heading: 'Straty z poprzednich lat', paragraphs: [
        'Dodaj po jednym wpisie na osobę i rok straty: kwotę pierwotną, wykorzystanie przed tym rokiem i kwotę, którą chcesz odliczyć teraz. Sprawdź zeznania i źródło straty. Nie wpisuj tu kosztów kryptowalut.',
        'Program sprawdza termin, metodę odliczenia, limity i pozostałą kwotę. Nie odliczy więcej niż bieżący dochód. Zapis wariantu nie zużywa straty w rzeczywistych rozliczeniach — po złożeniu zeznania zaktualizuj wcześniejsze wykorzystanie.'
      ] },
      { heading: 'IKE, IKZE i obligacje', paragraphs: [
        'W Warunkach wypłat uzupełnij pełną historię i potwierdzoną podstawę IKE po wcześniejszych zwrotach. To nie suma wpłat netto widoczna w portfelu. Potwierdź opłaty i dzień dostępności środków. Transfery z PPE i szczególne przypadki nie są automatycznie rozliczane.',
        'Podgląd odróżnia wcześniejszy pełny zwrot, częściowy zwrot IKE, wypłatę emerytalną i transfer. IKZE nie ma częściowego wcześniejszego zwrotu. Transfer nie daje gotówki do wydania. Wypłata emerytalna wymaga potwierdzenia wieku, historii wpłat i uprawnień; ostateczne warunki sprawdza instytucja.',
        'Przy zwrocie IKZE kwota gotówki przed rocznym PIT nie oznacza kwoty po wszystkich podatkach. Wariant finansowania oblicza dodatkowy podatek według skali względem rozliczenia bez tego zwrotu.',
        'Dla obligacji podaj kwoty na dzień wykupu, kapitał, opłatę i odsetki podlegające opodatkowaniu oraz źródło warunków konkretnej emisji. Nie doliczaj odsetek wcześniej wypłaconych. Nie przyjmujemy jednej opłaty i jednej zasady odsetek dla wszystkich emisji.'
      ] },
      { heading: 'Porównaj i zapisz wariant', paragraphs: [
        'Wybierz osobę, źródła, kwotę wydatku, termin i rezerwę. Program porówna trzy heurystyki: gotówka i niższy koszt z podatkiem, ochrona kont emerytalnych oraz wcześniejsza dostępność. Nie gwarantuje globalnie najtańszego rozwiązania i upłynnia całe źródła, nie precyzyjnie dobraną część akcji.',
        'Niepotwierdzone źródła są wymienione jako pominięte. Środki ze sprzedaży lub wykupu muszą być dostępne przed dniem wydatku. Podatek płatny później jest rezerwowany od razu; bazową dopłatę PIT i inne zobowiązania uwzględnij w rezerwie bezpieczeństwa. Ryzyko daniny solidarnościowej wymaga osobnej weryfikacji.',
        'Przed zapisem program ponownie przeliczy wariant i pokaże migawkę do zatwierdzenia. Zapisany wynik znajdziesz w Planie i scenariuszach. Zachowuje źródła, warunki i reguły; nie zmienia transakcji, nie składa zleceń i nie zużywa strat. Prognoza nie gwarantuje przyszłych cen ani kursów.',
        'Moduł jest do testów i szacunków. Sprawdzaj wyniki z dokumentami i specjalistą podatkowym przed decyzją lub zeznaniem. Eksport CSV/Excel nie jest szyfrowany.'
      ] }
    ]
  },
  {
    id: 'pit-i-scenariusze', category: 'Podatki i finansowanie', title: 'Kalkulator PIT i ręczne scenariusze finansowania',
    summary: 'Porównanie indywidualnie/wspólnie, IKZE i plan gotówki z rezerwą na późniejszy podatek.',
    keywords: ['PIT', '2026', '2027', 'wspólnie', 'IKZE', 'ulga młodych', 'scenariusz', 'budowa', 'rezerwa', 'finansowanie'],
    sections: [
      { heading: 'Jak uruchomić kalkulator?', paragraphs: [
        'Kalkulator PIT to część „Danych szczegółowych”: Podatki i finansowanie → Rozliczenie PIT → „Dane szczegółowe”. Dodaj osoby, daty i przychody. W Kalkulatorze PIT otwórz Ustawienia roczne dla każdej osoby i potwierdź kompletność danych oraz zakres opodatkowania. Brak wpisów nie oznacza dochodu 0 zł — brak przychodów potwierdzasz osobno.',
        'Obsługiwany jest ograniczony zakres polskiej skali za 2026 i 2027: etat, kwalifikowane zlecenia, potwierdzone krajowe dochody bez płatnika i zwrot IKZE. Ulgę na dzieci, internet i darowizny wpiszesz w Rozliczeniu PIT, w krokach 1 i 3. Nie obsługujemy działalności gospodarczej, 50% kosztów autorskich, dochodów zagranicznych, ulgi mieszkaniowej i innych zwolnień PIT-0 (powrót z zagranicy, rodziny 4+, pracujący seniorzy). Jeśli dotyczą Cię te przypadki, nie potwierdzaj pełnego zakresu.',
        'Ulga dla młodych jest liczona automatycznie: przychód z pracy i zleceń do dnia 26. urodzin jest zwolniony do 85 528 zł w roku. Nic nie wybierasz — krok „Ulgi i odliczenia” pokazuje datę i zwolnioną kwotę. Koszty i składki przypadające na przychód zwolniony nie są odliczane: przy częściowym zwolnieniu wyłączamy je proporcjonalnie z każdego wpisu. Jeśli zrezygnowałeś z ulgi u pracodawcy, zaznacz to jednym przyciskiem. Dla nieobsługiwanego roku nie kopiujemy stawek z innego roku.',
        'IKZE wpisujesz osobno na osobę i rok, na podstawie potwierdzonych wpłat. Kalkulator stosuje limit dla osoby bez działalności, ogranicza odliczenie do dochodu i pokazuje wpływ na indywidualny PIT. Nie łącz tej korzyści mechanicznie z korzyścią wspólnego rozliczenia.',
        'Wynik jest szacunkiem, nie wysłanym zeznaniem. Szczegóły pokazują podstawę, zaliczki, zwrot lub dopłatę, wersję reguł i linki do źródeł MF. Wspólny PIT wymaga potwierdzenia warunków przez obie osoby.'
      ] },
      { heading: 'Jak planować gotówkę?', paragraphs: [
        'W Planie i scenariuszach zaznacz rachunki stanowiące gotówkę początkową. Nie wybieraj całej wartości akcji jako gotówki. Aktywa odczytujemy z portfela i obligacji. Pozycje IKE/IKZE wraz z ich gotówką grupujemy w jeden rachunek, aby nie użyć tych samych środków dwa razy.',
        'Dodaj rezerwę bezpieczeństwa, zakładaną miesięczną nadwyżkę oraz operacje lub etapy budowy. Data operacji to dzień, w którym środki mają być dostępne albo płatność wymagalna. Opłaty, podatek potrącany od razu i podatek płatny później są osobnymi polami.',
        'W ręcznym planie podatki i opłaty wpisujesz po ich sprawdzeniu, np. według kalkulacji brokera. Oddzielny widok Inwestycje i wypłaty potrafi przygotować automatyczne warianty dla potwierdzonego zakresu. Nie liczymy podatku ze średniej ceny zakupu. Dla IKE potrzebna jest historia całego rachunku; dla obligacji warunki konkretnej emisji.',
        'Późniejszy podatek jest rezerwowany już w dniu wpływu. Dzięki temu widzisz zarówno pieniądze na rachunku, jak i kwotę rzeczywiście dostępną po rezerwie. Dodatnie saldo końcowe nie ukrywa wcześniejszych deficytów.',
        'Przy operacjach tego samego dnia ostrożnie liczymy płatności przed wpływami. Kwoty w planie odnoszą się do dzisiejszych wycen, nie do gwarantowanych przyszłych cen.'
      ] },
      { heading: 'Zapis i porównanie', paragraphs: [
        'Najpierw przelicz plan, potem zapisz widoczny wynik. Zapis utrwala dokładnie obejrzaną migawkę danych, cen, założeń i reguł PIT; nie pobiera po cichu nowszych wycen. Podgląd wygasa po 15 minutach.',
        'Duplikuj kopiuje archiwalny wariant bez przeliczenia. Nowy na podstawie przenosi jego parametry do edytora; nowe przeliczenie wymaga świadomego działania i aktualnych dat. Zaznacz co najmniej trzy warianty do tabeli porównawczej.',
        'Eksport podsumowania i pełnej osi zdarzeń działa do CSV i Excel. Zapisane scenariusze są objęte kopią .tbbackup i resetem profilu. Żadna operacja planu nie składa zlecenia ani nie księguje transakcji.'
      ] }
    ]
  },
  {
    id: 'podatki-finansowanie', category: 'Podatki i finansowanie', title: 'Podatki i finansowanie — dane szczegółowe',
    summary: 'Osoby, przychody i właściciele rachunków jako dane wejściowe kalkulatora i planu.',
    keywords: ['podatki', 'finansowanie', 'PIT', 'małżeństwo', 'właściciel', 'przychód', 'IKE', 'IKZE'],
    sections: [
      { heading: 'Co jest już dostępne?', paragraphs: [
        'Do zwykłego rozliczenia wystarczy sześć kroków w „Rozliczenie PIT”. Ten artykuł opisuje pełne formularze pod przyciskiem „Dane szczegółowe”: osoby, rachunki, przychody, PIT według skali, inwestycje i wypłaty oraz plan finansowania. Każda część mówi, co przygotować, z jakiego dokumentu i jaki będzie rezultat. Na końcu wróć do Podsumowania i planu pracy.',
        'W Gospodarstwie dodasz jedną lub wiele osób: dorosłych, dzieci i innych domowników. Nie są to profile aplikacji; dane innych profili pozostają oddzielne. Nie potrzebujemy numerów PESEL. Ulgę na dzieci liczymy z liczby dzieci z kroku 1 rozliczenia albo z liczby osób dodanych jako dziecko lub osoba na utrzymaniu, większej z tych dwóch. Dochodów dzieci program nie rozlicza.',
        'Możesz wybrać rozliczenia indywidualne. Tylko jeśli chcesz porównać wspólny PIT, wskaż dwie dorosłe osoby oraz datę ślubu i okres wspólności. Inni domownicy nie wchodzą do tego porównania. Sam wybór pary nie potwierdza uprawnień.'
      ] },
      { heading: 'Jak wpisywać przychody?', paragraphs: [
        'Wybierz rok, dodaj osobę, a potem wpisuj poszczególne wypłaty: przychód brutto, koszty uzyskania przychodu, składki społeczne pracownika i pobrane zaliczki PIT. To dane z dokumentów płacowych, nie kwota przelewu netto na konto. Kwoty są w PLN.',
        'Data otrzymania przychodu musi należeć do wybranego roku. Przyszłe wypłaty oznaczaj jako prognozy. Nie dodawaj rocznego podsumowania obok miesięcznych wypłat, bo podwoisz przychody. Nie wpisuj tu sprzedaży akcji, transferów ani zwrotów z IKE.',
        'Dochód podatkowy i obsługiwane zwolnienia sprawdzisz w Kalkulatorze PIT po potwierdzeniu ustawień rocznych. Sam zapis przychodu nie jest rozliczeniem podatku.'
      ] },
      { heading: 'Rachunki i właściciele', paragraphs: [
        'Lista pochodzi z istniejących kont. Przypisz podatnika i potwierdź, czy jest to rachunek zwykły, IKE lub IKZE. Typ wykryty w portfelu jest wskazówką, nie automatycznie zatwierdzonym przypisaniem.',
        'Zapis przypisania nie zmienia rzeczywistego rachunku, salda, pozycji ani transakcji. Oznaczenie IKE nie potwierdza pełnej historii wpłat, transferów i zwrotów. Gdy brakuje potwierdzonych danych, wyliczenie wypłaty pozostaje niedostępne; sprawdź warunki w kroku Inwestycje i wypłaty.'
      ] },
      { heading: 'Co oznacza lista braków?', paragraphs: [
        'Przegląd wskazuje nieuzupełnione lub wymagające weryfikacji dane. Brak przychodów nie oznacza dochodu 0 zł. Nawet kompletne podstawowe pola nie oznaczają potwierdzenia podatku ani prawa do ulg.',
        'Przyciski Poprzedni krok i Następny krok prowadzą po formularzach, ale nie zapisują zmian. Zapisuj dane przyciskiem w danym formularzu. Podsumowanie pokazuje wyniki dla osób, braki i odrębność PIT-38. Dane trafiają do kopii .tbbackup aktywnego profilu; reset obejmuje także ten moduł.',
        'Rodzaj IKE/IKZE zmienisz również w Ustawienia → Konta: przy istniejącym koncie wybierz Edytuj i Rodzaj podatkowy konta. Oznaczenie jest wspólne z modułem podatkowym; nie zmienia historii ani salda.'
      ] }
    ]
  },
  {
    id: 'waluty-i-kursy', category: 'Raporty', title: 'Waluty i kursy — jak porównujemy kwoty?',
    summary: 'Bieżąca wycena, historyczne wpłaty i oznaczanie brakujących kursów.',
    keywords: ['waluty', 'PLN', 'USD', 'EUR', 'NBP', 'kurs historyczny', 'niepełne podsumowanie'],
    sections: [{heading:'Bieżąca wartość i historia',paragraphs:[
      'Na ekranie pojedynczego konta kwoty pozostają w jego walucie. W podsumowaniach wielu walut przeliczamy je na PLN. Bieżące wartości używają najnowszego dostępnego kursu średniego NBP. Nad ekranem pokazujemy tylko ostrzeżenia o brakach lub problemach z odświeżeniem kursów.',
      'Historia wydatków, wpłat, wypłat i dywidend używa kursu z daty operacji lub ostatniego wcześniejszego notowania. Jeśli bank zapisał rzeczywistą kwotę rozliczenia w PLN, używamy jej zamiast szacowania.',
      'Wpłaty netto w PLN to suma przeliczeń poszczególnych operacji. Nie zmieniają się tylko dlatego, że zmienił się dzisiejszy kurs. Oryginalna kwota i waluta transakcji pozostają zapisane.',
      'Wynik zamkniętej inwestycji podany przez brokera przeliczamy w dniu zamknięcia. Zakup i sprzedaż mają własne daty kursu, więc ich różnica w PLN może być inna niż przeliczony wynik brokera. Te zestawienia nie służą do rozliczania podatku.',
      'Historia wartości portfela jest nadal szacunkiem opartym na cenach transakcji, nie pełnym archiwum notowań. Kursy walut nie zastępują brakujących dawnych cen akcji.'
    ]},{heading:'Brak internetu lub kursu',paragraphs:[
      'Pobrane kursy są zapisywane lokalnie. Bez internetu można używać wcześniejszych kursów, ale aplikacja zaznacza, że nie udało się ich odświeżyć — sprawdź datę.',
      'Komunikat „Podsumowanie niepełne” oznacza, że części kwot nie udało się przeliczyć. Nie zamieniamy dolara na złotówkę przelicznikiem 1:1. Połącz się z internetem, odśwież dane i sprawdź komunikat przed porównaniem sum lub eksportem.',
      'Nawet poprawne przeliczenie waluty nie usuwa braku notowania instrumentu ani niepełnej historii importów.'
    ]}]
  },
  {
    id: 'pierwsze-kroki',
    category: 'Start',
    title: 'Pierwsze kroki',
    summary: 'Samouczek, przygotowanie kont i danych oraz ustawienie programu pod siebie.',
    keywords: ['nowy profil', 'konto', 'import', 'tutorial', 'samouczek', 'oprowadzanie', 'co gdzie jest', 'start', 'personalizacja', 'wygląd', 'dostosuj'],
    sections: [
      {
        heading: 'Samouczek: co gdzie jest',
        paragraphs: [
          'Nowy profil zaczyna od krótkiej konfiguracji. Na jej końcu przycisk „Zobacz, co gdzie jest” uruchamia oprowadzanie po programie. Możesz też wrócić do niego później: Pomoc → „Uruchom samouczek” albo Ustawienia → O programie.',
          'Samouczek ma cztery części: okno programu, zakładki, najważniejsze czynności i ustawienie programu pod siebie. Zaczynasz od dowolnej z nich i w każdej chwili możesz zakończyć. Samouczek tylko pokazuje miejsca na ekranie. Niczego nie dodaje i nie zmienia w Twoich danych.'
        ]
      },
      {
        heading: 'Zalecana kolejność',
        bullets: [
          'Utwórz profil i zabezpiecz go hasłem, jeżeli z komputera korzysta więcej osób.',
          'Dodaj konta bankowe i brokerskie wraz z ich walutami.',
          'Zaimportuj historię transakcji oraz operacje brokera.',
          'Sprawdź transakcje bez kategorii i skonfiguruj reguły automatycznej kategoryzacji.',
          'Dodaj obligacje, lokaty, cele, aktywa własne i zobowiązania, których nie ma w importach.'
        ]
      },
      {
        heading: 'Po pierwszym imporcie',
        paragraphs: [
          'Zweryfikuj saldo, datę ostatniego importu oraz liczbę nierozpoznanych operacji. Przed większymi zmianami kategorii lub ponownym importem warto utworzyć lokalną kopię bazy.'
        ]
      },
      {
        heading: 'Ustaw program pod siebie',
        bullets: [
          'Wygląd — jasny albo ciemny motyw przełączysz ikoną w prawym górnym rogu. Menu zwiniesz do samych ikon podwójną strzałką na jego dole.',
          'Dashboard — przycisk „Dostosuj” włącza i wyłącza kafle. Wyłączenie kafla niczego nie usuwa.',
          'Konta — w Ustawieniach → Konta zmienisz nazwę, właściciela i bank, z którego wczytujesz pliki, a nieużywane konto wyłączysz.',
          'Domownicy — w Ustawieniach → Domownicy dodasz osoby, którym potem przypiszesz konta.',
          'Kategorie — w Ustawieniach → Kategorie dodasz własne kategorie, wyłączysz zbędne i ustawisz reguły, które przypisują je same.',
          'Preferencje — w Ustawieniach → Preferencje wybierzesz pobieranie cen przy starcie, okres danych na Dashboardzie i to, o czym przypomina Centrum uwagi.',
          'Kopie — w Ustawieniach → Backup i dane ustawisz kopię co tydzień albo co miesiąc i zasadę usuwania starych kopii.',
          'Tabele — przycisk „Kolumny” nad transakcjami wybiera, które kolumny widać.'
        ]
      }
    ]
  },
  {
    id: 'dashboard',
    category: 'Dashboard',
    title: 'Dashboard i Centrum uwagi',
    summary: 'Najważniejsze wartości majątku, cashflow, alokacja aktywów i sprawy wymagające reakcji.',
    keywords: ['dashboard', 'centrum uwagi', 'majątek netto', 'cashflow', 'udział klas', 'alerty'],
    sections: [
      {
        heading: 'Co pokazuje dashboard',
        bullets: [
          'Majątek netto (po odjęciu długów), wolne środki, portfel inwestycyjny, obligacje, lokaty i cashflow miesiąca.',
          'Strukturę wydatków, przepływy finansowe oraz udział klas aktywów.',
          'Niezrealizowany wynik inwestycji i oszczędności oraz wartość aktywów własnych.'
        ]
      },
      {
        heading: 'Własny układ kafli',
        paragraphs: ['Przycisk Dostosuj w nagłówku Dashboardu pozwala wyłączyć kafle, których nie chcesz widzieć — np. Budżety tego miesiąca albo Strukturę wydatków. Ustawienie zapisuje się w profilu i możesz je w każdej chwili przywrócić.']
      },
      {
        heading: 'Centrum uwagi',
        paragraphs: [
          'Centrum uwagi zbiera zdarzenia, które mogą wymagać działania: błędne lub brakujące tickery, duże zmiany kursów, zbyt duży udział jednej spółki, terminy lokat i obligacji, płatności cykliczne oraz kończące się zobowiązania.',
          'Pozycję możesz otworzyć, aby przejść do właściwego modułu, albo pominąć, jeśli nie jest już istotna.'
        ]
      }
    ]
  },
  {
    id: 'konta-transakcje',
    category: 'Konta i transakcje',
    title: 'Konta i transakcje',
    summary: 'Dodawanie kont, import operacji, filtrowanie historii i poprawianie jakości danych.',
    keywords: ['konto bankowe', 'transakcje', 'import', 'saldo', 'odbiorca', 'nadawca'],
    sections: [
      {
        heading: 'Praca z kontami',
        bullets: [
          'Dodawaj osobne konta dla różnych banków, walut i zastosowań.',
          'Po wybraniu konta sprawdzaj saldo. Datę ostatniego importu zobaczysz po otwarciu formularza nowej transakcji lub importu.',
          'Widok wszystkich kont służy do łącznego przeglądania historii.'
        ]
      },
      {
        heading: 'Import i tabela transakcji',
        paragraphs: [
          'Import rozpoznaje format pliku, a przed zapisaniem pozwala sprawdzić mapowanie pól. W tabeli możesz filtrować, sortować, zmieniać liczbę wierszy i widoczne kolumny.',
          'Wpisz nazwę własnego parsera i wybierz Zapisz parser, aby zachować mapowanie bez importowania transakcji. Zapisane parsery wybierasz osobno dla każdego konta. Ponowny zapis pod tą samą nazwą aktualizuje mapowanie. CSV zapisany jako jedna cytowana kolumna jest najpierw rozdzielany na pola.',
          'Suma przy tabeli dotyczy rekordów na aktualnej stronie, a nie całego konta. Transakcje bez odbiorcy, nadawcy lub kategorii warto uzupełnić, ponieważ wpływają na raporty i budżety.',
          'Kliknij Zaznacz kilka obok eksportu, zaznacz transakcje i wybierz wspólną kategorię. Przed zatwierdzeniem sprawdź liczbę zaznaczonych operacji. Zmiana kategorii nie tworzy automatycznie reguły na przyszłość.',
          'W Ustawieniach → Konta możesz wybrać domyślny parser importu, widoczność konta w modułach oraz limit karty kredytowej. Dla karty kafelek Do spłaty przedstawia zadłużenie, a dostępny limit nie jest Twoim majątkiem.'
        ]
      }
    ]
  },
  {
    id: 'portfel-inwestycyjny',
    category: 'Portfel Inwestycyjny',
    title: 'Portfel Inwestycyjny',
    summary: 'Pozycje otwarte i zamknięte, konta brokerskie, ceny rynkowe oraz wynik portfela.',
    keywords: ['portfel', 'broker', 'pozycje', 'zysk', 'strata', 'ticker', 'kurs'],
    sections: [
      {
        heading: 'Pozycje i wynik',
        bullets: [
          'Pozycje otwarte pokazują ilość, średnią cenę zakupu, aktualny kurs, wartość oraz niezrealizowany wynik.',
          'Pozycje zamknięte prezentują zrealizowany wynik wyłącznie z transakcji kupna i sprzedaży.',
          'Operacje gotówkowe brokera obejmują między innymi wpłaty, wypłaty, dywidendy, podatki i opłaty.'
        ]
      },
      {
        heading: 'Ceny i tickery',
        paragraphs: [
          'Przy instrumencie możesz wskazać dostawcę notowań i jego symbol. Ma to znaczenie, gdy ten sam skrót oznacza różne spółki na różnych rynkach.',
          'Po odświeżeniu cen sprawdź komunikat o nierozpoznanych tickerach. Brak kursu powoduje, że wartość pozycji i wynik portfela mogą być niepełne.'
        ]
      }
    ]
  },
  {
    id: 'oszczedzanie',
    category: 'Oszczędzanie',
    title: 'Obligacje i lokaty bankowe',
    summary: 'Ewidencja oszczędności, naliczanie odsetek, podatek oraz terminy zapadalności.',
    keywords: ['obligacje', 'lokaty', 'odsetki', 'podatek belki', 'wykup', 'zapadalność'],
    sections: [
      {
        heading: 'Obligacje',
        paragraphs: [
          'Dodaj serię, typ, liczbę sztuk, datę zakupu, oprocentowanie i marżę właściwą dla danego rodzaju obligacji. Aplikacja pokazuje bieżącą wartość, naliczone odsetki i termin wykupu.',
          'Przy wcześniejszym zakończeniu uwzględniana jest opłata za wykup, jeżeli dotyczy danej emisji.',
          'Oprocentowanie kolejnych okresów pochodzi z pliku Ministerstwa Finansów na dane.gov.pl. Przycisk Odśwież % obligacji pobiera je ponownie. Gdy stawki na dany okres jeszcze nie ogłoszono, program liczy według ostatniej znanej.',
          'ROR i DOR wypłacają odsetki co miesiąc, a COI co rok, dlatego ich wartość obejmuje tylko odsetki bieżącego okresu. Wcześniejsze odsetki są już na Twoim koncie; ich sumę zobaczysz po najechaniu na kolumnę odsetek. Kwoty odsetek od obligacji są przed podatkiem.'
        ]
      },
      {
        heading: 'Lokaty',
        paragraphs: [
          'Dla lokaty określ kapitał, oprocentowanie, okres i sposób kapitalizacji. Wartość końcowa uwzględnia podatek od zysków kapitałowych.',
          'Dzisiejsza wartość oszczędności liczy tylko odsetki narosłe do dziś. Pełna kwota pojawia się dopiero w dniu zakończenia lokaty; do tego czasu widać ją jako zysk na koniec okresu.',
          'Zakończona lokata oczekuje na wypłatę. Wybierz Wypłać i podaj konto docelowe, datę oraz faktycznie otrzymaną kwotę po podatku. Możesz zamiast tego wskazać przelew już zapisany w historii — aplikacja go połączy, a nie utworzy drugiego.',
          'Lokaty można wypłacać częściami. Po częściowej wypłacie pozostała wartość nadal jest oszczędnościami. Zaznacz końcowe rozliczenie tylko wtedy, gdy nic więcej nie pozostaje do wypłaty. Zakończenie okresu lokaty nie oznacza jeszcze wypłacenia pieniędzy.',
          'Ta sama funkcja dotyczy wykupionych lub zakończonych obligacji i innych oszczędności. Produkty wypłacone zostają w historii, ale nie są liczone drugi raz w majątku. Wcześniejszy zapis wypłaty może zostać połączony z importem bankowym po zgodnym koncie, kwocie, walucie, dacie i opisie. Jeśli bank użył ogólnego opisu, kliknij Wypłacona i wybierz właściwy przelew ręcznie.',
          'Podsumowanie tabeli pozwala szybko porównać łączny kapitał, wartość i wynik aktywnych pozycji.'
        ]
      }
    ]
  },
  {
    id: 'raporty',
    category: 'Raporty',
    title: 'Raporty finansowe i inwestycyjne',
    summary: 'Analiza wydatków, przepływów, portfela, dywidend i zamkniętych inwestycji.',
    keywords: ['raporty', 'wykres', 'zakres analizy', 'dywidendy', 'eksport', 'csv', 'excel'],
    sections: [
      {
        heading: 'Zakres analizy',
        paragraphs: [
          'Najpierw wybierz konto, daty i sposób grupowania danych. Wspólny zakres wpływa na powiązane kafelki, wykresy i tabele w danej części raportu.',
          'Grupowanie dzienne, tygodniowe, miesięczne lub roczne ułatwia analizę danych o różnej długości.'
        ]
      },
      {
        heading: 'Eksport',
        paragraphs: [
          'Dostępne zestawienia możesz eksportować do CSV lub Excela. W zależności od modułu eksport może zawierać samo podsumowanie albo pełne dane źródłowe, na przykład kategorie wraz z przypisanymi transakcjami.'
        ]
      }
    ]
  },
  {
    id: 'plan-finansowy-majatek',
    category: 'Plan finansowy i majątek',
    title: 'Budżety, cele i majątek',
    summary: 'Planowanie limitów, monitorowanie celów oraz pełna ewidencja aktywów i zobowiązań.',
    keywords: ['budżet', 'cel', 'majątek', 'aktywa', 'zobowiązania', 'limit roczny'],
    sections: [
      {
        heading: 'Budżety i cele',
        paragraphs: [
          'Budżet możesz określić miesięcznie albo jako limit na cały rok dla wybranej kategorii. Wykonanie budżetu jest liczone na podstawie przypisanych transakcji.',
          'Cele finansowe pomagają śledzić między innymi poduszkę bezpieczeństwa, oszczędzanie, spłatę zadłużenia i limit inwestycyjny.'
        ]
      },
      {
        heading: 'Majątek',
        paragraphs: [
          'Dodaj aktywa, których nie ma na kontach lub w portfelu, na przykład nieruchomości, metale, gotówkę poza bankiem lub prywatne pożyczki. Zobowiązania pomniejszają majątek netto.',
          'Wykres majątku w czasie ułatwia ocenę długoterminowej zmiany wartości netto.'
        ]
      }
    ]
  },
  {
    id: 'kredyty',
    category: 'Kredyty',
    title: 'Kredyty — harmonogram, nadpłaty i symulator',
    summary: 'Wpisz kredyt z umowy, dodawaj nadpłaty i zmiany oprocentowania, sprawdź, ile oszczędzasz.',
    keywords: ['kredyt', 'hipoteka', 'rata', 'harmonogram', 'nadpłata', 'WIBOR', 'WIRON', 'wakacje kredytowe', 'raty malejące', 'annuitet', 'skrócenie okresu'],
    sections: [
      { heading: 'Dodanie kredytu', paragraphs: ['Kredyty → Dodaj kredyt. Wpisz kwotę z umowy, liczbę rat, oprocentowanie (marża + stawka referencyjna albo stała stopa), rodzaj rat i datę pierwszej raty. Okno od razu pokazuje pierwszą ratę i łączne odsetki. Kredyt możesz powiązać z istniejącym zobowiązaniem z Majątku — wtedy aplikacja będzie je aktualizować zamiast tworzyć nowe.'] },
      { heading: 'Nadpłaty i zdarzenia', bullets: [
        'Nadpłata jednorazowa albo co miesiąc (z datą końca lub bez). Wybierz efekt: skrócenie okresu (ta sama rata, mniej odsetek) albo niższa rata (ten sam okres).',
        'Prowizja banku za nadpłatę w % — przy oprocentowaniu zmiennym bank może ją pobierać tylko przez pierwsze 3 lata.',
        'Zmiana oprocentowania działa od najbliższej raty w dniu zmiany lub później; rata równa jest przeliczana.',
        'Wakacje kredytowe przesuwają ratę na koniec kredytu.',
        'Saldo z banku nadpisuje wyliczenie, gdy bank liczy inaczej (np. dni rzeczywiste).'
      ] },
      { heading: 'Jak liczymy', paragraphs: ['Odsetki to 1/12 stopy rocznej od salda po poprzedniej racie, zaokrąglone do grosza. Ostatnia rata domyka zaokrąglenia. Banki liczące dni rzeczywiste mogą różnić się o kilka złotych — wtedy dodaj saldo z banku.'] },
      { heading: 'Powiązania z innymi modułami', paragraphs: ['Saldo, najbliższa rata, termin i bieżące oprocentowanie trafiają do zobowiązania w Majątku, a więc do wartości netto i przypomnień o terminach. Spłacony kredyt ukrywa zobowiązanie.'] },
      { heading: 'Symulator', paragraphs: ['„Symulator nadpłaty” liczy efekt dodatkowej nadpłaty bez zapisywania jej. Sekcja „Nadpłacać czy inwestować?” porównuje oprocentowanie kredytu z zyskiem, jaki inwestycja musiałaby dać po podatku — na zwykłym rachunku i na IKE/IKZE/OKI.'] }
    ]
  },
  {
    id: 'planer',
    category: 'Planer',
    title: 'Płatności cykliczne i notatki',
    summary: 'Terminy miesięczne i roczne, przypomnienia, notatki oraz czasowe wyłączanie płatności.',
    keywords: ['planer', 'płatność cykliczna', 'subskrypcja', 'czynsz', 'notatka', 'termin'],
    sections: [
      {
        heading: 'Płatności cykliczne',
        paragraphs: [
          'Dla płatności miesięcznej wybierz dzień miesiąca. Dla płatności rocznej podaj miesiąc i dzień. Możesz również wskazać konto, kategorię, kwotę, link i własną notatkę.',
          'Nieaktywna płatność pozostaje w planerze, ale nie generuje bieżących przypomnień. Możesz ją później wznowić.',
          'Akcje w wierszu to ikony (najedź, by zobaczyć opis): otwórz link, wyłącz lub wznów, edytuj, usuń.'
        ]
      },
      {
        heading: 'Notatki',
        paragraphs: [
          'Notatki służą do przechowywania dodatkowych informacji finansowych, które nie są transakcją ani płatnością cykliczną.'
        ]
      }
    ]
  },
  {
    id: 'kategorie-reguly',
    category: 'Ustawienia',
    title: 'Kategorie i reguły kategoryzacji',
    summary: 'Porządkowanie kategorii oraz automatyczne przypisywanie nowych i istniejących transakcji.',
    keywords: ['kategoria', 'reguła', 'regex', 'wzorzec', 'odbiorca', 'tytuł', 'opis'],
    sections: [
      {
        heading: 'Kategorie',
        paragraphs: [
          'Kategorie dzielą się na wydatki, wpływy i transfery. Wyłączenie kategorii ukrywa ją przy nowych przypisaniach, ale nie usuwa jej z historycznych transakcji.',
          'Kategorie i reguły można ustawić alfabetycznie albo ręcznie. Kolejność wyświetlania reguł nie zmienia ich priorytetu dopasowania; pierwszeństwo ustawiaj osobno.'
        ]
      },
      {
        heading: 'Reguły',
        paragraphs: [
          'Reguła może sprawdzać odbiorcę lub nadawcę, tytuł lub opis, oba pola albo typ operacji. Dopasowanie może oznaczać zawieranie tekstu, początek tekstu, dokładną zgodność albo wyrażenie regularne.',
          'Regex to zaawansowany wzorzec tekstowy. Używaj go tylko wtedy, gdy prostsze dopasowanie nie wystarcza. Zbyt szeroka reguła może błędnie przypisać wiele różnych operacji.'
        ]
      },
      {
        heading: 'Lokalny asystent',
        paragraphs: [
          'Asystent grupuje podobne transakcje bez kategorii i porównuje je z wcześniej zaakceptowanymi przypisaniami. Pokazuje propozycję, poziom pewności oraz przykładowe operacje. Dane są analizowane wyłącznie na komputerze.',
          'Przed zatwierdzeniem możesz zmienić kategorię i proponowany wzorzec oraz zdecydować, czy zapamiętać regułę na przyszłość. Wybierz liczbę propozycji na stronie, aby przeglądać je małymi partiami.'
        ]
      }
    ]
  },
  {
    id: 'ustawienia-dane',
    category: 'Ustawienia',
    title: 'Profile, bezpieczeństwo i kopie danych',
    summary: 'Zarządzanie profilami, preferencjami, hasłem oraz kopiami lokalnej bazy.',
    keywords: ['ustawienia', 'profil', 'hasło', 'backup', 'kopia', 'tbbackup', 'reset'],
    sections: [
      {
        heading: 'Profile i preferencje',
        paragraphs: [
          'Każdy profil ma własne dane, preferencje, budżety i ustawienia. Nowy profil zaczyna od krótkiej konfiguracji i samouczka. Samouczek uruchomisz ponownie w dziale O programie albo w Pomocy.',
          'Preferencje Centrum uwagi pozwalają wybrać rodzaje zdarzeń widocznych na dashboardzie. Możesz tam również wyłączyć automatyczne odświeżanie danych przy uruchomieniu.'
        ]
      },
      {
        heading: 'Kopie i przenoszenie danych',
        paragraphs: [
          'Automatyczne kopie lokalne służą do codziennego zabezpieczenia danych. Do przeniesienia profilu na inny komputer użyj eksportu .tbbackup zabezpieczonego hasłem.',
          'Kopia .tbbackup przenosi dane i ustawienia zapisane w bazie aktywnego profilu. Nie przenosi listy i nazw pozostałych profili, harmonogramu kopii ani układu interfejsu zapisanego na danym komputerze. Hasło eksportu będzie potrzebne do jej otwarcia.',
          'Eksport obejmuje zapisy zakończone przed utworzeniem migawki, także te wykonane podczas wyboru pliku. Import sprawdza kopię przed zamknięciem bieżącej bazy i nie zmienia kluczy innych profili. Po przywróceniu aplikacja uruchamia się ponownie.',
          'Przed aktualizacją struktury istniejącej bazy powstaje zaszyfrowana kopia obok jej pliku (nazwa zawiera „przed-aktualizacja”). Starszy program nie otworzy bazy wymagającej nowszej wersji — nie usuwaj wtedy plików danych.',
          'Przed przywróceniem kopii aplikacja tworzy awaryjną kopię bieżącej bazy. Reset usuwa dane zgodnie z wybranym zakresem i nie zastępuje zwykłego porządkowania kont lub kategorii.',
          'Cofanie operacji: przed importem (wyciąg, XTB, transakcje brokera, kategorie i reguły), wyczyszczeniem konta, resetem danych i „Zacznij od nowa” w Podatkach aplikacja zapisuje kopię bazy. Przycisk ze strzałką w górnym pasku cofa ostatnią z nich — przywraca stan sprzed operacji (razem z późniejszymi zmianami) i uruchamia aplikację ponownie. Bieżący stan trafia do kopii „przed przywróceniem”. Pamiętamy 3 ostatnie operacje.',
          'Usuwanie starych kopii: w Ustawieniach → Backup i dane wybierz zasadę — nie usuwaj, zostaw N najnowszych albo usuwaj starsze niż X dni. Aplikacja pokazuje, ile kopii i megabajtów zostanie usuniętych, i pyta o potwierdzenie. Potem sprząta przy każdym uruchomieniu i po kopii cyklicznej. Najnowsza kopia i kopia demonstracyjna zostają zawsze; pliki .tbbackup zapisane poza folderem aplikacji nie są ruszane.'
        ]
      }
    ]
  },
  {
    id: 'tickery-i-dostawcy',
    category: 'Portfel Inwestycyjny',
    title: 'Tickery i źródła notowań',
    summary: 'Jak wybrać właściwy symbol, naprawić błędny ticker i świadomie korzystać z Yahoo Finance, Stooq oraz BiznesRadar.',
    keywords: ['ticker', 'symbol', 'dostawca', 'yahoo', 'stooq', 'biznesradar', 'błędny ticker', 'brak ceny', '404', 'provider symbol', 'źródło notowań'],
    sections: [
      {
        heading: 'Ticker w aplikacji a symbol dostawcy',
        paragraphs: [
          'Ticker w aplikacji identyfikuje instrument w portfelu. Symbol dostawcy jest nazwą używaną przez konkretny serwis z notowaniami. Te wartości mogą być różne.',
          'Przykładowo polska spółka może być zapisana w aplikacji jako CDR.PL, podczas gdy Yahoo Finance używa CDR.WA. Nie zmieniaj tickera w aplikacji, jeżeli wystarczy poprawić pole „Symbol w wybranym źródle”.'
        ]
      },
      {
        heading: 'Dostępne źródła',
        bullets: [
          'Automatycznie — aplikacja próbuje kolejno BiznesRadar, Yahoo Finance i Stooq, dopóki nie znajdzie poprawnego notowania.',
          'Yahoo Finance — obsługuje wiele rynków i jest domyślnym źródłem dla spółek i ETF-ów spoza GPW.',
          'Stooq — przydatny do notowań instrumentów z Polski i części rynków zagranicznych. Symbol amerykański może wymagać końcówki .US.',
          'BiznesRadar — przydatny przede wszystkim dla spółek notowanych na GPW. Czasami oczekuje pełnej nazwy symbolu używanej w adresie strony, a nie krótkiego kodu z innego serwisu.',
          'Cena ręczna — aplikacja nie pobiera wtedy notowania z internetu. Wybierz tę opcję tylko wtedy, gdy świadomie uzupełniasz wartość poza automatycznym odświeżaniem.'
        ]
      },
      {
        heading: 'Jak naprawić błędny ticker',
        bullets: [
          'Otwórz Portfel Inwestycyjny → Pozycje i wybierz ikonę edycji przy instrumencie.',
          'Sprawdź, czy nazwa spółki odpowiada instrumentowi, który rzeczywiście posiadasz. Krótkie symbole mogą oznaczać inne spółki na różnych giełdach.',
          'Wybierz konkretne źródło notowań zamiast opcji automatycznej.',
          'Wpisz symbol dokładnie w formacie danego dostawcy i zapisz zmiany.',
          'Kliknij „Odśwież ceny z rynku” i sprawdź komunikat przy tabeli.'
        ]
      },
      {
        heading: 'Typowe przykłady',
        bullets: [
          'Spółki z GPW w Yahoo Finance zwykle korzystają z końcówki .WA, np. CDR.WA.',
          'Spółki z USA w Yahoo Finance zwykle nie mają końcówki, np. NVDA. W Stooq mogą występować jako NVDA.US.',
          'Ten sam krótki symbol może w innym serwisie oznaczać inną spółkę. W BiznesRadar użyj symbolu z adresu strony właściwej spółki, np. CD-PROJEKT.',
          'Jeżeli dostawca pokazuje prawidłowy kurs, ale aplikacja inną spółkę, nie kontynuuj odświeżania. Najpierw popraw źródło i symbol dostawcy.'
        ]
      },
      {
        heading: 'Gdy ceny nadal nie ma',
        paragraphs: [
          'Sprawdź połączenie z internetem, poprawność rynku i waluty oraz komunikat po odświeżeniu. Dostawca może chwilowo nie odpowiadać albo nie udostępniać danego instrumentu.',
          'Brak aktualnej ceny powoduje niepełną wartość portfela, wynik i alerty. Aplikacja nie powinna automatycznie zastępować nierozpoznanego instrumentu spółką o takim samym skrócie z innego rynku.'
        ]
      }
    ]
  },
  {
    id: 'jakosc-danych-i-naprawa',
    category: 'Ustawienia',
    title: 'Jakość danych i rozwiązywanie problemów',
    summary: 'Jak znaleźć dane wpływające na niepełne salda, raporty, kategorie oraz wycenę portfela.',
    keywords: ['jakość danych', 'naprawa', 'duplikaty', 'brak kategorii', 'brak odbiorcy', 'saldo', 'niepełny raport', 'problem'],
    sections: [
      {
        heading: 'Od czego zacząć',
        paragraphs: [
          'Otwórz Ustawienia → Jakość danych. Raport wskazuje między innymi transakcje bez kategorii lub kontrahenta, możliwe duplikaty oraz instrumenty bez poprawnej ceny.',
          'Naprawiaj najpierw problemy wpływające na saldo i wartość majątku, następnie tickery, a na końcu kategorie i opisy używane w raportach.'
        ]
      },
      {
        heading: 'Transakcje i importy',
        bullets: [
          'Porównaj datę ostatniego importu z zakresem pliku bankowego.',
          'Przed ponownym importem sprawdź możliwe duplikaty. Zaakceptowaną grupę można oznaczyć jako świadomie powtórzoną.',
          'Transakcje bez kategorii nie trafiają poprawnie do budżetów i części wykresów.',
          'Brak odbiorcy lub nadawcy można uzupełnić w szczegółach transakcji. Pole to pomaga również budować dokładniejsze reguły.',
          'Przelewy między własnymi kontami oznaczaj jako transfer wewnętrzny, aby nie zawyżały przychodów i wydatków.',
          'Import brokera bez tickera lub kupna/sprzedaży: w sekcji Automatyczne uzupełnianie ustaw operację ze znaku kwoty (np. ujemna = kupno), dodaj reguły rachunku (np. tekst „Orlen” → ticker PKN, „KUPNO” → kupno) i zostaw dopasowanie do instrumentów po ISIN lub nazwie. Reguły zapisują się z mapowaniem rachunku, a uzupełnione pola mają w podglądzie ikonę różdżki.',
          'Kolumna kupno/sprzedaż w imporcie brokera: po wskazaniu kolumny przypisz, co oznacza każda wartość (np. + = kupno, − = sprzedaż; obejmuje też liczby dodatnie i ujemne). Ticker wpiszesz dla wszystkich wierszy bez tickera nad podglądem albo w kolumnie Ticker dla pojedynczego wiersza; przycisk +N ustawia go też dla wierszy o tej samej nazwie. Tickery z wierszy dotyczą tylko tego pliku.',
          'Dezaktywowane konta są ukryte w kaflach — pokażesz je przyciskiem Pokaż nieaktywne w prawym górnym rogu zakładki.',
          'Konto możesz przypisać osobie z gospodarstwa (Ustawienia → Konta → Właściciel; osoby dodajesz w Ustawieniach → Domownicy). W Raportach filtr Właściciel pokazuje tylko jej konta.'
        ]
      },
      {
        heading: 'Gdy raport wygląda nieprawidłowo',
        bullets: [
          'Sprawdź konto, zakres dat i sposób grupowania w sekcji „Filtry raportów”.',
          'Zweryfikuj kategorie ukryte w wykresach oraz transakcje bez kategorii.',
          'W raportach inwestycyjnych sprawdź źródła cen, waluty kont i kompletność wpłat, wypłat, kupna oraz sprzedaży.',
          'Jeżeli problem pojawił się po imporcie, nie resetuj całej aplikacji. Najpierw utwórz kopię i wyczyść wyłącznie dane właściwego konta.'
        ]
      },
      {
        heading: 'Bezpieczna kolejność naprawy',
        bullets: [
          'Utwórz lokalną kopię aktywnego profilu.',
          'Popraw pojedynczy problem i odśwież odpowiedni raport.',
          'Sprawdź wynik przed zastosowaniem reguły do wielu transakcji.',
          'Resetu używaj tylko wtedy, gdy świadomie chcesz usunąć większy zakres danych.'
        ]
      }
    ]
  },
  {
    id: 'mapa-funkcji',
    category: 'Start',
    title: 'Mapa wszystkich funkcji',
    summary: 'Skrócony przewodnik po ekranach aplikacji i miejscach, w których znajdują się najważniejsze operacje.',
    keywords: ['wszystkie funkcje', 'mapa aplikacji', 'gdzie znajdę', 'moduły', 'funkcjonalności', 'ustawienia'],
    sections: [
      {
        heading: 'Codzienne finanse',
        bullets: [
          'Dashboard — majątek netto, wolne środki, inwestycje, oszczędności, cashflow, wydatki, udział klas aktywów i Centrum uwagi.',
          'Konta i transakcje — konta bankowe, ręczne operacje, import, eksport widocznych lub wszystkich transakcji, filtry, kolumny i szybkie poprawianie kategorii.',
          'Raporty → Konta i transakcje — przepływy, wydatki według kategorii, filtrowanie okresu oraz eksport kategorii razem z transakcjami.',
          'Planer — miesięczne i roczne płatności cykliczne, terminy, linki, notatki, wyłączanie i wznawianie wpisów.'
        ]
      },
      {
        heading: 'Inwestycje i oszczędzanie',
        bullets: [
          'Portfel Inwestycyjny — konta brokerskie, import brokera, transakcje i operacje gotówkowe, pozycje otwarte i zamknięte, partie zakupowe, ceny, tickery oraz wykres udziału spółek.',
          'Oszczędzanie — obligacje, harmonogram oprocentowania, wykup i opłaty oraz lokaty z kapitalizacją, podatkiem i podsumowaniami tabel.',
          'Raporty → Oszczędzanie i portfel — wartość portfela w czasie, wpłaty netto, wynik otwartych i zamkniętych pozycji, dywidendy oraz alokacja.'
        ]
      },
      {
        heading: 'Plan i majątek',
        bullets: [
          'Budżety — limity miesięczne lub roczne dla kategorii oraz kontrola wykonania.',
          'Cele finansowe — kwota docelowa, postęp i termin realizacji.',
          'Majątek — aktywa własne poza kontami i portfelem, zobowiązania oraz historia wartości netto.',
          'Podatki i finansowanie — przegląd roku, rozliczenie PIT w sześciu krokach, limity IKE i IKZE oraz symulacje.',
          'Kredyty — harmonogram, nadpłaty i symulator odsetek.',
          'Udział klas — bieżąca alokacja i własne cele udziału.'
        ]
      },
      {
        heading: 'Ustawienia',
        bullets: [
          'Profile — osobne bazy danych, zmiana profilu i nazwy oraz hasło aktywnego profilu.',
          'Domownicy — osoby, którym przypisujesz konta i rozliczenia.',
          'Jakość danych — brakujące kategorie, kontrahenci, duplikaty i błędne tickery.',
          'Konta — tworzenie, edycja, wyłączanie, wznawianie, czyszczenie danych i usuwanie kont.',
          'Kategorie i reguły — kategorie, widoczność w raportach, import i eksport, reguły tekstowe oraz lokalny asystent kategoryzacji.',
          'Preferencje — automatyczne odświeżanie, zakres dashboardu, próg koncentracji portfela i zawartość Centrum uwagi.',
          'Backup i dane — kopie ręczne i cykliczne, przywracanie, przenośny plik .tbbackup oraz zmiana lokalizacji danych.',
          'Reset — kontrolowane usuwanie danych aktywnego profilu.',
          'O programie — wersja programu, autor i ponowne uruchomienie samouczka.',
          'Motyw i Ustawienia mają ikony w prawym górnym rogu. Znajdziesz je też, razem ze zmianą profilu, w menu trzech kropek przy nazwie profilu na dole panelu bocznego.'
        ]
      },
      {
        heading: 'Szybkie poruszanie się',
        bullets: [
          'Szybkie przejście (Ctrl+K) — wpisz nazwę ekranu albo działu ustawień i otwórz go od razu.',
          'Alt+1 do Alt+9 — kolejne zakładki z menu.',
          'Strzałka w tył w górnym pasku — cofa ostatnią większą operację, np. import, wyczyszczenie konta lub reset. Pojawia się dopiero po takiej operacji.',
          'Samouczek — Pomoc → „Uruchom samouczek”. Pokazuje na ekranie, co gdzie jest.'
        ]
      },
      {
        heading: 'Eksport, pomoc i bezpieczeństwo',
        paragraphs: [
          'Eksport jest dostępny przy tabelach, w których dane mogą być potrzebne poza aplikacją. Zależnie od ekranu możesz wybrać podsumowanie albo pełny zakres danych oraz format CSV lub Excel.',
          'Pomoc działa lokalnie i można ją przeszukiwać bez połączenia z internetem. Przed importem dużej liczby danych, zmianą reguł albo przywróceniem kopii zawsze warto utworzyć bieżący backup.'
        ]
      }
    ]
  },
  {
    id: 'porownanie-wartosci-portfela', category: 'Portfel Inwestycyjny',
    title: 'Wpłaty, wartość portfela i zysk — dlaczego są różne?',
    summary: 'Jak porównać kafle i Udział klas bez podwójnego dodawania zysku.',
    keywords: ['wpłaty netto', 'wolna gotówka', 'suma', 'koszt zakupu', 'niezgodne wartości'],
    sections: [{ heading: 'Trzy różne miary', bullets: [
      'Wpłaty netto to wpłaty na konto brokerskie pomniejszone o wypłaty. Nie są kosztem zakupu aktualnie posiadanych akcji.',
      'Aktualna wartość portfela w zakładce i na dashboardzie to wartość rynkowa otwartych pozycji plus wolna gotówka brokera. Nie dodawaj ponownie niezrealizowanego zysku — jest już częścią wartości rynkowej i pojawia się pod sumą. Osobny kafel gotówki pokazuje część tej sumy, nie dodatkowy majątek.',
      'Przełączanie tabeli na Otwarte, Zamknięte lub Wszystkie nie zmienia bieżącego podsumowania na górze. Do porównania z dashboardem wybierz wszystkie konta i tę samą chwilę odświeżenia; dashboard podaje kwoty w PLN.',
      'Niezrealizowany zysk to różnica między bieżącą wartością otwartych pozycji a ich kosztem. Łączny wynik względem wpłat może dodatkowo obejmować zamknięte inwestycje, dywidendy, opłaty i zmianę kursów walut.'
    ] }, { heading: 'Co sprawdzić, gdy liczby nie pasują', bullets: [
      'Porównuj to samo konto, walutę, zakres dat i moment odświeżenia danych.',
      'Sprawdź brakujące ceny, kursy walut oraz kompletność importów kupna, sprzedaży i operacji gotówkowych.',
      'Po rozwinięciu spółki widoczne są pozostałe otwarte części zakupów. Pierwotna liczba kupionych akcji może być większa po częściowej sprzedaży.',
      'Ponowny import tego samego raportu nie powinien zwiększać salda. Przed testowaniem innego pliku zrób kopię; nie dodawaj ręcznej wpłaty tylko po to, aby wyrównać saldo.'
    ] }]
  },
  {
    id: 'inne-oszczednosci', category: 'Oszczędzanie', title: 'Inne oszczędności i nieregularne wpłaty',
    summary: 'Produkty z dopłatami własnymi lub od pracodawcy oraz historia ich rozliczenia.',
    keywords: ['inne oszczędności', 'pracodawca', 'dopłaty', 'wpłaty', 'wypłaty'],
    sections: [{ heading: 'Wpłaty i odsetki', paragraphs: [
      'Dodaj produkt do właściwego konta, następnie zapisuj kolejne wpłaty z datą, walutą i źródłem. Każda wpłata nalicza odsetki od własnej daty, a nie od początku istnienia produktu.',
      'W jednej tabeli porównasz kapitał, odsetki i wartość produktów. Rozwiń produkt, aby zobaczyć historię wpłat. Wypłacony produkt zachowuje historię, ale nie zwiększa już oszczędności.',
      'Usunięcie produktu usuwa również jego historię. Przed usunięciem utwórz kopię danych.'
    ] }]
  },
  {
    id: 'bezpieczne-korzystanie', category: 'Ustawienia', title: 'Bezpieczeństwo, internet i kopie danych',
    summary: 'Co chroni hasło, jakie dane pobieramy z internetu i jak przygotować testy bez ryzyka.',
    keywords: ['bezpieczeństwo', 'internet', 'hasło', 'backup', 'prywatność', 'demo'],
    sections: [{ heading: 'Twoje dane', paragraphs: [
      'Historia transakcji jest przechowywana lokalnie. Aktualizacja cen, kursów walut i oprocentowania obligacji wymaga internetu: do dostawców trafiają zapytania o instrumenty. Pomoc i lokalny asystent kategoryzacji nie wysyłają transakcji do modelu AI.',
      'Hasło profilu blokuje dostęp w aplikacji. Szyfrowanie bazy nie chroni przed programem działającym na Twoim odblokowanym koncie Windows. Nie udostępniaj całego katalogu danych ani kluczy razem z bazą.',
      'Do przeniesienia profilu użyj pliku .tbbackup zabezpieczonego silnym hasłem. CSV i Excel z eksportu nie są szyfrowane — przechowuj je tak samo ostrożnie jak wyciągi bankowe.'
    ] }, { heading: 'Przed testami', bullets: [
      'Utwórz kopię aktywnego profilu. Demo i eksperymenty prowadź w osobnym profilu.',
      'Sprawdź odtwarzanie kopii w profilu testowym, zamiast nadpisywać jedyną bazę z prawdziwą historią.',
      'Notowania mogą być opóźnione lub niepełne; przed decyzją sprawdź źródło i datę kursu.'
    ] }]
  }
];
