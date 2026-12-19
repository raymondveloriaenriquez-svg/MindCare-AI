@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install Node.js, then run this launcher again.
  pause
  exit /b 1
)

if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" set "PATH=%PATH%;%LOCALAPPDATA%\Programs\Ollama"
where ollama >nul 2>&1
if errorlevel 1 (
  echo Ollama is required for local AI. Install it from https://ollama.com/download/windows, then run this launcher again.
  pause
  exit /b 1
)

ollama list | findstr /C:"gemma3:1b" >nul
if errorlevel 1 (
  ollama pull gemma3:1b
  if errorlevel 1 (
    echo Could not download the local AI model. Check that Ollama is running and try again.
    pause
    exit /b 1
  )
)

echo Warming up the local AI model. The first run may take a few minutes.
ollama run gemma3:1b "Reply with OK only." >nul
if errorlevel 1 (
  echo Could not start the local AI model. Check that Ollama is running and try again.
  pause
  exit /b 1
)

start "MindCare AI server" /D "%~dp0" cmd /k node server.js
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:3000"
