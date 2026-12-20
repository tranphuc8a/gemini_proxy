#!/usr/bin/env bash
# chay-ung-dung.sh — bấm đúp (hoặc `./chay-ung-dung.sh`) là chạy được cả hệ thống ứng dụng web (Linux / macOS).
#
#   Lần đầu: tự tạo môi trường Python (backend/fastapi/.venv-ubuntu) và cài thư viện; các lần sau chạy ngay.
#   Rồi: mở trình duyệt vào cổng ứng dụng (http://127.0.0.1:6789/webapp/). Ctrl+C (hoặc đóng cửa sổ) để dừng.
#
# AN TOÀN: mặc định dùng CƠ SỞ DỮ LIỆU SQLITE CỤC BỘ (backend/fastapi/data/local-dev.db) và tắt MongoDB,
# KHÔNG chạm vào MySQL/Mongo thật trong backend/fastapi/.env. Muốn dùng DB trong .env: QLCT_DB_THAT=1 ./chay-ung-dung.sh
#
# Biến tuỳ chọn:  PORT=6789  HOST=127.0.0.1 (0.0.0.0 để điện thoại cùng Wi-Fi truy cập)  NO_BROWSER=1 (không mở trình duyệt)
#                 APP=tranphuc8a/quan-ly-chi-tieu (ứng dụng mở sẵn; đổi để mở ứng dụng khác dưới /webapp/)
set -euo pipefail

ROOT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
BE="$ROOT/backend/fastapi"
VENV="$BE/.venv-ubuntu"            # tách khỏi .venv của Windows (README_VENV.md)
PORT="${PORT:-6789}"
HOST="${HOST:-127.0.0.1}"
APP="${APP:-tranphuc8a/quan-ly-chi-tieu}"
URL="http://127.0.0.1:${PORT}/webapp/${APP}/"

pause_on_error() {                  # chạy bằng bấm đúp: giữ cửa sổ để đọc lỗi
  local code=$?
  if [ "$code" -ne 0 ] && [ -t 0 ]; then echo; echo "Lỗi (mã $code). Nhấn Enter để đóng."; read -r _; fi
}
trap pause_on_error EXIT

cd "$BE"

PY_SYS="$(command -v python3 || command -v python || true)"
if [ -z "$PY_SYS" ]; then
  echo "Không tìm thấy Python 3. Cài Python 3.11+ (vd: sudo apt install python3 python3-venv) rồi chạy lại." >&2
  exit 1
fi

if [ ! -x "$VENV/bin/python" ]; then
  echo "▶ Tạo môi trường Python ở $VENV …"
  "$PY_SYS" -m venv "$VENV" || { echo "Tạo venv thất bại. Trên Ubuntu/Debian: sudo apt install python3-venv" >&2; exit 1; }
fi
PY="$VENV/bin/python"

STAMP="$VENV/.requirements.sha256"
NOW_SHA="$(sha256sum requirements.txt | cut -d' ' -f1)"
if [ "$(cat "$STAMP" 2>/dev/null || true)" != "$NOW_SHA" ]; then
  echo "▶ Cài thư viện (lần đầu hoặc requirements.txt đổi) …"
  "$PY" -m pip install --quiet --upgrade pip
  "$PY" -m pip install --quiet -r requirements.txt
  echo "$NOW_SHA" > "$STAMP"
fi

export PYTHONPATH="$BE" PYTHONUTF8=1
if [ "${QLCT_DB_THAT:-0}" != "1" ]; then
  mkdir -p "$BE/data"
  export DB_URL="sqlite+aiosqlite:///$BE/data/local-dev.db"
  export MONGO_URI=""
  echo "▶ Dùng SQLite cục bộ: $BE/data/local-dev.db (đặt QLCT_DB_THAT=1 để dùng DB trong .env)"
else
  echo "⚠ Dùng DB trong backend/fastapi/.env — có thể là DB THẬT."
fi

if [ "${NO_BROWSER:-0}" != "1" ]; then
  (
    for _ in $(seq 1 120); do                                   # chờ máy chủ sẵn sàng tối đa ~60 giây
      if "$PY" - "$PORT" <<'PYEOF' 2>/dev/null
import socket, sys
socket.create_connection(("127.0.0.1", int(sys.argv[1])), 0.5).close()
PYEOF
      then
        if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
        elif command -v open >/dev/null 2>&1; then open "$URL" || true; fi
        exit 0
      fi
      sleep 0.5
    done
  ) &
fi

echo "▶ Máy chủ: http://${HOST}:${PORT}   ·   ứng dụng: $URL"
echo "  (Ctrl+C để dừng)"
exec "$PY" -m uvicorn src.main:app --host "$HOST" --port "$PORT"
