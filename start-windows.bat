@echo off
chcp 65001 >nul
title GopChat - Máy chủ nội bộ
cd /d "%~dp0"

echo.
echo  ============================================
echo    GopChat 1.0 - Khởi động máy chủ
echo  ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [X] Chua cai Node.js. Tai ban tai https://nodejs.org ^(can Node 22.5 tro len^)
  pause
  exit /b 1
)

if not exist ".env" (
  echo  [.] Tao file .env tu .env.example
  copy /y ".env.example" ".env" >nul
  echo  [!] Hay mo .env va doi JWT_SECRET, ENCRYPTION_KEY truoc khi dung that.
)

if not exist "node_modules" (
  echo  [.] Cai dat thu vien ^(lan dau co the mat 1-2 phut^)...
  call npm install --no-audit --no-fund
)

if not exist "data" mkdir data
if not exist "backups" mkdir backups
if not exist "logs" mkdir logs

echo.
echo  [.] Dang khoi dong... Trinh duyet se tu mo.
echo  [.] Dang nhap: owner@gopchat.vn / GopChat@2026
echo  [.] Nhan Ctrl+C de dung.
echo.

start "" http://localhost:8080
node server\index.js

pause
