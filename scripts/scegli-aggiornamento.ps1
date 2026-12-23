# Sceglie da dove si aggiorna l'exe portable di questo progetto. File gestito dalla skill /pubblica-exe.
# Si apre con doppio clic su scegli-aggiornamento.bat. La scelta resta in aggiornamento.ini.
# Senza menu:  -Metodo github | dropbox | server | rete  con -Cartella, -Indirizzo, -LinkVersione, -LinkExe
param([string]$Progetto, [string]$Metodo, [string]$Cartella, [string]$Indirizzo, [string]$LinkVersione, [string]$LinkExe)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding $false
$menu = -not $Metodo
function Stop-Scelta($m) { Write-Host "`nNiente di cambiato: $m" -ForegroundColor Yellow; exit 1 }

if (-not $Progetto) {
  $Progetto = Split-Path -Parent $PSScriptRoot
  if (-not (Test-Path "$Progetto\.git")) {
    # Lanciato dalla cartella della skill: il progetto si sceglie a mano
    Add-Type -AssemblyName System.Windows.Forms
    $d = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Scegli la cartella del progetto' }
    if ($d.ShowDialog() -ne 'OK') { Stop-Scelta 'nessun progetto scelto.' }
    $Progetto = $d.SelectedPath
  }
}
if (-not (Test-Path "$Progetto\.git")) { Stop-Scelta "$Progetto non è un progetto Git." }
$Progetto = (Resolve-Path $Progetto).Path
$nome = (Split-Path $Progetto -Leaf) -replace '[^A-Za-z0-9._-]', '-'
$ini = "$Progetto\aggiornamento.ini"

$attuale = @{ metodo = 'github' }
if (Test-Path $ini) { foreach ($r in [IO.File]::ReadAllLines($ini)) { if ($r -match '^\s*([a-z_]+)\s*=\s*(.*?)\s*$') { $attuale[$Matches[1]] = $Matches[2] } } }

if ($menu) {
  Write-Host "`nProgetto: $nome     metodo attuale: $($attuale.metodo)`n"
  Write-Host 'Da dove si aggiorna da solo l''exe portable?'
  Write-Host '  1  GitHub    solo PC con Git o GitHub Desktop e accesso al repository'
  Write-Host '  2  Dropbox   qualsiasi PC, anche quando il tuo è spento'
  Write-Host '  3  Server    qualsiasi PC, ma solo quando il tuo è acceso (Tailscale, Cloudflare Tunnel...)'
  Write-Host '  4  Rete      PC sulla stessa rete, con una cartella condivisa di Windows'
  Write-Host '  Invio        lascia tutto com''è'
  $Metodo = switch ((Read-Host "`nNumero").Trim()) { '1' { 'github' } '2' { 'dropbox' } '3' { 'server' } '4' { 'rete' } '' { exit 0 } default { Stop-Scelta 'scelta non valida.' } }
}

function Initialize-Cartella($c) {
  # I file esistono da subito, così se ne possono creare i link; la prima pubblicazione li sostituisce
  try {
    New-Item -ItemType Directory -Force $c | Out-Null
    if (-not (Test-Path "$c\versione.json")) { [IO.File]::WriteAllText("$c\versione.json", '{"versione":"0.0.0"}', $utf8) }
    if (-not (Test-Path "$c\$nome-portable.exe")) { [IO.File]::WriteAllText("$c\$nome-portable.exe", 'in attesa della prima pubblicazione', $utf8) }
  } catch { Stop-Scelta "non riesco a scrivere in $c ($($_.Exception.Message))" }
}

