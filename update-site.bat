@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || goto failed
git add . || goto failed
git diff --cached --quiet
if errorlevel 2 goto failed
if not errorlevel 1 goto push
git commit -m "サイト更新" || goto failed

:push
git push || goto failed
pause
exit /b 0

:failed
pause
exit /b 1
