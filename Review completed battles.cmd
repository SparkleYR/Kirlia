@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "PYTHONPATH=%CD%\src\python"
if "%~1"=="" (
  echo Drag one or more completed M-D .jsonl.gz files onto this launcher.
  popd
  pause
  exit /b 1
)
python -m tools.review_completed_game --database out/champions-md.db --species-names %*
set "review_status=%ERRORLEVEL%"
popd
pause
exit /b %review_status%
