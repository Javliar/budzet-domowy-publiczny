<#
Tworzy plik Windows Sandbox (.wsb) z podłączonym folderem release (tylko do odczytu) i folderem na raport.
Windows Sandbox jest w Windows Pro, Enterprise i Education; po zamknięciu okna wszystko w środku znika.
Użycie: .\przygotuj-piaskownice.ps1 [-Release ..\..\release] [-StarszySetup nazwa pliku z folderu release]
#>
param(
  [string]$Release = (Join-Path $PSScriptRoot '..\..\release'),
  [string]$Cel = (Join-Path ([System.IO.Path]::GetTempPath()) 'test-instalatora-budzet'),
  [string]$StarszySetup
)
$ErrorActionPreference = 'Stop'
$folderRelease = (Resolve-Path -LiteralPath $Release).Path
if (-not (Test-Path -LiteralPath (Join-Path $folderRelease 'SHA256SUMS.txt'))) { throw "W $folderRelease nie ma SHA256SUMS.txt. Najpierw zbuduj wydanie." }
if ($StarszySetup -and -not (Test-Path -LiteralPath (Join-Path $folderRelease $StarszySetup))) { throw "Nie ma pliku $StarszySetup w $folderRelease." }
$wyniki = Join-Path $Cel 'wyniki'
New-Item -ItemType Directory -Force -Path $wyniki | Out-Null
$xml = { param($tekst) [System.Security.SecurityElement]::Escape($tekst) }
$starszy = if ($StarszySetup) { " -StarszySetup 'C:\test\release\$($StarszySetup -replace "'", "''")'" } else { '' }
$polecenie = "powershell.exe -ExecutionPolicy Bypass -NoExit -File C:\test\skrypty\sprawdz-instalator.ps1 -Release C:\test\release -Wyniki C:\test\wyniki"
if ($starszy) { $polecenie = "powershell.exe -ExecutionPolicy Bypass -NoExit -Command `"& C:\test\skrypty\sprawdz-instalator.ps1 -Release C:\test\release -Wyniki C:\test\wyniki$starszy`"" }
$wsb = @"
<Configuration>
  <MappedFolders>
    <MappedFolder><HostFolder>$(& $xml $folderRelease)</HostFolder><SandboxFolder>C:\test\release</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(& $xml $PSScriptRoot)</HostFolder><SandboxFolder>C:\test\skrypty</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(& $xml $wyniki)</HostFolder><SandboxFolder>C:\test\wyniki</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>cmd.exe /c start "" $(& $xml $polecenie)</Command></LogonCommand>
</Configuration>
"@
$plik = Join-Path $Cel 'test-instalatora.wsb'
[System.IO.File]::WriteAllText($plik, $wsb, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Gotowe: $plik"
Write-Host "Uruchom go dwuklikiem. Raport pojawi się w $wyniki"
