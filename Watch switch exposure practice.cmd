@echo off
setlocal
pushd "%~dp0" || exit /b 1
node tools\practice_switch_watch.cjs
set "status=%errorlevel%"
popd
echo.
pause
exit /b %status%
