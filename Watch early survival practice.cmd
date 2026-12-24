@echo off
setlocal
pushd "%~dp0" || exit /b 1
node tools\recovery_watch.cjs survival
set "status=%errorlevel%"
popd
echo.
pause
exit /b %status%
