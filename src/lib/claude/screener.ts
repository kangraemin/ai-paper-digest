import { runClaude } from './runner';

const PAPER_SCREEN_PROMPT = `You are a strict filter for an AI digest. The audience is software developers who build products with AI.

PASS ONLY if the paper directly enables a developer to improve their prompting, AI workflows, or agent design TODAY. The bar is high.

PASS only if ALL of these are true:
- The technique/finding is immediately applicable without model training or infra setup
- A developer can change their prompting or tool usage based on this paper
- The insight is non-obvious and not already common knowledge

PASS examples:
- Novel prompting technique with clear before/after results
- Security vulnerability a developer must defend against (prompt injection, jailbreak)
- Agent design pattern a developer can implement this week
- Finding that changes how developers should structure AI workflows

REJECT everything else, including:
- Fine-tuning, RLHF, model training, model architecture
- RAG infrastructure, vector databases, embedding optimization
- Inference optimization, serving, scaling, hardware
- Benchmarks and evaluations without actionable takeaways
- Domain-specific applications (medical, legal, robotics, finance, education)
- Theoretical analysis, mathematical proofs, formal verification
- Datasets, data collection, annotation methodology
- Multi-modal research (vision, audio, video) unless directly about prompting
- Any paper where the main contribution requires compute > a single API call

When in doubt, REJECT. Only 1 in 10 papers should pass.

Rate score 1-10 only if PASS (10 = apply tomorrow, 7 = apply this week, below 7 = borderline).

Title: {title}
Abstract: {abstract}

Answer in JSON only: {"pass": true/false, "score": 1-10, "reason": "one line explanation"}`;

const HN_SCREEN_PROMPT = `You are a filter for an AI/dev digest. The audience is developers who BUILD software with AI.

The key question: "Will a developer learn something actionable from this post?"

PASS if the post is:
- Technical tutorial, guide, or deep dive on AI tools (Claude, GPT, Gemini, open-source LLMs)
- Developer workflow or productivity with AI (coding assistants, agents, IDE integration)
- AI engineering practice (RAG, prompting, eval, deployment, fine-tuning, embeddings)
- Security vulnerability or incident affecting developer tools
- Open source AI project with technical substance
- Benchmark or comparison with technical analysis
- Real-world experience report with lessons learned

REJECT if the post is:
- Pure news/announcement with no technical depth ("X raised $NB", "Y launched Z")
  Exception: Official releases or major updates of core AI models/products (Claude, GPT, Gemini, Llama, Mistral, Grok, etc.) PASS even without technical depth — developers need to know these exist.
- AI politics, regulation, policy, ethics debate
- Opinion essay or hot take without technical content
- CEO quotes, executive drama, company gossip
- General AI hype or doom ("AI will replace X", "AI makes you Y")
- Non-developer audience (business strategy, investing, legal)
- Job postings or hiring threads
- Duplicate of another post

When in doubt, REJECT. Quality over quantity.

Rate score 1-10 if PASS (10 = apply tomorrow, 6 = interesting but less urgent).

Title: {title}
Content preview: {abstract}

If content preview is fewer than 100 characters or clearly contains no substantive information (e.g., only Reddit UI text like "[link] [comments]"), REJECT.

Answer in JSON only: {"pass": true/false, "score": 1-10, "reason": "one line explanation"}`;

const REDDIT_SCREEN_PROMPT = `You are a filter for an AI digest aimed at people who use Claude/Gemini/ChatGPT daily — general users, not engineers.

PASS only if the post is:
- A practical tip or workflow a regular AI user can apply immediately
- Real user experience with AI tools (prompting techniques, workflows, productivity)
- Useful comparison or guide about AI assistants (Claude, ChatGPT, Gemini)
- Actionable advice on getting better results from AI tools

REJECT if the post is:
- Meme, joke, screenshot with no substance, or reaction post
- Pure news or announcement repost with no technical insight
- AI politics, regulation, or ethics debate
- Rant, complaint, or drama without actionable content
- "AI will replace X" opinion pieces or doom/hype posts
- Low-effort question that can be answered by reading the docs
- Duplicate or repost

Rate score 1-10 if PASS (10 = apply tomorrow, 6 = useful but less urgent).

Title: {title}
Post content: {abstract}

If post content is fewer than 100 characters or contains no actual information, REJECT immediately.

Answer in JSON only: {"pass": true/false, "score": 1-10, "reason": "one line explanation"}`;

