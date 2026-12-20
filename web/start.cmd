@echo off
cd /d "%~dp0"
set "rt=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
set "PATH=%rt%\native\powershell;%PATH%"
if exist "%rt%\python\python.exe" (
  "%rt%\python\python.exe" server.py
) else (
  python server.py
)
pause
