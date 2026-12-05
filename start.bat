@echo off
setlocal
title JOARA 로컬 서재
mode con cols=62 lines=18
color F1
cd /d "%~dp0"
cls

echo.
echo   ==========================================================
echo.
echo                    J O A R A   로컬 서재
echo.
echo   ==========================================================
echo.

where node.exe >nul 2>nul
if errorlevel 1 (
  echo   [안내] Node.js 22 이상이 설치되어 있지 않습니다.
  echo   https://nodejs.org 에서 설치 후 다시 실행해 주세요.
  echo.
  pause
  exit /b 1
)

node -e "process.exit(22 > +process.versions.node.split('.')[0] ? 1 : 0)"
if errorlevel 1 (
  echo   [안내] Node.js 22 이상 버전이 필요합니다.
  echo   https://nodejs.org 에서 최신 버전을 설치해 주세요.
  echo.
  pause
  exit /b 1
)

echo   서재를 여는 중입니다. 잠시 후 브라우저가 자동으로 열려요!
echo.
echo   - 이 창을 켜 두어야 서재와 자동 연재가 동작합니다.
echo   - 서재를 종료하려면 이 창을 닫거나 Ctrl+C를 누르세요.
echo.
echo   ----------------------------------------------------------
echo.
node server.mjs --open
if errorlevel 1 (
  echo.
  echo   [오류] 서재를 실행하지 못했습니다. 위 메시지를 확인해 주세요.
  echo.
  pause
)