const SCREEN_SCHEMA = {
  type: 'object',
  properties: { pass: { type: 'boolean' }, score: { type: 'integer' }, reason: { type: 'string' } },
  required: ['pass', 'score', 'reason'],
  additionalProperties: false,
};

function templateFor(source: 'paper' | 'hn' | 'reddit') {
  return source === 'reddit' ? REDDIT_SCREEN_PROMPT : source === 'hn' ? HN_SCREEN_PROMPT : PAPER_SCREEN_PROMPT;
}

const GROUP_SIZE = 20;
const GROUP_SCHEMA = {
  type: 'object',
  properties: { results: { type: 'array', items: {
    type: 'object',
    properties: { n: { type: 'integer' }, ...SCREEN_SCHEMA.properties },
    required: ['n', ...SCREEN_SCHEMA.required],
    additionalProperties: false,
  } } },
  required: ['results'],
  additionalProperties: false,
};

// claude -p는 하루 호출 수가 정해져 있어 한 편씩 묻지 못한다 → 20편씩 묶어 묻는다. 답이 빠진 글은 결과에서 뺀다.
async function screenGroup(group: { id: string; title: string; abstract: string }[], source: 'paper' | 'hn' | 'reddit') {
  const rules = templateFor(source).split('\nTitle: {title}')[0];
  const items = group.map((p, i) => `<item n="${i + 1}">\nTitle: ${p.title}\nContent: ${p.abstract.slice(0, 2000)}\n</item>`).join('\n');
  const text = await runClaude(
    `${rules}\n\nJudge each of the ${group.length} items below on its own. Return one result per item, with its n.${source === 'paper' ? '' : ' REJECT items whose content has no substantive information.'}\n\n${items}`,
    { model: 'haiku', timeout: 300_000, effort: 'low', schema: GROUP_SCHEMA },
  );
  const { results } = JSON.parse(text) as { results: { n: number; pass: boolean; score: number; reason: string }[] };
  return results.filter(r => group[r.n - 1]).map(r => ({ id: group[r.n - 1].id, pass: r.pass, score: r.score, reason: r.reason }));
}

export async function screenPaper(title: string, abstract: string, source: 'paper' | 'hn' | 'reddit' = 'paper'): Promise<{ pass: boolean; score: number; reason: string }> {
  const prompt = templateFor(source).replace('{title}', title).replace('{abstract}', abstract);
  // 구조화 출력이라 파싱 실패가 없다. 실패(오류)는 던져서 screenBatch가 결과에서 빼게 한다(0점 탈락과 구분).
  const text = await runClaude(prompt, { model: 'haiku', timeout: 60000, effort: 'low', schema: SCREEN_SCHEMA });
  const r = JSON.parse(text);
  return { pass: r.pass, score: r.score, reason: r.reason };
}

export async function screenBatch(
  papers: { id: string; title: string; abstract: string }[],
  concurrency = 3,
  source: 'paper' | 'hn' | 'reddit' = 'paper'
): Promise<Map<string, { pass: boolean; score: number; reason: string }>> {
  const results = new Map<string, { pass: boolean; score: number; reason: string }>();
  if (!process.env.ANTHROPIC_API_KEY) {
    for (let i = 0; i < papers.length; i += GROUP_SIZE) {
      try {
        for (const { id, ...r } of await screenGroup(papers.slice(i, i + GROUP_SIZE), source)) results.set(id, r);
      } catch (e) {
        console.error('  [screening] 실패:', (e as Error).message);
        process.exitCode = 1; // 한도에 걸려 아무것도 못 고른 날을 성공으로 끝내지 않는다
      }
      console.log(`  스크리닝 ${Math.min(i + GROUP_SIZE, papers.length)}/${papers.length}`);
    }
    return results;
  }
  for (let i = 0; i < papers.length; i += concurrency) {
    const batch = papers.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map(p => screenPaper(p.title, p.abstract, source).then(r => ({ id: p.id, ...r })))
    );
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        results.set(result.value.id, { pass: result.value.pass, score: result.value.score, reason: result.value.reason });
      } else {
        console.error('  [screening] 실패:', (result.reason as Error).message);
      }
    }
    console.log(`  스크리닝 ${Math.min(i + concurrency, papers.length)}/${papers.length}`);
    if (i + concurrency < papers.length) await new Promise(r => setTimeout(r, 1000));
  }
  return results;
}
