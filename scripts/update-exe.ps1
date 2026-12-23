# Aggiorna progetto ed exe portable da GitHub. File gestito dalla skill /pubblica-exe: non modificarlo nel progetto.
#
# Tre modi d'uso, stesso script:
#   aggiorna.bat (doppio clic)     scarica le modifiche del repository (git pull) e l'exe nuovo in bin\
#   hook dopo ogni pull (-DaHook)  solo l'exe: il pull è appena stato fatto
#   exe portable all'avvio (-Exe)  aggiorna se stesso; se sta nella bin\ del progetto fa anche il pull
#
# Il pull è solo "fast-forward": non tocca mai le modifiche locali non salvate.
# Usa il login git già salvato sul PC (o quello di GitHub Desktop): funziona con i repository privati.
# Con i metodi dropbox, server e rete (aggiornamento.ini) l'exe si aggiorna senza Git né login.
param(
  [string]$Exe,        # percorso dell'exe che si sta aggiornando da solo
  [string]$Versione,   # versione di quell'exe
  [string]$Repo,       # owner/repo (se manca lo legge dal remote origin)
  [switch]$DaHook,
  [switch]$Stacca,     # interno: si rilancia in un processo che sopravvive alla chiusura dell'app (Electron)
  [switch]$SoloRiavvio, # interno: chiede solo se riavviare l'app appena aggiornata
  [switch]$Silenzioso  # non chiede di riavviare: la versione nuova parte alla prossima apertura
)
if ($Stacca) {
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Exe `"$Exe`" -Versione $Versione -Repo $Repo"
  exit 0
}
# Il pull lanciato qui sotto fa partire l'hook, che rilancerebbe questo script
if ($env:UPDATE_EXE_ATTIVO) { exit 0 }
$env:UPDATE_EXE_ATTIVO = '1'

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$daApp = [bool]$Exe
$log = Join-Path $env:TEMP 'update-exe.log'
function Write-Info($msg) {
  Write-Host "[update-exe] $msg"
  try { Add-Content $log "$(Get-Date -Format 's') [$Repo] $msg" -Encoding UTF8 } catch { }
}
function Get-Numero($v) { try { [version](($v -replace '^v') -replace '[^\d.].*$') } catch { [version]'0.0' } }

# La copia lanciata dall'exe sta in TEMP: PowerShell l'ha già letta, si può togliere
# insieme alla scelta del metodo (aggiornamento.ini) che l'exe le ha messo accanto
$conf = @{ metodo = 'github' }
if ($PSCommandPath -match 'update-exe-\d+\.ps1$') {
  $ini = [IO.Path]::ChangeExtension($PSCommandPath, 'ini')
  if (Test-Path $ini) {
    foreach ($r in [IO.File]::ReadAllLines($ini)) { if ($r -match '^\s*([a-z_]+)\s*=\s*(.*?)\s*$') { $conf[$Matches[1]] = $Matches[2] } }
    Remove-Item $ini -ErrorAction SilentlyContinue
  }
  Remove-Item $PSCommandPath -ErrorAction SilentlyContinue
}
# Exe vecchi rimasti da un aggiornamento fatto ad app aperta
function Remove-Vecchi { Get-ChildItem "$Exe*.old" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue }
if ($daApp) { Remove-Vecchi }

# Un solo aggiornamento per volta sullo stesso exe
$mutex = $null
function Lock-Exe($attesaMs) {
  $nome = 'update-exe-' + ($Exe.ToLowerInvariant() -replace '[^a-z0-9]', '_')
  if ($nome.Length -gt 200) { $nome = $nome.Substring($nome.Length - 200) }
  $script:mutex = New-Object Threading.Mutex($false, $nome)
  try { return $mutex.WaitOne($attesaMs) } catch [Threading.AbandonedMutexException] { return $true }
}
# Mette il file scaricato al posto dell'exe. Le portable PyInstaller si possono rinominare anche da aperte,
# quelle Electron no: in quel caso risponde $false e si riprova quando l'app è chiusa.
function Install-Nuovo {
  $vecchio = "$Exe.$PID.old"
  try {
    if (Test-Path $Exe) { Move-Item $Exe $vecchio -Force }
    try { Move-Item "$Exe.download" $Exe -Force }
    catch { if (Test-Path $vecchio) { Move-Item $vecchio $Exe -Force }; throw }
  } catch { return $false }
  Unblock-File $Exe -ErrorAction SilentlyContinue
  $cartella = Split-Path $Exe
  if (Test-Path (Join-Path (Split-Path $cartella) '.git')) { Set-Content (Join-Path $cartella 'version.txt') $tag -Encoding ASCII }
  Write-Info "exe aggiornato a $tag -> $(Split-Path $Exe -Leaf)"
  Remove-Vecchi
  return $true
}

