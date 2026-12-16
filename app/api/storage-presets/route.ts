// ============================================================
// app/api/storage-presets/route.ts - 保存パターン（共通パターン）の取得・保存（2026-12-16新設）
// ============================================================
// GET  : 共通パターンの一覧。
//        ?recipeIds=a,b,c  … 指定したレシピの「標準の値」と「レシピごとの上書き」も返す（ラベル印刷画面用）
//        ?recipeIds=all    … 自分の表示中のレシピすべて（まとめて印刷画面用）
// PUT  : 共通パターンの一覧を丸ごと保存（設定画面）。並び順は配列の順番。
// 値の決め方・項目の意味は lib/storage-pattern.ts を参照。

import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { sanitizePresets, sanitizeVariants, MAX_STORAGE_PRESETS, type StorageBase, type StorageVariant } from '@/lib/storage-pattern';

export async function GET(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { storagePresets: true } });
  const presets = sanitizePresets(user?.storagePresets);

  const param = new URL(request.url).searchParams.get('recipeIds') ?? '';
  const recipes: Record<string, { base: StorageBase; variants: StorageVariant[] }> = {};
  if (param) {
    const ids = param === 'all' ? null : param.split(',').map(s => s.trim()).filter(Boolean).slice(0, 1000);
    const rows = await prisma.recipe.findMany({
      where: ids ? { userId: session.user.id, id: { in: ids } } : { userId: session.user.id, isActive: true },
      select: { id: true, storageMethod: true, storageMethodEn: true, printComment: true, shelfLifeType: true, shelfLifeDays: true, storageVariants: true },
    });
    for (const r of rows) {
      recipes[r.id] = {
        base: { storageMethod: r.storageMethod, storageMethodEn: r.storageMethodEn, printComment: r.printComment, shelfLifeType: r.shelfLifeType, shelfLifeDays: r.shelfLifeDays },
        variants: sanitizeVariants(r.storageVariants),
      };
    }
  }
  return NextResponse.json({ success: true, data: { presets, recipes } });
}

export async function PUT(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const input = Array.isArray(body?.presets) ? body.presets : null;
  if (!input) return NextResponse.json({ success: false, error: '保存する内容がありません' }, { status: 400 });
  if (input.length > MAX_STORAGE_PRESETS) {
    return NextResponse.json({ success: false, error: `保存パターンは${MAX_STORAGE_PRESETS}件まで登録できます` }, { status: 400 });
  }
  // 新しく追加したもの（idが無い）には id を振る。名前が空のものは保存しない
  const withIds = input.map((p: any) => ({ ...p, id: typeof p?.id === 'string' && p.id ? p.id : randomUUID() }));
  const names = withIds.map((p: any) => String(p?.name ?? '').trim()).filter(Boolean);
  if (new Set(names).size !== names.length) {
    return NextResponse.json({ success: false, error: '同じ名前のパターンがあります。名前を変えてください' }, { status: 400 });
  }
  const presets = sanitizePresets(withIds);
  await prisma.user.update({ where: { id: session.user.id }, data: { storagePresets: presets as any } });
  return NextResponse.json({ success: true, data: { presets } });
}
