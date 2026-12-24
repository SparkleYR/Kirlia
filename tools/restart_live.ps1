param([int]$Port = 8765, [switch]$NoCapture, [switch]$LegacyMC, [switch]$IfNotRunning, [switch]$PhonePractice,
      [ValidateSet('standard','survival','switch-entry','winpath','broader')]
      [string]$Review = 'standard')
$ErrorActionPreference = 'Stop'
if ($PhonePractice -and $LegacyMC) { throw 'Phone practice requires the M-D service.' }
if ($PSBoundParameters.ContainsKey('Review') -and $LegacyMC) { throw '-Review requires the M-D service.' }
$kirliaRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$kirliaDirectory = Join-Path $kirliaRoot 'out/live'
$kirliaModels = 'models/md-live'
if (-not $LegacyMC -and -not (Test-Path -LiteralPath (Join-Path $kirliaRoot "$kirliaModels/manifest.json"))) {
    throw 'The bundled M-D models are missing. Restore models/md-live from the main checkout.'
}
if (-not $LegacyMC -and -not (Test-Path -LiteralPath (Join-Path $kirliaRoot 'out/engine/md-live/upstream/dist/sim/index.js'))) {
    & python (Join-Path $kirliaRoot 'tools/setup_simulator.py') --regulation M-D-live
    if ($LASTEXITCODE -ne 0) { throw 'M-D live simulator setup failed.' }
}
$kirliaPidFile = Join-Path $kirliaDirectory 'server.pid'
New-Item -ItemType Directory -Force -Path $kirliaDirectory | Out-Null
if (Test-Path -LiteralPath $kirliaPidFile) {
    $kirliaOldId = 0
    if ([int]::TryParse((Get-Content -LiteralPath $kirliaPidFile -Raw).Trim(), [ref]$kirliaOldId)) {
        $kirliaOld = Get-CimInstance Win32_Process -Filter "ProcessId=$kirliaOldId"
        if ($kirliaOld) {
            if ($kirliaOld.CommandLine -notmatch "-m\s+kirlia\s+serve\b" -or $kirliaOld.CommandLine -notmatch "--port\s+$Port\b") {
                throw 'The recorded PID does not identify this Kirlia service. Refusing to stop it.'
            }
            $kirliaPreviousState = $null
            try { $kirliaPreviousState = Invoke-RestMethod "http://127.0.0.1:$Port/api/live" -TimeoutSec 2 } catch {}
            if ($IfNotRunning) {
                $wasPractice = $kirliaOld.CommandLine -match '--phone-practice(\s|$)'
                if ($wasPractice -ne $PhonePractice.IsPresent -or (-not $LegacyMC -and $PSBoundParameters.ContainsKey('Review') -and $kirliaOld.CommandLine -notmatch "--practice-review\s+$Review(\s|$)")) {
                    throw 'The running service has a different mode. Finish any recording and restart explicitly.'
                }
                if ($null -eq $kirliaPreviousState) { throw 'The existing Kirlia process has not answered. Check out/live/server-errors.log or restart it explicitly.' }
                [ordered]@{pid=$kirliaOldId;status=$kirliaPreviousState.status;message=$kirliaPreviousState.message} | ConvertTo-Json
                exit 0
            }
            if ($kirliaPreviousState.autoplay.active) { throw 'Stop autoplay in the dashboard before restarting Kirlia.' }
            if ($kirliaPreviousState.manual_recording) { throw 'A manual ranked match is being recorded. Finish it before restarting Kirlia.' }
            $kirliaChildren = Get-CimInstance Win32_Process -Filter "ParentProcessId=$kirliaOldId"
            foreach ($kirliaChild in $kirliaChildren) {
                if ($kirliaChild.CommandLine -and ($kirliaChild.CommandLine.Contains($kirliaRoot) -or $kirliaChild.CommandLine.Contains($kirliaRoot.Replace('\','/')))) {
                    Stop-Process -Id $kirliaChild.ProcessId -ErrorAction SilentlyContinue
                }
            }
            Stop-Process -Id $kirliaOldId
        }
    }
}
$env:PYTHONPATH = Join-Path $kirliaRoot 'src/python'
$env:NODE_PATH = Join-Path $kirliaRoot 'node_modules'
if (Test-Path -LiteralPath 'C:/platform-tools/adb.exe') { $env:KIRLIA_ADB = 'C:/platform-tools/adb.exe' }
$kirliaPython = (Get-Command python).Source
$kirliaWindowed = Join-Path (Split-Path $kirliaPython) 'pythonw.exe'
if (!(Test-Path -LiteralPath $kirliaWindowed)) { $kirliaWindowed = $kirliaPython }
$kirliaArgs = @('-u','-m','kirlia','serve','--port',"$Port")
if ($LegacyMC) { $kirliaArgs += '--legacy-mc' } else { $kirliaArgs += @('--md-models',$kirliaModels,'--practice-review',$Review.ToLowerInvariant()) }
if ($PhonePractice) { $kirliaArgs += '--phone-practice' }
if (-not $NoCapture) { $kirliaArgs += '--connect' }
$kirliaProcess = Start-Process -FilePath $kirliaWindowed -ArgumentList $kirliaArgs `
    -WorkingDirectory $kirliaRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $kirliaDirectory 'server.log') -RedirectStandardError (Join-Path $kirliaDirectory 'server-errors.log')
Set-Content -LiteralPath $kirliaPidFile -Value $kirliaProcess.Id
for ($kirliaAttempt=0; $kirliaAttempt -lt 15; $kirliaAttempt++) {
    Start-Sleep -Milliseconds 500
    try {
        $kirliaModel = Invoke-RestMethod "http://127.0.0.1:$Port/api/live/model" -TimeoutSec 2
        $kirliaLive = Invoke-RestMethod "http://127.0.0.1:$Port/api/live" -TimeoutSec 2
        [ordered]@{pid=$kirliaProcess.Id;backend=$kirliaModel.backend;replay_loaded=$kirliaModel.loaded_replay_model;
            simulator=$kirliaModel.simulator.revision;live_policy=$kirliaModel.live_policy;teams=$kirliaModel.tournament_model.teams;
            learning=$kirliaModel.learning;execution_model=$kirliaModel.execution_model_id;
            autoplay_available=$null -ne $kirliaLive.autoplay;status=$kirliaLive.status;message=$kirliaLive.message} | ConvertTo-Json
        exit 0
    } catch { if ($kirliaProcess.HasExited) { throw 'Kirlia exited; inspect out/live/server-errors.log' } }
}
throw 'Kirlia did not answer its readiness endpoint in time; inspect the service logs.'
