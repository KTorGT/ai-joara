#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "$0")"

echo ""
echo "  =========================================="
echo "             J O A R A  로컬 서재"
echo "  =========================================="
echo ""

if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(+process.versions.node.split(".")[0] < 22 ? 1 : 0)'; then
  echo "  [안내] Node.js 22 이상이 필요합니다."
  echo "  Termux: pkg install nodejs-lts"
  exit 1
fi

echo "  서재를 여는 중입니다. 잠시 후 브라우저가 열려요!"
echo "  종료하려면 Ctrl+C 를 누르세요."
echo ""
exec node server.mjs --open
