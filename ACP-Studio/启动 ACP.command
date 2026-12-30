#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1 || ! python3 -IB -c 'import sys;sys.exit(sys.version_info<(3,9))'; then
  printf '%s\n' 'ACP 需要 Python 3.9 或更新版本。请安装后再打开。'
  read -r reply
  exit 1
fi
exec python3 -EsB acp.py --open
