@echo off
cd /d "%~dp0"
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "mad68d.py" --tray
) else (
  start "" pyw -3 "mad68d.py" --tray
)