$righe = @("metodo = $Metodo")
switch ($Metodo) {
  'github' { }
  'dropbox' {
    if (-not $Cartella) {
      $info = "$env:LOCALAPPDATA\Dropbox\info.json", "$env:APPDATA\Dropbox\info.json" | Where-Object { Test-Path $_ } | Select-Object -First 1
      if ($info) { $j = Get-Content $info -Raw -Encoding UTF8 | ConvertFrom-Json; $Cartella = @($j.personal.path, $j.business.path) | Where-Object { $_ } | Select-Object -First 1 }
      if (-not $Cartella -and $menu) { $Cartella = (Read-Host 'Non trovo Dropbox. Percorso della cartella Dropbox su questo PC').Trim(' "') }
      if (-not $Cartella -or -not (Test-Path $Cartella)) { Stop-Scelta 'cartella Dropbox non trovata: installa Dropbox e accedi.' }
      $Cartella = "$Cartella\Aggiornamenti"
    }
    $Cartella = "$($Cartella.TrimEnd('\'))\$nome"
    Initialize-Cartella $Cartella
    if ($menu) {
      Write-Host "`nHo aperto la cartella $Cartella"
      Write-Host 'Aspetta che Dropbox finisca di sincronizzare. Poi, per ognuno dei due file: tasto destro > Copia link Dropbox.'
      Write-Host 'Il link deve essere aperto a chiunque lo abbia, senza password né scadenza.'
      Start-Process explorer.exe "`"$Cartella`""
      $LinkVersione = Read-Host "`nLink di versione.json"
      $LinkExe = Read-Host "Link di $nome-portable.exe"
    }
    $link = foreach ($l in $LinkVersione, $LinkExe) {
      $l = "$l".Trim(' "')
      if ($l -notmatch '^https://(www\.)?dropbox\.com/\S+$') { Stop-Scelta "link Dropbox non valido: '$l'" }
      # dl=1: scarica il file invece di mostrare la pagina di anteprima
      $l = $l -replace '([?&])dl=\d', '${1}dl=1'
      if ($l -notmatch '[?&]dl=1') { $l += $(if ($l.Contains('?')) { '&dl=1' } else { '?dl=1' }) }
      $l
    }
    if ($link[0] -notmatch 'versione\.json' -or $link[1] -notmatch '\.exe') { Stop-Scelta 'i due link sono scambiati o di altri file.' }
    $righe += "link_versione = $($link[0])", "link_exe = $($link[1])"
  }
  'server' {
    if ($menu) {
      $Cartella = (Read-Host "`nCartella di questo PC resa disponibile su internet").Trim(' "')
      $Indirizzo = Read-Host 'Indirizzo https di quella cartella'
    }
    $Indirizzo = "$Indirizzo".Trim(' "').TrimEnd('/')
    if (-not $Cartella) { Stop-Scelta 'manca la cartella.' }
    if ($Indirizzo -notmatch '^https://\S+$' -and $Indirizzo -notmatch '^http://(localhost|127\.0\.0\.1)(:\d+)?(/\S*)?$') { Stop-Scelta 'l''indirizzo deve iniziare con https://' }
    $Cartella = "$($Cartella.TrimEnd('\'))\$nome"
    Initialize-Cartella $Cartella
    $righe += "indirizzo = $Indirizzo/$nome"
  }
  'rete' {
    if ($menu) { $Cartella = (Read-Host "`nCartella condivisa, come la vedono gli altri PC (es. \\NOMEPC\Programmi)").Trim(' "') }
    if ($Cartella -notlike '\\*') { Stop-Scelta 'il percorso deve iniziare con \\, altrimenti gli altri PC non lo trovano.' }
    $Cartella = "$($Cartella.TrimEnd('\'))\$nome"
    Initialize-Cartella $Cartella
  }
  default { Stop-Scelta "metodo sconosciuto: $Metodo" }
}

# Il file finisce dentro l'exe: niente nome utente di Windows nei percorsi
function Hide-Utente($c) { if ($c -like "$env:USERPROFILE\*") { '%USERPROFILE%' + $c.Substring($env:USERPROFILE.Length) } else { $c } }
$Cartella = Hide-Utente $Cartella
if ($Metodo -ne 'github') { $righe += "cartella = $Cartella", "file = $nome-portable.exe" }
# Gli exe già in giro guardano ancora la cartella di prima: si continua a pubblicare anche lì
$prima = @(@("$($attuale.cartelle_precedenti)" -split '\|') + $attuale.cartella | Where-Object { $_ -and $_ -ne $Cartella } | Select-Object -Unique)
if ($prima) { $righe += "cartelle_precedenti = $($prima -join '|')" }
if ($prima -and $Metodo -eq 'github') { $righe += "file = $nome-portable.exe" }

$testa = '# Da dove si aggiorna l''exe portable. Per cambiare: doppio clic su scegli-aggiornamento.bat'
[IO.File]::WriteAllText($ini, (($testa, $righe | ForEach-Object { $_ }) -join "`r`n") + "`r`n", $utf8)
Write-Host "`nSalvato: $nome si aggiorna con il metodo '$Metodo'. Vale dalla prossima versione pubblicata." -ForegroundColor Green
if ($attuale.metodo -ne $Metodo) { Write-Host 'Gli exe già distribuiti usano il metodo vecchio finché non ricevono quella versione.' }
