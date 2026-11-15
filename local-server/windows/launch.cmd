@echo off
rem Starts __NAME__ on this computer and opens it in the browser. This window is the server:
rem it shows the address, and closing it (or Ctrl+C) stops it. Anything after the name is
rem passed on, for example:  __NAME__.cmd --share home-network
title __NAME__
"%~dp0node.exe" "%~dp0local-server\run.mjs" --open %*
if errorlevel 1 (
  echo.
  pause
)
