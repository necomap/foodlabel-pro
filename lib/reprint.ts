// ============================================================
// lib/reprint.ts - 刷り直し（印刷枚数・在庫に数えない印刷）の判定（2026-12-29新設・サーバー専用）
// ============================================================
// 紙づまりやキャンセルで刷り直したときに、枚数と在庫が二重に数えられないようにする。
// アプリからは実際に紙が出たかどうか分からないため、利用者に「刷り直しか」を選んでもらう。
// 数えずに何枚も印刷できてしまわないよう、次の範囲に限る（判定・記録はすべてサーバー側）。
//   - ラベルの内容（品名・原材料・期限・保存方法など）が前回とまったく同じ
//   - 元の印刷から30分以内
//   - 元の印刷枚数まで（合計）。超えた分は通常どおり数える
// 用紙・文字サイズ・レイアウトだけの変更は「同じ内容」とみなす。
import { createHash } from 'crypto';
import { prisma } from './db';
import type { LabelContent } from '@/types';

const REPRINT_MINUTES = 30;

/** 'ask'=刷り直しの可能性があれば印刷せずに知らせる / 'yes'=刷り直し / 'no'=新しい印刷（未指定も同じ） */
export type ReprintMode = 'ask' | 'yes' | 'no';
export const parseReprintMode = (v: unknown): ReprintMode => (v === 'ask' || v === 'yes' ? v : 'no');

export const labelContentKey = (content: LabelContent): string =>
  createHash('sha256').update(JSON.stringify(content)).digest('hex');

export interface ReprintAllocation {
  /** items と同じ順の、数えずに印刷できる枚数 */
  free: number[];
  totalFree: number;
  /** 元の印刷ログID → そこから使う枚数 */
  uses: Map<string, number>;
}

export async function allocateReprints(
  userId: string, items: Array<{ recipeId: string; contentKey: string; count: number }>,
): Promise<ReprintAllocation> {
  const none: ReprintAllocation = { free: items.map(() => 0), totalFree: 0, uses: new Map() };
  const since = new Date(Date.now() - REPRINT_MINUTES * 60 * 1000);
  let logs: Array<{ id: string; recipeId: string | null; contentKey: string; remaining: number }>;
  try {
    logs = await prisma.$queryRaw`
      SELECT id::text AS id, "recipeId", "contentKey", ("printCount" - "reprintedCount")::int AS remaining
      FROM label_print_logs
      WHERE "userId" = ${userId} AND "createdAt" >= ${since}
        AND "contentKey" IS NOT NULL AND "printCount" > "reprintedCount"
      ORDER BY "createdAt" DESC
    ` as typeof logs;
  } catch (e) {
    console.warn('reprint lookup error:', e);   // 調べられないときは新しい印刷として扱う（印刷は止めない）
    return none;
  }
  const uses = new Map<string, number>();
  const free = items.map(it => {
    let need = it.count;
    for (const log of logs) {
      if (need <= 0) break;
      if (log.recipeId !== it.recipeId || log.contentKey !== it.contentKey || log.remaining <= 0) continue;
      const n = Math.min(need, log.remaining);
      log.remaining -= n; need -= n;
      uses.set(log.id, (uses.get(log.id) ?? 0) + n);
    }
    return it.count - need;
  });
  return { free, totalFree: free.reduce((a, b) => a + b, 0), uses };
}

/** 刷り直し分を記録する。ほかの画面で同時に使われて足りなくなっていたら、何も記録せず false を返す */
export async function consumeReprints(userId: string, uses: Map<string, number>): Promise<boolean> {
  const done: Array<[string, number]> = [];
  for (const [id, n] of Array.from(uses)) {
    const updated = await prisma.$executeRaw`
      UPDATE label_print_logs SET "reprintedCount" = "reprintedCount" + ${n}::int
      WHERE id = ${id}::uuid AND "userId" = ${userId} AND "printCount" - "reprintedCount" >= ${n}::int
    `;
    if (updated === 0) {
      for (const [doneId, m] of done) {
        await prisma.$executeRaw`UPDATE label_print_logs SET "reprintedCount" = "reprintedCount" - ${m}::int WHERE id = ${doneId}::uuid`;
      }
      return false;
    }
    done.push([id, n]);
  }
  return true;
}
