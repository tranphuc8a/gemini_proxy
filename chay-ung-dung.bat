@echo off
rem chay-ung-dung.bat — bam dup la chay duoc ca he thong ung dung web (Windows).
rem
rem   Lan dau: tu tao moi truong Python (backend\fastapi\.venv) va cai thu vien; cac lan sau chay ngay.
rem   Roi: mo trinh duyet vao http://127.0.0.1:6789/webapp/ . Ctrl+C (hoac dong cua so) de dung.
rem
rem AN TOAN: mac dinh dung SQLITE CUC BO (backend\fastapi\data\local-dev.db) va tat MongoDB,
rem KHONG cham vao MySQL/Mongo that trong backend\fastapi\.env. Muon dung DB trong .env:  set QLCT_DB_THAT=1 roi chay lai.
rem
rem Bien tuy chon: PORT (6789) · HOST (127.0.0.1; 0.0.0.0 de dien thoai cung Wi-Fi truy cap) · NO_BROWSER=1 · APP (tranphuc8a/quan-ly-chi-tieu)
setlocal EnableExtensions
chcp 65001 >nul
set "ROOT=%~dp0"
set "BE=%ROOT%backend\fastapi"
if not defined PORT set "PORT=6789"
if not defined HOST set "HOST=127.0.0.1"
if not defined APP set "APP=tranphuc8a/quan-ly-chi-tieu"
set "URL=http://127.0.0.1:%PORT%/webapp/%APP%/"

cd /d "%BE%" || goto :loi

set "PYSYS="
where py >nul 2>nul && set "PYSYS=py -3"
if not defined PYSYS where python >nul 2>nul && set "PYSYS=python"
if not defined PYSYS (
  echo Khong tim thay Python 3. Cai Python 3.11+ tu https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^) roi chay lai.
  goto :loi
)

if not exist ".venv\Scripts\python.exe" (
  echo ^> Tao moi truong Python o %BE%\.venv ...
  %PYSYS% -m venv .venv || goto :loi
)
set "PY=%BE%\.venv\Scripts\python.exe"

rem Chi cai lai thu vien khi requirements.txt doi (so sanh ma bam SHA-256)
for /f "skip=1 tokens=* delims=" %%H in ('certutil -hashfile requirements.txt SHA256 ^| findstr /v ":"') do if not defined NOWSHA set "NOWSHA=%%H"
set "NOWSHA=%NOWSHA: =%"
set "OLDSHA="
if exist ".venv\.requirements.sha256" set /p OLDSHA=<".venv\.requirements.sha256"
if not "%OLDSHA%"=="%NOWSHA%" (
  echo ^> Cai thu vien ^(lan dau hoac requirements.txt doi^) ...
  "%PY%" -m pip install --quiet --upgrade pip
  "%PY%" -m pip install --quiet -r requirements.txt || goto :loi
  >".venv\.requirements.sha256" echo %NOWSHA%
)

set "PYTHONPATH=%BE%"
set "PYTHONUTF8=1"
if not "%QLCT_DB_THAT%"=="1" (
  if not exist "%BE%\data" mkdir "%BE%\data"
  set "DB_URL=sqlite+aiosqlite:///%BE:\=/%/data/local-dev.db"
  set "MONGO_URI="
  echo ^> Dung SQLite cuc bo: %BE%\data\local-dev.db ^(set QLCT_DB_THAT=1 de dung DB trong .env^)
) else (
  echo ! Dung DB trong backend\fastapi\.env - co the la DB THAT.
)

if not "%NO_BROWSER%"=="1" (
  rem cho may chu san sang (toi da ~60 giay) roi moi mo trinh duyet
  start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){ try{ (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); Start-Process '%URL%'; break }catch{ Start-Sleep -Milliseconds 500 } }"
)

echo ^> May chu: http://%HOST%:%PORT%   ·   ung dung: %URL%
echo   ^(Ctrl+C de dung^)
"%PY%" -m uvicorn src.main:app --host %HOST% --port %PORT%
if errorlevel 1 goto :loi
goto :eof

:loi
echo.
echo Loi. Xem thong bao phia tren.
pause
exit /b 1
