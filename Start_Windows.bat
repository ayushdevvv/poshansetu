@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv
  if errorlevel 1 goto failure
)
if not exist ".venv\poshan-ready-v3" (
  ".venv\Scripts\python.exe" -m pip install -r api\requirements.txt
  if errorlevel 1 goto failure
  echo ok > ".venv\poshan-ready-v3"
)
where tesseract >nul 2>nul
if errorlevel 1 echo Tesseract OCR is not on PATH. MCP cards can still be entered manually; install Tesseract 5 with eng, hin and mar packs for image extraction.
echo Once the server starts, open http://127.0.0.1:8000
".venv\Scripts\python.exe" start_demo.py
if errorlevel 1 goto failure
exit /b 0
:failure
echo Check that Python 3.12 and its Windows launcher are installed. See START_HERE.md.
pause
exit /b 1
