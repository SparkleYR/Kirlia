# Hosted Windows smoke. Exercise the real launcher and native service, not a handset.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'CI-only smoke uses the clean runner checkout.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $root 'out/live/server.pid'
if (Test-Path -LiteralPath $pidFile) { throw 'CI smoke refuses to disturb an existing service.' }
$port = 18765
try {
    $ready = & (Join-Path $PSScriptRoot 'restart_live.ps1') -PhonePractice -NoCapture -Port $port | ConvertFrom-Json
    $policy = (Invoke-RestMethod "http://127.0.0.1:$port/api/live/model" -TimeoutSec 5).live_policy
    if ($ready.live_policy.mode -ne 'android-private-practice' -or $policy.mode -ne $ready.live_policy.mode -or
        $policy.verified -ne $false -or $policy.phone_input -ne $false -or $policy.review -ne 'standard') {
        throw 'Expected the unverified, read-only Android private practice service.'
    }
    $state = Invoke-RestMethod "http://127.0.0.1:$port/api/live" -TimeoutSec 5
    if ($state.connected -or $null -ne $state.autoplay) { throw 'Unexpected capture or autoplay before device connection.' }
} finally {
    if (Test-Path -LiteralPath $pidFile) {
        $childId = [int](Get-Content -Raw -LiteralPath $pidFile)
        $child = Get-CimInstance Win32_Process -Filter "ProcessId=$childId"
        if ($child -and $child.CommandLine -match '--phone-practice' -and
            $child.CommandLine -match "-m\s+kirlia\s+serve\s+--port\s+$port\b") {
            & taskkill.exe /PID $childId /T /F | Out-Null
        }
    }
}
