#!/usr/bin/env bash
# 서버에서 코드 업데이트: 최신 코드 받기 → 설치 → 테스트 → 재시작 → 동작 확인
#   bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
npm test
sudo systemctl restart lost-and-found
sleep 2
PORT="$(grep -E '^PORT=' .env | cut -d= -f2)"
curl -fsS "http://127.0.0.1:${PORT:-8000}/api/health" && echo " 재시작 완료 ($(git rev-parse --short HEAD))"
