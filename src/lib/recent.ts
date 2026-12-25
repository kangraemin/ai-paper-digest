import { gte } from 'drizzle-orm';
import { papers } from './db/schema';

// 요약은 최근 3일 안에 모은 글만 한다. 오래 밀린 글을 다시 돌리느라 오늘 글이 뒤로 밀리지 않게 한다.
export const collectedRecently = () =>
  gte(papers.collectedAt, new Date(Date.now() - 3 * 86_400_000).toISOString());