if ($SoloRiavvio) {
  $tag = $Versione
  if (-not (Lock-Exe 15000)) { exit 0 }
  $fatto = -not (Test-Path "$Exe.download")
} else {

# --- Git: nel PATH, installato, oppure quello dentro GitHub Desktop
function Find-Git {
  $cmd = Get-Command git -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @("$env:ProgramFiles\Git\cmd\git.exe", "${env:ProgramFiles(x86)}\Git\cmd\git.exe", "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe")
  $candidates += Get-ChildItem "$env:LOCALAPPDATA\GitHubDesktop\app-*" -Directory -ErrorAction SilentlyContinue |
    Sort-Object { try { [version]($_.Name -replace '^app-') } catch { [version]'0.0' } } -Descending |
    ForEach-Object { Join-Path $_.FullName 'resources\app\git\cmd\git.exe' }
  foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
}
$git = Find-Git
if ($git) { $env:PATH = "$(Split-Path $git);$env:PATH" }
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

function Invoke-Git {
  # stderr di git non deve diventare un errore di PowerShell
  $ErrorActionPreference = 'Continue'
  $righe = & git @args 2>&1 | ForEach-Object { "$_" }
  return $righe
}
function Get-RepoDi($cartella) {
  if (-not $git) { return }
  $u = Invoke-Git -C $cartella remote get-url origin | Select-Object -First 1
  if ($LASTEXITCODE -eq 0 -and $u -match 'github\.com[:/]([^/]+)/([^/]+?)(\.git)?$') { return "$($Matches[1])/$($Matches[2])" }
}

# --- Cartella del progetto: quella dello script, o quella che contiene bin\<exe>
$root = $null
if ($daApp) {
  $su = Split-Path -Parent (Split-Path -Parent $Exe)
  if ($su -and (Test-Path (Join-Path $su '.git')) -and ((Get-RepoDi $su) -eq $Repo)) { $root = $su }
} else {
  $root = Split-Path -Parent $PSScriptRoot
  if (-not $git) { Write-Info 'Git non trovato: installa GitHub Desktop e riprova.'; exit 0 }
  if (-not $Repo) { $Repo = Get-RepoDi $root }
}
if (-not $Repo) { Write-Info 'il remote origin non è su GitHub: niente da aggiornare.'; exit 0 }

# --- Login: Git Credential Manager, altrimenti quello salvato da GitHub Desktop
$token = $null
$daGithub = -not $daApp -or $conf.metodo -eq 'github'
$serveLogin = $daGithub -or $root
if ($git -and $serveLogin) {
  try {
# La prima riga assorbe l'eventuale BOM che PowerShell mette davanti al testo
    $out = "riga=ignorata`nprotocol=https`nhost=github.com`n`n" | git credential fill 2>$null
    $line = $out | Where-Object { $_ -like 'password=*' } | Select-Object -First 1
    if ($line) { $token = $line.Substring(9) }
  } catch { }
}
if (-not $token -and $serveLogin) {
  try {
    Add-Type -ErrorAction Stop -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DesktopCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredEnumerate(string filter, int flags, out int count, out IntPtr creds);
  [DllImport("advapi32.dll")]
  static extern void CredFree(IntPtr buffer);
  public static byte[] Read(string filter) {
    int count; IntPtr list;
    if (!CredEnumerate(filter, 0, out count, out list)) return null;
    try {
      for (int i = 0; i < count; i++) {
        IntPtr p = Marshal.ReadIntPtr(list, i * IntPtr.Size);
        CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
        if (c.CredentialBlobSize <= 0) continue;
        byte[] blob = new byte[c.CredentialBlobSize];
        Marshal.Copy(c.CredentialBlob, blob, 0, blob.Length);
        return blob;
      }
      return null;
    } finally { CredFree(list); }
  }
}
"@
    $blob = [DesktopCred]::Read('GitHub - https://api.github.com/*')
    if ($blob) {
      $utf16 = $blob.Length -gt 1 -and $blob[1] -eq 0
      $token = $(if ($utf16) { [Text.Encoding]::Unicode.GetString($blob) } else { [Text.Encoding]::UTF8.GetString($blob) }).Trim([char]0).Trim()
      # git non conosce questo login: glielo passo solo per questo processo
      $basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$token"))
      $env:GIT_CONFIG_COUNT = '1'
      $env:GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader'
      $env:GIT_CONFIG_VALUE_0 = "Authorization: Basic $basic"
    }
  } catch { }
}

