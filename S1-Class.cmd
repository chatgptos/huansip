@echo off
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
node scripts\studio.cjs class-pilot --pick
set "HS_EXIT=%ERRORLEVEL%"
popd
pause
exit /b %HS_EXIT%
