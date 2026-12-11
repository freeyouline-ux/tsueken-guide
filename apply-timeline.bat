@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
set "timeline_file=%~1"
if not defined timeline_file set /p "timeline_file=Drag timeline.json here and press Enter: "
if not defined timeline_file exit /b 1
set "timeline_file=%timeline_file:"=%"
node "admin\apply-timeline.cjs" "%timeline_file%"
set "result=%errorlevel%"
pause
exit /b %result%
