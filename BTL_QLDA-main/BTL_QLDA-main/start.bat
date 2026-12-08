@echo off
chcp 65001 >nul
cd /d "%~dp0"
set URL=http://127.0.0.1:3000

netstat -ano | findstr /r /c:"127.0.0.1:3000 .*LISTENING" >nul && (
  start "" %URL%
  exit /b 0
)

where node >nul 2>nul || (
  echo Máy chưa cài Node.js. Hãy cài bản 22.13 trở lên tại https://nodejs.org rồi chạy lại file này.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Đang cài thư viện cho lần chạy đầu, vui lòng chờ...
  call npm ci --omit=dev || (pause & exit /b 1)
)

rem Open the browser a moment later so the server is already listening.
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" %URL%"
echo HousingLoanChecker đang chạy tại %URL%. Đóng cửa sổ này để tắt ứng dụng.
node server.mjs
pause
