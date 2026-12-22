param(
    [Parameter(Mandatory)][ValidateSet('Status','Start','Stop','LoadTestedTeam')][string]$Action,
    [ValidateRange(1,65535)][int]$Port = 8765
)
$ErrorActionPreference = 'Stop'
$kirliaUrl = "http://127.0.0.1:$Port"
if ($Action -eq 'Status') {
    $kirliaState = Invoke-RestMethod "$kirliaUrl/api/live" -TimeoutSec 8
    if ($null -eq $kirliaState.autoplay) { throw 'This dashboard is not running the M-D bundle.' }
    $kirliaState.autoplay | ConvertTo-Json -Depth 6
    exit 0
}
$kirliaPath = @{Start='start';Stop='stop';LoadTestedTeam='load-tested-team'}[$Action]
Invoke-RestMethod "$kirliaUrl/api/autoplay/$kirliaPath" -Method Post -ContentType 'application/json' -Body '{}' -TimeoutSec 15 |
    ConvertTo-Json -Depth 6
