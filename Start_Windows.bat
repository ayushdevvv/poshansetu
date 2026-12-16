@echo off
setlocal
cd /d "%~dp0"

REM Build the React application on first launch when no compiled frontend exists.
if not exist "frontend\dist\index.html" (
  where node >nul 2>nul
  if errorlevel 1 goto node_missing
  where npm >nul 2>nul
  if errorlevel 1 goto npm_missing
  for /f %%V in ('node -p "process.versions.node"') do set NODE_VERSION=%%V
  echo Building PoshanSetu frontend with Node %NODE_VERSION%...
  pushd frontend
  call npm ci
  if errorlevel 1 (
    popd
    goto frontend_failure
  )
  call npm run build
  if errorlevel 1 (
    popd
    goto frontend_failure
  )
  popd
)

if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv
  if errorlevel 1 goto python_failure
)
if not exist ".venv\poshan-ready-v3" (
  ".venv\Scripts\python.exe" -m pip install -r api\requirements.txt
  if errorlevel 1 goto python_failure
  echo ok > ".venv\poshan-ready-v3"
)
where tesseract >nul 2>nul
if errorlevel 1 echo Tesseract OCR is not on PATH. MCP cards can still be entered manually; install Tesseract 5 with the required traineddata packs listed in apt.txt for multilingual image extraction.
echo Once the server starts, open http://127.0.0.1:8000
".venv\Scripts\python.exe" start_demo.py
if errorlevel 1 goto python_failure
exit /b 0

:node_missing
echo Node.js 22.12 or later is required to build the frontend. Install Node.js, then run this file again.
pause
exit /b 1

:npm_missing
echo npm was not found. Reinstall Node.js 22.12 or later with the npm option enabled.
pause
exit /b 1

:frontend_failure
echo The frontend build failed. Check the npm output, confirm internet access, then run npm ci and npm run build inside the frontend folder.
pause
exit /b 1

:python_failure
echo Check that Python 3.12 and its Windows launcher are installed. See START_HERE.md.
pause
exit /b 1