# --- 1. File del progetto (sempre, anche se non c'è un exe nuovo)
if ($root -and -not $DaHook) {
  $prima = Invoke-Git -C $root rev-parse HEAD
  $esito = Invoke-Git -C $root pull --ff-only
  if ($LASTEXITCODE -ne 0) {
    Write-Info "file del progetto NON aggiornati, git pull ha risposto: $(($esito | Select-Object -Last 4) -join ' | ')"
  } elseif ((Invoke-Git -C $root rev-parse HEAD) -eq $prima) {
    Write-Info 'file del progetto già aggiornati.'
  } else {
    Write-Info "file del progetto aggiornati ($((Invoke-Git -C $root rev-list --count "$prima..HEAD")) commit nuovi)."
  }
}

# --- 2. Ultima Release
if ($daGithub) {
$headers = @{ 'User-Agent' = 'update-exe'; 'Accept' = 'application/vnd.github+json' }
if ($token) { $headers['Authorization'] = "Bearer $token" }
try {
  $release = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases/latest" -Headers $headers -TimeoutSec 30
} catch {
  Write-Info "impossibile leggere le Release di $Repo ($($_.Exception.Message)). Exe non aggiornato."
  exit 0
}
$asset = $release.assets | Where-Object { $_.name -like '*portable*.exe' } | Select-Object -First 1
if (-not $asset) { Write-Info "la Release $($release.tag_name) non contiene un exe portable."; exit 0 }
$tag = $release.tag_name
} else {
  # Dropbox, server o rete: versione.json dice versione, nome, dimensione e impronta dell'exe
  try {
    switch ($conf.metodo) {
      'rete' { $dove = [Environment]::ExpandEnvironmentVariables($conf.cartella); $fonte = "$dove\versione.json"; $fonteExe = "$dove\$($conf.file)" }
      'dropbox' { $fonte = $conf.link_versione; $fonteExe = $conf.link_exe }
      'server' { $fonte = "$($conf.indirizzo)/versione.json"; $fonteExe = "$($conf.indirizzo)/$($conf.file)" }
      default { throw "metodo sconosciuto: $($conf.metodo)" }
    }
    if ($conf.metodo -eq 'rete') { $testo = [IO.File]::ReadAllText($fonte) }
    else {
      if ($fonte -notmatch '^(https://|http://(localhost|127\.0\.0\.1)[:/])') { throw 'indirizzo non sicuro' }
      $web = New-Object Net.WebClient
      $web.Encoding = [Text.Encoding]::UTF8
      $web.Headers['User-Agent'] = 'update-exe'
      $web.Headers['Cache-Control'] = 'no-cache'
      $testo = $web.DownloadString($fonte)
    }
    $info = try { $testo | ConvertFrom-Json } catch { throw 'la risposta non è un file versione.json' }
    if ($info.versione -eq '0.0.0') { throw 'nessuna versione ancora pubblicata' }
    if ($info.versione -notmatch '^\d+\.\d+\.\d+$' -or $info.sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw 'versione.json non valido' }
  } catch {
    Write-Info "impossibile leggere la versione ($($conf.metodo)): $($_.Exception.Message). Exe non aggiornato."
    exit 0
  }
  $tag = "v$($info.versione)"
  $asset = [pscustomobject]@{ name = $conf.file; size = [long]$info.dimensione; digest = "sha256:$($info.sha256)" }
}

if ($daApp) {
  if ((Get-Numero $tag) -le (Get-Numero $Versione)) { Write-Info "exe già aggiornato ($Versione)."; exit 0 }
} else {
  # Nome stabile senza numero di versione (App-1.2.3-portable.exe -> App-portable.exe)
  $bin = Join-Path $root 'bin'
  New-Item -ItemType Directory -Force $bin | Out-Null
  $Exe = Join-Path $bin ($asset.name -replace '[-_. ]v?\d+(\.\d+)+', '')
}
Remove-Vecchi
$versionFile = Join-Path (Split-Path $Exe) 'version.txt'
if (-not $daApp -and (Test-Path $versionFile) -and (Test-Path $Exe) -and (Get-Content $versionFile -Raw).Trim() -eq $tag) {
  Write-Info "exe già aggiornato ($tag)."; exit 0
}

