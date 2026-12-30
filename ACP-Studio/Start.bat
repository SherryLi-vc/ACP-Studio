@echo off
cd /d "%~dp0"
py -3 -EsB acp.py --open
if errorlevel 1 pause
