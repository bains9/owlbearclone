@echo off
rem Starts __NAME__ on this computer and opens it in the browser. This window is the server:
rem it shows the address, and closing it (or Ctrl+C) stops it. Anything after the name is
rem passed on, for example:  __NAME__.cmd --share home-network
title __NAME__
"%~dp0node.exe" "%~dp0local-server\run.mjs" --open %*
rem 75: it has fetched a newer version, checked it, and noted where that installer is
rem (local-server\update.mjs). Everything from here to the last bracket is read before any of
rem it runs, because the installer replaces this very file: read a line at a time, the rest
rem would be the new file's words at the old file's place. No bracket may be written inside it.
if %errorlevel%==75 if exist "%~dp0update-ready.txt" (
  for /f "usebackq delims=" %%U in ("%~dp0update-ready.txt") do (
    rem Out of the folder, so it can be replaced.
    cd /d "%TEMP%"
    echo.
    echo Installing the update...
    start "" /wait "%%U" /update || echo The update was not installed. Why is in __NAME__-setup.log, in your temporary folder.
    rem The version this was, for the one that starts now to say what happened.
    set "TABLETOP_UPDATED=__VERSION__ __BUILD__"
    cd /d "%~dp0"
    "%~f0" %*
  )
)
if errorlevel 1 (
  echo.
  pause
)
