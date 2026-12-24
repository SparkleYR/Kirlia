@echo off
setlocal
pushd "%~dp0" || exit /b 1
node research\shared_student_v2\practice.cjs --debrief-last
set "status=%errorlevel%"
popd
echo.
pause
exit /b %status%
