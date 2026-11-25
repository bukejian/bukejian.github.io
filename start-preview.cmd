@echo off
cd /d "%~dp0"
echo Starting rizet ngan. — Spatial Experience 2.6 on http://127.0.0.1:8776/
python -m http.server 8776 --bind 127.0.0.1
