#!/bin/bash
# 매일 수집·요약을 Claude Code 구독(claude -p)으로 돌리고, 끝나면 GitHub Actions에 배포·뉴스레터를 맡긴다.
# 사용법: bash scripts/daily-local.sh [--no-newsletter]
# 예약: launchd가 매일 07:00 KST에 부른다. API 키 없이 돌아가므로 Claude Code에 로그인된 컴퓨터가 필요하다.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/bin:/bin"

LOCK=.cache/daily.lock
mkdir -p .cache
if ! mkdir "$LOCK" 2>/dev/null; then echo "이미 돌고 있다($LOCK)"; exit 1; fi
trap 'rm -rf "$LOCK"' EXIT

set -a; source .env; set +a
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL

# CLAUDE_P_MAX=30: 하루 전체 상한. 선별 약 10회 + 커뮤니티 최대 10회 + 논문 최대 2회
export CLAUDE_P_MAX=30
export CLAUDE_P_COUNT_FILE="$PWD/.cache/claude-p-$(date +%F).count"
find .cache -name 'claude-p-*.count' -mtime +7 -delete

failed=""
for step in collect-papers collect-community digest-community summarize; do
  echo "=== $step $(date '+%F %T')"
  npx tsx "scripts/$step.ts" || failed="$failed $step"
done
echo "claude -p $(cat "$CLAUDE_P_COUNT_FILE" 2>/dev/null || echo 0)회"

newsletter=true
[ "${1:-}" = "--no-newsletter" ] && newsletter=false
gh workflow run collect.yml --ref main -f newsletter=$newsletter || failed="$failed deploy"

if [ -n "$failed" ]; then
  echo "실패:$failed"
  # 알림 스크립트가 있으면 보낸다(.env의 NOTIFY_CMD, 첫 인자로 글을 받는다)
  if [ -n "${NOTIFY_CMD:-}" ]; then
    $NOTIFY_CMD "AI 논문 사이트 오늘 작업 실패
- 멈춘 단계는$failed 이에요."
  fi
  exit 1
fi
