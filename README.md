# AI Paper Digest

**A bilingual (English/Korean) site that picks the few AI papers and community posts worth a developer's time each day, and explains how to use them.**

[paper-digest.app](https://paper-digest.app) · [RSS](https://paper-digest.app/api/rss?lang=en) · [한국어 README](README.ko.md)

![Home feed: date-grouped cards, each with a topic tag, a source tag, the title and a one-line takeaway](docs/screenshot-en.png)

<sub>Screenshot from March 2026; the header and topic filters have changed since.</sub>

> **Status (25 Dec 2026):** running again. No summaries were written from 24 Nov to 24 Dec because the Claude API key had stopped working; those days were not filled in. Reddit is currently refusing the collector, so new community posts come from Hacker News only.

## What you get

- **A short feed, not a firehose.** At most 2 papers per weekday and 10 community posts per day, from arXiv, Hugging Face, Hacker News and Reddit.
- **Summaries that end in an action.** Each page has a one-line takeaway, who should read it, how it works, the evidence, how to apply it, a snippet to try when one makes sense, and a glossary.
- **Both languages.** Every page exists under `/en` and `/ko`.
- **Several ways to follow it:** the site, RSS, an email newsletter, or a Slack channel.
- Search, 12 topic pages, weekly/monthly topic counts, and bookmarks kept in your own browser.

A real entry, for [arXiv 2611.26957](https://paper-digest.app/en/papers/2611.26957):

> **Tracking and Limiting Unsupported Claim Propagation in Multi-Agent LLM Systems**
>
> *TL;DR:* Passing claims with source, evidence and history kept equivalence at 5 agent stages at 96% versus 31%.
>
> *How to apply:* Switch inter-agent handoff to JSON. Pick one summarization chain today and pass claim, support_status, source, evidence and history fields instead of plain text.

## How it works

```mermaid
flowchart LR
  A["arXiv 100 · HF 40"] --> S1["Claude Haiku screen<br/>score ≥ 7, max 2"]
  B["HN top 200 · Reddit 150"] --> S2["Claude Haiku screen<br/>score ≥ 6, max 10"]
  S1 --> C["Claude Sonnet<br/>one call, KO + EN"]
  S2 --> C
  C --> DB[("Turso (SQLite)")]
  DB --> W["Next.js on Cloudflare Workers"]
  DB --> N["Email newsletter"]
  DB --> K["Slack, one item at a time"]
```

[`daily-local.sh`](scripts/daily-local.sh) runs every day at 07:00 KST on the maintainer's Mac. It collects and summarizes, then starts [`collect.yml`](.github/workflows/collect.yml) on GitHub to redeploy and send the newsletter. The Mac is there because summaries run on a Claude Code subscription (`claude -p`), capped at 30 calls a day. Only items collected in the last 3 days are summarized. Papers are skipped on UTC weekends, when arXiv announces nothing new.

## Worth a look in the code

**A cheap model decides what the expensive model reads.** Haiku sees only the title plus an abstract or preview, and there are three separate rubrics: [papers, Hacker News and Reddit](src/lib/claude/screener.ts). The paper rubric rejects anything that needs model training and tells the model that only 1 in 10 should pass. Hacker News posts with 500 or more points [skip this check](scripts/collect-community.ts). Verdicts are cached for 15 days. A failed API call is not recorded as a rejection, so that item can be judged again on the next run.

**One call writes both languages.** Korean and English come back together in a single [JSON-schema response](src/lib/claude/prompts-v2.ts), so there is no separate translation step. The prompt forbids numbers and claims that are not in the source, and keeps community reactions apart from what the article itself says.

**Bad output is not published as if it were good.** Truncated and refused responses [raise errors](src/lib/claude/anthropic.ts). Items the model marks as having too little content are deleted instead of padded out. For papers, the reference list is [cut from the PDF text](src/lib/pdf-fetcher.ts) before summarizing. An appendix after it is kept when its heading is recognized.

**A page cache that cleans up after itself.** Cache keys include the build ID, so every deploy left old entries behind; Cloudflare KV grew from 0.19 GB to 4.28 GB in under three weeks. The cache now lives in [R2 with a regional layer](open-next.config.ts), on a bucket with a 14-day expiry rule. A [browser test](e2e/static-cache.spec.ts) checks that pages still go out with cacheable headers.

**Slack delivery survives broken workspaces.** One item goes out per run, up to 15 a day. The [scheduled script](scripts/send-slack-drip.ts) removes revoked tokens and carries on with the other workspaces. A separate [HTTP route](src/app/api/cron/slack-drip/route.ts) also drops a workspace that fails on 10 different days, but the schedule does not use it.

## Run locally

You need Node.js 20+, a [Turso](https://turso.tech) database, and either an Anthropic API key or a logged-in [Claude Code](https://code.claude.com/docs) for collecting and summarizing.

```bash
git clone https://github.com/kangraemin/ai-paper-digest.git
cd ai-paper-digest
npm install
cp .env.example .env              # fill in your values
set -a; source .env; set +a       # the commands below read these variables
npx drizzle-kit push              # create the tables
npm run dev                       # http://localhost:3000
```

The feed is empty until you fill it. These calls cost API credits:

```bash
npx tsx scripts/collect-papers.ts       # exits early on UTC weekends
npx tsx scripts/collect-community.ts
npx tsx scripts/digest-community.ts     # summarize HN and Reddit items
npx tsx scripts/summarize.ts            # summarize papers
```

| Variable | Needed for |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | everything |
| `ANTHROPIC_API_KEY` | screening and summaries; leave it empty to use `claude -p` |
| `SITE_URL`, `NEXT_PUBLIC_SITE_URL` | links in messages and pages |
| `RESEND_API_KEY` | newsletter |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`, `NEXT_PUBLIC_SLACK_CLIENT_ID` | "Add to Slack" |
| `CRON_SECRET` | the Slack delivery and cache refresh routes |
| `CLOUDFLARE_API_TOKEN` | deploying from CI |

To deploy your own copy, change the account, domain and bucket in [`wrangler.jsonc`](wrangler.jsonc), log in with `npx wrangler login`, then run `npm run cf:deploy`. The script reads the login from the path wrangler uses on macOS.

## Project layout

```
src/app/[lang]/    pages: feed, paper, topics, trends, bookmarks, Slack install
src/app/api/       papers, search, trends, RSS, newsletter, Slack
src/lib/claude/    screening rubrics, summary prompt and schema, API client
src/lib/{arxiv,hacker-news,reddit}/   source clients
scripts/           collect, summarize, newsletter, deploy
.github/workflows/ daily pipeline, Slack delivery, redeploy
```

## Tests and known gaps

- `npx playwright test` runs the 11 browser tests in `e2e/` at desktop and phone size. Three of them need a specific article (`hn_47301085`) in the database. The cache-header test needs a production build (`npm run build && npm start`).
- `npm test` runs the Vitest cases in `scripts/__tests__/`. Some of them call Reddit directly, so two of them fail when Reddit refuses the request.
- The English RSS feed has English titles, but its summaries are still in Korean.
- `scripts/pipeline.ts` calls a file that no longer exists. Use the commands above.
- The `REDDIT_*` entries in `.env.example` are unused; Reddit is read through its public RSS and JSON pages.

Built with Next.js 15, React 19, TypeScript, Drizzle ORM and Tailwind CSS 4. Bug reports and pull requests are welcome in [Issues](../../issues).
