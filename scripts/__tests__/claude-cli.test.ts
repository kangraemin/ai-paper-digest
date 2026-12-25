import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// CLAUDE_P_MAX=5: 진짜 claude는 부르지 않는다. 아래 가짜 실행 파일도 5번에서 멈춘다.
// 가짜 claude: 받은 인자와 본문을 파일에 남기고 정해 둔 답을 돌려준다
function fakeClaude(reply: object, max = '5') {
  const dir = mkdtempSync(join(tmpdir(), 'fake-claude-'));
  const bin = join(dir, 'claude');
  writeFileSync(join(dir, 'reply.json'), JSON.stringify(reply));
  writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n' "$@" > "${dir}/args"\ncat > "${dir}/stdin"\ncat "${dir}/reply.json"\n`);
  chmodSync(bin, 0o755);
  vi.resetModules();
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('CLAUDE_BIN', bin);
  vi.stubEnv('CLAUDE_P_MAX', max);
  vi.stubEnv('CLAUDE_P_COUNT_FILE', join(dir, 'count'));
  return { dir, read: (f: string) => readFileSync(join(dir, f), 'utf8') };
}

afterEach(() => vi.unstubAllEnvs());

const papers = Array.from({ length: 25 }, (_, i) => ({ id: `p${i + 1}`, title: `제목 ${i + 1}`, abstract: '초록' }));

describe('구독 경로', () => {
  it('25편을 두 번에 묶어 묻고, 번호를 원래 글에 맞춘다', async () => {
    const f = fakeClaude({ structured_output: { results: [{ n: 2, pass: true, score: 8, reason: 'r' }, { n: 99, pass: true, score: 9, reason: '없는 번호' }] } });
    const { screenBatch } = await import('../../src/lib/claude/screener');
    const r = await screenBatch(papers);
    expect([...r.keys()]).toEqual(['p2', 'p22']);
    expect(r.get('p2')).toEqual({ pass: true, score: 8, reason: 'r' });
    expect(f.read('count')).toBe('2');
  });

  it('선별이 실패하면 결과에서 빼고 실패 코드를 남긴다', async () => {
    fakeClaude({ is_error: true, result: 'limit' });
    const { screenBatch } = await import('../../src/lib/claude/screener');
    const before = process.exitCode;
    expect((await screenBatch(papers.slice(0, 1))).size).toBe(0);
    expect(process.exitCode).toBe(1);
    process.exitCode = before;
  });

  it('도구를 끈 채로 부른다', async () => {
    const f = fakeClaude({ result: 'ok' });
    const { runClaude } = await import('../../src/lib/claude/runner');
    expect(await runClaude('안녕', { model: 'haiku' })).toBe('ok');
    expect(f.read('args')).toContain('--tools\n\n--strict-mcp-config');
    expect(f.read('stdin')).toBe('안녕');
  });

  it('다른 스크립트가 쓴 횟수까지 합쳐 상한에서 멈춘다', async () => {
    const f = fakeClaude({ result: 'ok' }, '3');
    writeFileSync(join(f.dir, 'count'), '2');
    const { runClaude } = await import('../../src/lib/claude/runner');
    await runClaude('a', { model: 'haiku' });
    await expect(runClaude('b', { model: 'haiku' })).rejects.toThrow('상한 3회');
  });

  it('거절·오류·빈 답을 성공으로 넘기지 않는다', async () => {
    const { parseEnvelope } = await import('../../src/lib/claude/runner');
    expect(() => parseEnvelope('{"stop_reason":"refusal"}', true)).toThrow('model refused');
    expect(() => parseEnvelope('{"is_error":true,"result":"limit"}', true)).toThrow('limit');
    expect(() => parseEnvelope('{"result":"글"}', true)).toThrow('missing');
  });
});
