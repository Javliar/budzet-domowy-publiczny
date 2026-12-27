<#
Test instalatora Budżet Domowy na CZYSTYM Windows (Windows Sandbox albo maszyna wirtualna).
Instaluje, uruchamia i odinstalowuje program, więc nie uruchamiaj go na swoim komputerze z prawdziwymi danymi:
skrypt przerywa pracę, gdy znajdzie istniejące dane programu.
Użycie (PowerShell jako administrator):
  .\sprawdz-instalator.ps1 -Release C:\test\release -Wyniki C:\test\wyniki [-Wersja 1.0.49] [-StarszySetup C:\test\...exe]
#>
param(
  [Parameter(Mandatory)][string]$Release,
  [Parameter(Mandatory)][string]$Wyniki,
  [string]$Wersja,
  [string]$StarszySetup,
  [int]$SekundyStartu = 25
)
$ErrorActionPreference = 'Stop'
$Nazwa = 'Budżet Domowy'
$Proces = 'Budzet Domowy'
$Dane = Join-Path $env:APPDATA 'budzet-domowy-2'
$Klucze = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$Raport = New-Object System.Collections.Generic.List[object]

function Zapisz([string]$Krok, [string]$Wynik, [string]$Opis = '') {
  $Raport.Add([pscustomobject]@{ Krok = $Krok; Wynik = $Wynik; Opis = $Opis })
  $kolor = @{ OK = 'Green'; BŁĄD = 'Red'; INFO = 'Gray' }[$Wynik]
  Write-Host ("[{0}] {1} {2}" -f $Wynik, $Krok, $Opis) -ForegroundColor $kolor
}
function Sprawdz([string]$Krok, [bool]$Warunek, [string]$Opis = '') { Zapisz $Krok $(if ($Warunek) { 'OK' } else { 'BŁĄD' }) $Opis }
function WpisInstalacji { Get-ItemProperty $Klucze -ErrorAction SilentlyContinue | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like "$Nazwa*" } | Select-Object -First 1 }
function CzytajSumy([string]$Plik) {
  $sumy = @{}
  foreach ($linia in Get-Content -LiteralPath $Plik -Encoding UTF8) { if ($linia -match '^([0-9A-Fa-f]{64}) \*(.+)$') { $sumy[$Matches[2].Trim()] = $Matches[1].ToUpperInvariant() } }
  return $sumy
}
function PlikProgramu($Wpis) {
  # Instalator NSIS nie zawsze zapisuje InstallLocation; wtedy folder bierzemy ze ścieżki deinstalatora.
  $folder = if ($Wpis.PSObject.Properties['InstallLocation'] -and $Wpis.InstallLocation) { $Wpis.InstallLocation } else { Split-Path -Parent (($Wpis.UninstallString -replace '^"([^"]+)".*$', '$1')) }
  return Join-Path $folder "$Proces.exe"
}
function UruchomNaChwile([string]$Krok, [string]$Exe) {
  $start = Get-Date
  Start-Process -FilePath $Exe | Out-Null
  Start-Sleep -Seconds $SekundyStartu
  $okna = @(Get-Process -Name $Proces -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
  Sprawdz "${Krok}: okno programu" ($okna.Count -gt 0) "tytuł: $(($okna | Select-Object -First 1).MainWindowTitle)"
  $awarie = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = $start } -ErrorAction SilentlyContinue | Where-Object { $_.Message -like "*$Proces*" })
  Sprawdz "${Krok}: bez awarii w dzienniku Windows" ($awarie.Count -eq 0) "awarie: $($awarie.Count)"
  foreach ($okno in $okna) { $okno.CloseMainWindow() | Out-Null }
  Start-Sleep -Seconds 5
  Get-Process -Name $Proces -ErrorAction SilentlyContinue | Stop-Process -Force
}
function Zainstaluj([string]$Setup) {
  $p = Start-Process -FilePath $Setup -ArgumentList '/S' -Verb RunAs -Wait -PassThru
  return $p.ExitCode
}

if (Test-Path -LiteralPath $Dane) { throw "Znaleziono dane programu w $Dane. To nie jest czysty Windows. Przerywam, niczego nie zmieniono." }
if (WpisInstalacji) { throw "$Nazwa jest już zainstalowany. To nie jest czysty Windows. Przerywam, niczego nie zmieniono." }
New-Item -ItemType Directory -Force -Path $Wyniki | Out-Null

