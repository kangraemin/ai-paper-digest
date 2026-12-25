# AI Paper Digest

**매일 쏟아지는 AI 논문과 커뮤니티 글 중 개발자가 읽을 만한 몇 개만 골라, 어떻게 써먹는지까지 한국어와 영어로 정리하는 사이트예요.**

[paper-digest.app](https://paper-digest.app) · [RSS](https://paper-digest.app/api/rss?lang=ko) · [English README](README.md)

![홈 화면: 날짜별로 묶인 카드에 주제, 출처, 제목, 한 줄 요약이 보인다](docs/screenshot-ko.png)

<sub>2026년 3월 화면이에요. 상단 메뉴와 주제 필터는 그 뒤로 바뀌었어요.</sub>

> **현재 상태 (2026-12-25):** 다시 매일 돌아요. Claude API 키가 막혀서 11월 24일부터 12월 24일까지는 요약이 없고, 그 기간은 채우지 않았어요. 지금은 Reddit이 수집을 막고 있어서 새 커뮤니티 글은 Hacker News에서만 와요.

## 무엇을 볼 수 있나요

- **짧은 목록.** arXiv, Hugging Face, Hacker News, Reddit에서 논문은 평일 최대 2편, 커뮤니티 글은 하루 최대 10개만 골라요.
- **행동으로 끝나는 요약.** 한 줄 요약, 읽으면 좋은 사람, 핵심 원리, 근거, 적용 방법, 용어 풀이가 있고, 따라 해 볼 만하면 복사해서 쓰는 예시도 붙어요.
- **두 언어.** 모든 글이 `/ko`와 `/en`에 있어요.
- **받아보는 방법 여러 가지.** 사이트, RSS, 이메일 뉴스레터, Slack 채널로 볼 수 있어요.
- 검색, 주제 페이지 12개, 주간·월간 주제별 글 수, 내 브라우저에만 저장되는 북마크도 있어요.

실제 글 예시 ([arXiv 2611.26957](https://paper-digest.app/ko/papers/2611.26957)):

> **멀티 에이전트 파이프라인에서 근거 없는 주장 전파를 막는 Provenance-Aware 프레임워크**
>
> *한 줄 요약:* 주장에 출처·근거·전달 이력을 붙여 넘겼더니 5단계 뒤 의미 보존이 31%→96%
>
> *적용 방법:* 에이전트 간 전달 포맷을 JSON으로 바꾸기. 오늘 요약 체인 하나를 골라 텍스트 대신 claim, support_status, source, evidence, history 필드로 넘겨라.

## 어떻게 돌아가나요

```mermaid
flowchart LR
  A["arXiv 100 · HF 40"] --> S1["Claude Haiku 선별<br/>7점 이상, 최대 2편"]
  B["HN top 200 · Reddit 150"] --> S2["Claude Haiku 선별<br/>6점 이상, 최대 10개"]
  S1 --> C["Claude Sonnet<br/>한 번 호출로 한·영"]
  S2 --> C
  C --> DB[("Turso (SQLite)")]
  DB --> W["Cloudflare Workers의 Next.js"]
  DB --> N["이메일 뉴스레터"]
  DB --> K["Slack, 한 번에 한 개"]
```

[`daily-local.sh`](scripts/daily-local.sh)가 매일 07:00(한국 시간)에 운영자의 맥에서 돌아요. 수집과 요약을 마치면 GitHub의 [`collect.yml`](.github/workflows/collect.yml)을 불러 재배포와 뉴스레터를 맡겨요. 요약을 Claude Code 구독(`claude -p`)으로 하기 때문에 맥에서 돌고, 하루 30번까지만 불러요. 최근 3일 안에 모은 글만 요약해요. arXiv 발표가 없는 주말(UTC 기준)에는 논문을 건너뛰어요.

## 코드에서 볼 만한 곳

**싼 모델이 비싼 모델의 읽을거리를 골라요.** Haiku는 제목과 초록(또는 본문 앞부분)만 보고 판단하고, 기준은 [논문, Hacker News, Reddit](src/lib/claude/screener.ts)이 각각 달라요. 논문 기준은 모델 학습이 필요한 연구를 떨어뜨리고, 10편 중 1편만 통과시키라고 지시해요. Hacker News에서 500점 이상 받은 글은 [이 판정을 건너뛰고](scripts/collect-community.ts) 바로 통과해요. 판정은 15일 동안 저장해 두고 다시 써요. API 호출이 실패한 글은 탈락으로 기록하지 않아서 다음 실행 때 다시 볼 수 있어요.

**한 번 호출로 두 언어를 써요.** 한국어와 영어를 하나의 [JSON 스키마 응답](src/lib/claude/prompts-v2.ts)으로 함께 받아서 번역 단계가 따로 없어요. 프롬프트는 원문에 없는 수치와 주장을 금지하고, 댓글 반응과 원문 내용을 나눠 적게 해요.

**잘못된 결과를 정상처럼 올리지 않아요.** 중간에 잘리거나 모델이 거절한 응답은 [오류로 처리](src/lib/claude/anthropic.ts)해요. 내용이 부족하다고 판정된 글은 억지로 채우지 않고 지워요. 논문은 요약 전에 [PDF에서 참고문헌 목록을 빼요](src/lib/pdf-fetcher.ts). 뒤에 오는 부록은 제목을 알아본 경우에만 남겨요.

**옛 페이지 캐시가 저절로 지워져요.** 캐시 키에 빌드 번호가 들어가서 배포할 때마다 옛 캐시가 남았고, Cloudflare KV가 3주도 안 돼 0.19GB에서 4.28GB로 불었어요. 지금은 14일 뒤 지워지는 [R2 저장소와 지역 캐시](open-next.config.ts)를 써요. 페이지가 계속 캐시 가능한 상태로 나가는지는 [브라우저 테스트](e2e/static-cache.spec.ts)로 확인해요.

**Slack 한 곳이 고장 나도 나머지는 계속 받아요.** 한 번에 한 개씩, 하루 최대 15개를 보내요. [예약 실행 스크립트](scripts/send-slack-drip.ts)는 권한이 취소된 곳을 지우고 나머지에 계속 보내요. 별도로 있는 [HTTP 경로](src/app/api/cron/slack-drip/route.ts)는 서로 다른 10일에 걸쳐 실패한 곳도 정리하지만, 예약 실행에는 쓰이지 않아요.

## 로컬 실행

Node.js 20 이상과 [Turso](https://turso.tech) 데이터베이스가 필요해요. 수집과 요약에는 Anthropic API 키나 로그인된 [Claude Code](https://code.claude.com/docs)도 있어야 해요.

```bash
git clone https://github.com/kangraemin/ai-paper-digest.git
cd ai-paper-digest
npm install
cp .env.example .env              # 값을 채워 넣기
set -a; source .env; set +a       # 아래 명령들이 이 변수를 읽어요
npx drizzle-kit push              # 테이블 만들기
npm run dev                       # http://localhost:3000
```

처음에는 목록이 비어 있어요. 아래 명령으로 채우며, API 요금이 들어요.

```bash
npx tsx scripts/collect-papers.ts       # UTC 주말에는 바로 끝나요
npx tsx scripts/collect-community.ts
npx tsx scripts/digest-community.ts     # HN·Reddit 글 요약
npx tsx scripts/summarize.ts            # 논문 요약
```

| 환경변수 | 쓰이는 곳 |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | 전체 |
| `ANTHROPIC_API_KEY` | 선별과 요약. 비워 두면 `claude -p`를 써요 |
| `SITE_URL`, `NEXT_PUBLIC_SITE_URL` | 메시지와 페이지의 링크 |
| `RESEND_API_KEY` | 뉴스레터 |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`, `NEXT_PUBLIC_SLACK_CLIENT_ID` | Slack 추가 버튼 |
| `CRON_SECRET` | Slack 발송과 캐시 갱신 경로 |
| `CLOUDFLARE_API_TOKEN` | CI 배포 |

직접 배포하려면 [`wrangler.jsonc`](wrangler.jsonc)의 계정, 도메인, 버킷을 바꾸고 `npx wrangler login`으로 로그인한 뒤 `npm run cf:deploy`를 실행하세요. 이 스크립트는 macOS의 wrangler 로그인 파일 위치를 읽어요.

## 폴더 구조

```
src/app/[lang]/    화면: 목록, 글, 주제, 트렌드, 북마크, Slack 설치
src/app/api/       글, 검색, 트렌드, RSS, 뉴스레터, Slack
src/lib/claude/    선별 기준, 요약 프롬프트와 스키마, API 호출
src/lib/{arxiv,hacker-news,reddit}/   출처별 수집 코드
scripts/           수집, 요약, 뉴스레터, 배포
.github/workflows/ 매일 작업, Slack 발송, 재배포
```

## 테스트와 알려진 한계

- `npx playwright test`로 `e2e/`의 브라우저 테스트 11개를 데스크톱과 휴대폰 크기로 돌려요. 그중 3개는 DB에 특정 글(`hn_47301085`)이 있어야 해요. 캐시 헤더 테스트는 운영 빌드(`npm run build && npm start`)에서 돌려야 해요.
- `scripts/__tests__/`에 Vitest용 테스트가 52개 더 있지만 `package.json`에 Vitest가 빠져 있어요. 일부는 Reddit에 직접 접속해요.
- 영어 RSS는 제목만 영어이고 요약은 아직 한국어예요.
- `scripts/pipeline.ts`는 없어진 파일을 불러요. 위의 명령을 쓰세요.
- `.env.example`의 `REDDIT_*` 값은 쓰이지 않아요. Reddit은 공개 RSS와 JSON 페이지로 읽어요.

Next.js 15, React 19, TypeScript, Drizzle ORM, Tailwind CSS 4로 만들었어요. 버그 제보와 PR은 [Issues](../../issues)로 보내 주세요.
