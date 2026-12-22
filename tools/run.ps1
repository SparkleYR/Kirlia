param([Parameter(ValueFromRemainingArguments = $true)][string[]]$KirliaArguments)
$ErrorActionPreference = 'Stop'
$kirliaRoot = Split-Path -Parent $PSScriptRoot
$env:PYTHONPATH = Join-Path $kirliaRoot 'src/python'
Set-Location -LiteralPath $kirliaRoot
if (-not $KirliaArguments -or $KirliaArguments.Count -eq 0) {
    & python -m kirlia serve
} else {
    & python -m kirlia @KirliaArguments
}
exit $LASTEXITCODE
