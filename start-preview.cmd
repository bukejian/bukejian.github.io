@echo off
cd /d "%~dp0"
echo Starting rizet ngan. — The Illustrated Design House on http://127.0.0.1:8770/
python -m http.server 8770 --bind 127.0.0.1
