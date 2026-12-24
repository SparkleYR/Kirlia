@echo off
setlocal
pushd "%~dp0" || exit /b 1
node research\meta_ui\arena.cjs --open --play
set "result=%errorlevel%"
popd
if not "%result%"=="0" pause
exit /b %result%