# --- 3. Download
if (-not (Lock-Exe 0)) { Write-Info "l'aggiornamento a $tag è già in corso: finisce quando chiudi l'app."; exit 0 }
Write-Info "scarico $($asset.name) ($([math]::Round($asset.size / 1MB)) MB)..."
$tmp = "$Exe.download"
try {
  if (-not $daGithub) {
    if ($conf.metodo -eq 'rete') { Copy-Item -LiteralPath $fonteExe $tmp -Force }
    else { Invoke-WebRequest $fonteExe -OutFile $tmp -UseBasicParsing -Headers @{ 'User-Agent' = 'update-exe' } }
  } else {
  # L'API risponde con un redirect allo storage: il token va solo alla prima richiesta
  $req = [Net.HttpWebRequest]::Create($asset.url)
  $req.AllowAutoRedirect = $false
  $req.UserAgent = 'update-exe'
  $req.Accept = 'application/octet-stream'
  if ($token) { $req.Headers['Authorization'] = "Bearer $token" }
  $res = $req.GetResponse()
  $location = $res.Headers['Location']
  $res.Close()
  if (-not $location) { $location = $asset.browser_download_url }
  Invoke-WebRequest $location -OutFile $tmp -UseBasicParsing -Headers @{ 'User-Agent' = 'update-exe' }
  }
  if ((Get-Item $tmp).Length -ne $asset.size) { throw 'download incompleto' }
  if ($asset.digest -like 'sha256:*' -and (Get-FileHash $tmp -Algorithm SHA256).Hash -ne $asset.digest.Substring(7)) { throw 'file scaricato non integro' }
} catch {
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  Write-Info "exe non aggiornato: $($_.Exception.Message)"
  exit 0
}

# --- 4. Sostituzione
$fatto = Install-Nuovo

}
# --- 5. Se l'app è aperta: riavvio, oppure sostituzione appena viene chiusa
# Processi dell'app: quelli avviati dall'exe e i loro figli, escluso questo script
function Get-ProcessiApp {
  $all = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
  $ids = @($all | Where-Object { $_.ProcessId -ne $PID -and $_.ExecutablePath -and ($_.ExecutablePath -ieq $Exe -or ($_.ExecutablePath.StartsWith($Exe, 'OrdinalIgnoreCase') -and $_.ExecutablePath -like '*.old')) } | ForEach-Object { [int]$_.ProcessId })
  for ($i = 0; $i -lt $ids.Count; $i++) {
    foreach ($c in $all) {
      if ($c.ParentProcessId -eq $ids[$i] -and $c.ProcessId -ne $PID -and $ids -notcontains [int]$c.ProcessId) { $ids += [int]$c.ProcessId }
    }
  }
  return $ids
}
$chiedi = -not $Silenzioso -and @(Get-ProcessiApp).Count
if ($fatto -and -not $chiedi) { exit 0 }

if (-not $daApp) {
  # Pull o aggiorna.bat: domanda e attesa vanno in un processo a parte, per non bloccare chi ha lanciato lo script
  if (-not $fatto) { Write-Info "l'app è aperta: l'exe passa a $tag quando la chiudi." }
  $mutex.ReleaseMutex()
  Remove-Item env:UPDATE_EXE_ATTIVO
  $extra = if ($Silenzioso) { '-Silenzioso' } else { '' }
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Exe `"$Exe`" -Versione $tag -Repo $Repo -SoloRiavvio $extra"
  exit 0
}

if ($chiedi) {
  Add-Type -AssemblyName System.Windows.Forms
  $nome = [IO.Path]::GetFileNameWithoutExtension($Exe) -replace '[-_ ]?portable.*$'
  $testo = "$nome $($tag -replace '^v') è pronto.`n`nRiavviare adesso? Salva prima il lavoro aperto.`nCon No la versione nuova parte alla prossima apertura."
  $sopra = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
  if ([System.Windows.Forms.MessageBox]::Show($sopra, $testo, 'Aggiornamento', 'YesNo', 'Information') -eq 'Yes') {
    $ids = @(Get-ProcessiApp)
    # Prima chiede alle finestre di chiudersi (l'app può salvare), poi forza ciò che resta
    foreach ($id in $ids) { try { [void](Get-Process -Id $id -ErrorAction Stop).CloseMainWindow() } catch { } }
    for ($i = 0; $i -lt 16 -and @(Get-Process -Id $ids -ErrorAction SilentlyContinue).Count; $i++) { Start-Sleep -Milliseconds 500 }
    foreach ($id in $ids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
    for ($i = 0; $i -lt 20 -and -not $fatto; $i++) { Start-Sleep -Milliseconds 500; $fatto = Install-Nuovo }
    # Le variabili dell'exe vecchio (PyInstaller, Electron portable) confonderebbero quello nuovo
    Get-ChildItem env: | Where-Object { $_.Name -match '^(_PYI|_MEIPASS|PORTABLE_EXECUTABLE|GIT_CONFIG_|UPDATE_EXE_ATTIVO)' } | ForEach-Object { Remove-Item "env:$($_.Name)" }
    $env:PYINSTALLER_RESET_ENVIRONMENT = '1'
    Start-Process -FilePath $Exe -WorkingDirectory (Split-Path $Exe)
    Write-Info 'app riavviata.'
    Start-Sleep -Seconds 1
    Remove-Vecchi
    exit 0
  }
}
# Risposta No: aspetta in silenzio che l'app venga chiusa
$fine = (Get-Date).AddHours(24)
while (-not $fatto -and (Get-Date) -lt $fine) { Start-Sleep -Seconds 2; $fatto = Install-Nuovo }
