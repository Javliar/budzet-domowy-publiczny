<p align="center">
  <img src="resources/icon.png" alt="Budżet Domowy" width="120">
</p>
<h1 align="center">Budżet Domowy</h1>
<p align="center">
  Domowe finanse na Twoim komputerze, po polsku
  <br><br>
  <a href="../../releases/latest"><strong>Pobierz na Windows</strong></a>
  <br><br>
  <a href="../../issues">Zgłoś błąd</a> · <a href="../../issues">Zaproponuj funkcję</a> · <a href="https://paypal.me/javliar">Postaw mi kawę (PayPal)</a>
</p>

## O co chodzi

Budżet Domowy pomaga ogarnąć, ile wpływa, ile wypływa i gdzie to wszystko znika. Aplikację zrobiłem dla siebie, bo chciałem mieć konta, inwestycje, lokaty, kredyt i PIT w jednym miejscu; ale w toku twórczości AI - może kogoś zainspiruje.

Program nie łączy się z Twoim bankiem. Pobierasz wyciąg ze strony banku, wrzucasz plik i oglądasz podgląd, zanim cokolwiek się zapisze.

Nie ma konta, chmury ani abonamentu. Dane leżą w zaszyfrowanym pliku u Ciebie na dysku.

![Główny ekran](docs/zrzuty/01-przeglad.png)

Dane na zrzutach są zmyślone. Niestety, oszczędności też.

## Co potrafi

- Czyta wyciągi CSV, TXT i XLSX z PKO BP, Pekao, mBanku, Santandera, BNP Paribas, Citi Handlowego, Revoluta, Nest Banku, VeloBanku, ING i Millennium. Przy innym banku sam wskazujesz, która kolumna to co.
- Podpowiada kategorie na podstawie tego, co wybierałeś wcześniej.
- Liczy inwestycje z raportów XTB i plików od innych brokerów, razem z IKE, IKZE, PPK i OKI.
- Pilnuje budżetów, celów, lokat, obligacji i stałych płatności.
- Rozpisuje kredyt i porównuje, czy lepiej go nadpłacać, czy inwestować.
- Szacuje PIT za 2026 i 2027.

<details>
<summary>Więcej zrzutów</summary>

![Konta i transakcje](docs/zrzuty/02-konta.png)
![Portfel](docs/zrzuty/03-portfel.png)
![Otwarte pozycje](docs/zrzuty/04-pozycje.png)
![Oszczędzanie](docs/zrzuty/05-oszczedzanie.png)
![Raporty](docs/zrzuty/06-raporty.png)
![Budżety i cele](docs/zrzuty/07-plan.png)
![Majątek](docs/zrzuty/08-majatek.png)
![Kredyty](docs/zrzuty/09-kredyty.png)
![Podatki](docs/zrzuty/10-podatki.png)
![Planer](docs/zrzuty/11-planer.png)
![Jasny motyw](docs/zrzuty/12-jasny-motyw.png)
![Samouczek](docs/zrzuty/13-samouczek.png)

</details>

## Dla kogo

Dla kogoś, kto chce wiedzieć, co się dzieje z pieniędzmi, i nie chce w tym celu wysyłać ich historii na czyjś serwer. Trzeba mieć Windows i trochę cierpliwości przy pierwszym imporcie.

## Od czego zacząć

Potrzebny jest Windows 10 lub 11 (64-bit). Pliki nie mają podpisu wydawcy, więc SmartScreen może ostrzegać. Sumy SHA-256 są w `SHA256SUMS.txt` obok instalatora.

Po starcie podajesz nazwę profilu, dodajesz konto (bez numeru rachunku i bez logowania do banku) i wczytujesz wyciąg. Przed zapisem zobaczysz podgląd. Samouczek pokaże, gdzie co jest. Wrócisz do niego z Pomocy.

Jeśli chcesz najpierw tylko się rozejrzeć, załóż pusty profil, wejdź w Ustawienia → Backup i dane → „Utwórz backup demo” i przywróć plik `demo-wizualizacje-domowy-portfel.db`. Uwaga: przywrócenie zastępuje dane bieżącego profilu.

## Gdzie są dane

W `%APPDATA%\budzet-domowy-2`, zaszyfrowane (SQLCipher). Klucz działa tylko na Twoim koncie Windows, więc samo skopiowanie katalogu na inny komputer nie wystarczy. Do przenosin służy kopia `.tbbackup` (Ustawienia → Backup i dane). Odinstalowanie programu nie kasuje danych.

## Co program wysyła do internetu

Program łączy się tylko po to, by pobrać ceny i stawki:

| Dokąd | Co wysyła | Po co |
|---|---|---|
| Yahoo Finance, Stooq, BiznesRadar | symbole Twoich instrumentów, w Stooq także zakres dat | ceny akcji i ETF |
| api.nbp.pl | kod waluty i zakres dat | kursy walut |
| api.dane.gov.pl | zapytanie o plik, bez Twoich danych | oprocentowanie obligacji skarbowych |

Dostawca widzi też adres IP, jak przy zwykłej stronie. Kwoty, transakcje, nazwy kont i dane osób nie są wysyłane. Kategorie i raporty powstają na komputerze. Odświeżanie przy starcie wyłączysz w Ustawieniach → Preferencje. Linki do źródeł, na przykład stron urzędów, otwierają się w przeglądarce dopiero po kliknięciu.

## Czego nie potrafi

- Program jest po polsku i dla polskich przepisów. Instalator powstaje tylko dla Windows.
- To nie jest porada inwestycyjna ani podatkowa. Kwoty podatków są szacunkiem, a program nie wysyła zeznań.
- Kalkulator PIT nie obsługuje między innymi działalności gospodarczej, 50% kosztów autorskich, dochodów zagranicznych, rozliczenia samotnego rodzica i dochodów dzieci. Ulgę na dzieci liczy za cały rok i nie sprawdza wszystkich jej warunków.
- Program nie łączy się z bankami ani brokerami. Dane wprowadzasz z plików albo ręcznie.
- Ceny pochodzą z publicznych stron, które mogą się spóźniać, zmienić układ albo ograniczyć dostęp. Cenę możesz zawsze wpisać ręcznie. Przed użyciem sprawdź warunki tych serwisów.
- Hasło profilu zamyka dostęp w programie, ale nie chroni przed kimś, kto działa na Twoim odblokowanym koncie Windows. Zapomnianego hasła nie da się odzyskać.
- Pliki CSV i Excel z eksportu nie są szyfrowane.

## Kawa

Program jest darmowy. Jeśli dzięki niemu znajdziesz zapomnianą subskrypcję, możesz część oszczędności przeznaczyć na [kawę dla mnie](https://www.paypal.com/paypalme/javliar). Żadnych funkcji to nie odblokowuje, wszystkie są już odblokowane.

## Licencja

[MIT](LICENSE). Możesz używać programu, zmieniać go i rozpowszechniać, także komercyjnie. Zachowaj tylko informację o autorze i treść licencji. Program jest udostępniany bez gwarancji.

Składniki innych autorów mają własne licencje (głównie MIT, ISC, BSD i Apache-2.0). `resources/rcedit-x64.exe` to niezmieniony [rcedit](https://github.com/electron/rcedit) (MIT) z pakietu winCodeSign 2.6.0 projektu electron-builder. Służy tylko do wpisania ikony i wersji podczas budowania instalatora.