try {
  $system = Get-CimInstance Win32_OperatingSystem
  Zapisz 'System' 'INFO' "$($system.Caption) $($system.Version)"
  Zapisz 'Biblioteki Visual C++' 'INFO' $(if (Test-Path "$env:SystemRoot\System32\vcruntime140.dll") { 'są w systemie, więc test nie wykryje ich braku' } else { 'brak, czyli najtrudniejszy przypadek dla bazy i szyfrowania' })

  $sumy = CzytajSumy (Join-Path $Release 'SHA256SUMS.txt')
  if (-not $Wersja) { $Wersja = [regex]::Match((@($sumy.Keys) -join ' '), '-Setup-(\d+\.\d+\.\d+)\.exe').Groups[1].Value }
  Sprawdz 'Numer wersji z listy sum' ($Wersja -match '^\d+\.\d+\.\d+$') $Wersja
  $setup = Join-Path $Release "$Nazwa-Setup-$Wersja.exe"
  $portable = Join-Path $Release "$Nazwa-Portable-$Wersja.exe"
  foreach ($plik in $setup, $portable) {
    $nazwaPliku = Split-Path -Leaf $plik
    $zgodna = (Test-Path -LiteralPath $plik) -and ((Get-FileHash -LiteralPath $plik -Algorithm SHA256).Hash -eq $sumy[$nazwaPliku])
    Sprawdz "Suma SHA-256: $nazwaPliku" $zgodna
    if (-not $zgodna) { throw "Plik $nazwaPliku jest inny niż na liście sum. Dalej nie testuję." }
    Zapisz "Podpis: $nazwaPliku" 'INFO' "$((Get-AuthenticodeSignature -LiteralPath $plik).Status) (NotSigned = bez podpisu, tak jest zaplanowane)"
  }

  if ($StarszySetup) {
    Sprawdz 'Starsza wersja: instalacja' ((Zainstaluj $StarszySetup) -eq 0) (Split-Path -Leaf $StarszySetup)
    UruchomNaChwile 'Starsza wersja' (PlikProgramu (WpisInstalacji))
  }

  Sprawdz 'Instalacja' ((Zainstaluj $setup) -eq 0)
  $wpis = WpisInstalacji
  if (-not $wpis) { throw 'Po instalacji nie ma wpisu w „Zainstalowane aplikacje”.' }
  Sprawdz 'Wersja w „Zainstalowane aplikacje”' ($wpis.DisplayVersion -eq $Wersja) $wpis.DisplayVersion
  Sprawdz 'Jeden wpis po aktualizacji' (@(Get-ItemProperty $Klucze -ErrorAction SilentlyContinue | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like "$Nazwa*" }).Count -eq 1)
  $exe = PlikProgramu $wpis
  Sprawdz 'Plik programu' (Test-Path -LiteralPath $exe) $exe
  $skroty = @([Environment]::GetFolderPath('CommonDesktopDirectory'), [Environment]::GetFolderPath('CommonPrograms'), [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) | Where-Object { $_ } | ForEach-Object { Get-ChildItem -LiteralPath $_ -Filter "$Nazwa.lnk" -Recurse -ErrorAction SilentlyContinue }
  Sprawdz 'Skróty: pulpit i menu Start' (@($skroty).Count -ge 2) "znalezione: $(@($skroty).Count)"

  UruchomNaChwile 'Po instalacji' $exe
  Sprawdz 'Folder danych utworzony' (Test-Path -LiteralPath $Dane) $Dane

  $deinstalator = $wpis.UninstallString -replace '^"([^"]+)".*$', '$1'
  Start-Process -FilePath $deinstalator -ArgumentList '/S' -Verb RunAs -Wait
  # Deinstalator NSIS kopiuje się do TEMP i kończy od razu, więc czekamy na zniknięcie programu.
  for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath $exe); $i++) { Start-Sleep -Seconds 2 }
  Sprawdz 'Odinstalowanie usuwa program' (-not (Test-Path -LiteralPath $exe))
  Sprawdz 'Odinstalowanie usuwa wpis' (-not (WpisInstalacji))
  Sprawdz 'Odinstalowanie zostawia dane użytkownika' (Test-Path -LiteralPath $Dane) $Dane

  UruchomNaChwile 'Portable' $portable
}
catch { Zapisz 'Przerwano' 'BŁĄD' $_.Exception.Message }
finally {
  $bledy = @($Raport | Where-Object { $_.Wynik -eq 'BŁĄD' }).Count
  $tekst = @("# Test instalatora $Nazwa $Wersja", '', "Data: $(Get-Date -Format 'yyyy-MM-dd HH:mm'). Błędy: $bledy.", '', '| Krok | Wynik | Opis |', '|---|---|---|') + ($Raport | ForEach-Object { "| $($_.Krok) | $($_.Wynik) | $($_.Opis -replace '\|', '/') |" })
  $plikRaportu = Join-Path $Wyniki "RAPORT_INSTALATORA_$Wersja.md"
  [System.IO.File]::WriteAllLines($plikRaportu, [string[]]$tekst, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "`nRaport: $plikRaportu"
}
if ($bledy) { exit 1 }
