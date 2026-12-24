@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
if not "%~2"=="" (
  echo Drop at most one verified native ZIP onto this launcher.
  set "result=2"
  goto done
)
if "%~1"=="" (
  python research\meta_ui_next\setup_native.py
) else (
  python research\meta_ui_next\setup_native.py --offline-package "%~f1"
)
set "result=%errorlevel%"
:done
popd
if not "%result%"=="0" (
  echo.
  echo The setup did not finish. Read the message above; existing folders were preserved.
) else (
  echo.
  echo Setup complete. Run Watch next actor practice.cmd for automatic offline simulation.
)
if /I not "%GITHUB_ACTIONS%"=="true" pause
exit /b %result%
