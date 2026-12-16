// ============================================================
// lib/storage-pattern.ts - 保存パターン（焼きたて／冷蔵発送／冷凍発送など）（2026-12-16新設）
// ============================================================
// 同じ商品でも「店頭で焼きたて販売」「冷蔵で発送」「冷凍で発送」で、保存方法・印字コメント・
// 期限（賞味/消費と日数）が変わる。以前はレシピを別々に作って保存していたが、
// 印刷するときにパターンを選ぶだけで切り替えられるようにする。
//
// - 共通パターン：設定画面で登録（users."storagePresets" jsonb）。並び順は配列の順番
// - レシピごとの上書き：レシピ編集画面で、共通パターンごとにそのレシピだけ違う値を入力
//   （recipes."storageVariants" jsonb）。空欄の項目は共通パターンの値を使う
// - 「標準」＝レシピの保存方法・印字コメント・期限（今までどおりの値）
// - 値の決め方：レシピの上書き → 共通パターン → 標準
//   期限の日数がどこにも無ければ標準の日数を使い、daysFromStandard=true で知らせる（画面・警告で注意を出す）
// - 保存方法（英語）は、上書き・共通パターンに英語が無く、保存方法（日本語）が標準から変わっている場合は空にする
//   （標準の英語をそのまま使うと日本語と英語で内容が食い違うため。空なら英語ラベル側で定型文を自動で英訳するか、警告を出す）
// - ラベルの「表示内容の確認記録」（lib/label-check.ts）は、これまでどおり標準の内容で判定する
//
// サーバー（lib/label-build.ts、app/api/storage-presets）と画面（ラベル印刷・まとめて印刷・
// 設定・レシピ編集）の両方から使うので、prisma などサーバー専用のものは import しないこと。
// ============================================================

export type ShelfLifeTypeValue = 'BEST_BEFORE' | 'USE_BY';

/** 設定画面で登録する共通パターン */
export interface StoragePreset {
  id: string;
  name: string;
  storageMethod: string | null;
  storageMethodEn: string | null;
  printComment: string | null;
  shelfLifeType: ShelfLifeTypeValue | null;
  shelfLifeDays: number | null;
}

/** レシピごとの上書き（共通パターン1つにつき1件。空欄の項目は持たない） */
export interface StorageVariant {
  presetId: string;
  storageMethod?: string | null;
  storageMethodEn?: string | null;
  printComment?: string | null;
  shelfLifeType?: ShelfLifeTypeValue | null;
  shelfLifeDays?: number | null;
}

/** 標準（レシピ本体の値） */
export interface StorageBase {
  storageMethod: string | null;
  storageMethodEn: string | null;
  printComment: string | null;
  shelfLifeType: ShelfLifeTypeValue | string | null;
  shelfLifeDays: number | null;
}

export interface ResolvedStorage {
  /** パターン名（標準または見つからないときは null） */
  patternName: string | null;
  /** 指定したパターンが見つかったか（削除済みのパターンを指定した場合は false で標準を使う） */
  found: boolean;
  storageMethod: string | null;
  storageMethodEn: string | null;
  printComment: string | null;
  shelfLifeType: ShelfLifeTypeValue;
  shelfLifeDays: number | null;
  /** パターンを選んだのに日数がどこにも無く、標準の日数を使っている */
  daysFromStandard: boolean;
}

export const MAX_STORAGE_PRESETS = 20;

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};
const days = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(3650, Math.floor(n));
};
const type = (v: unknown): ShelfLifeTypeValue | null => (v === 'BEST_BEFORE' || v === 'USE_BY' ? v : null);

/** DBの値・画面からの入力を共通パターンの配列に整える（名前の無いものは捨てる） */
export function sanitizePresets(raw: unknown): StoragePreset[] {
  if (!Array.isArray(raw)) return [];
  const out: StoragePreset[] = [];
  const seen = new Set<string>();
  for (const p of raw as any[]) {
    if (!p || typeof p !== 'object') continue;
    const name = str(p.name, 30);
    const id = str(p.id, 64);
    if (!name || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, name,
      storageMethod:   str(p.storageMethod, 200),
      storageMethodEn: str(p.storageMethodEn, 200),
      printComment:    str(p.printComment, 300),
      shelfLifeType:   type(p.shelfLifeType),
      shelfLifeDays:   days(p.shelfLifeDays),
    });
    if (out.length >= MAX_STORAGE_PRESETS) break;
  }
  return out;
}

/** DBの値・画面からの入力をレシピの上書きの配列に整える（何も入力していないものは捨てる） */
export function sanitizeVariants(raw: unknown): StorageVariant[] {
  if (!Array.isArray(raw)) return [];
  const out: StorageVariant[] = [];
  const seen = new Set<string>();
  for (const v of raw as any[]) {
    if (!v || typeof v !== 'object') continue;
    const presetId = str(v.presetId, 64);
    if (!presetId || seen.has(presetId)) continue;
    const item: StorageVariant = { presetId };
    const sm = str(v.storageMethod, 200);   if (sm) item.storageMethod = sm;
    const se = str(v.storageMethodEn, 200); if (se) item.storageMethodEn = se;
    const pc = str(v.printComment, 300);    if (pc) item.printComment = pc;
    const st = type(v.shelfLifeType);       if (st) item.shelfLifeType = st;
    const sd = days(v.shelfLifeDays);       if (sd !== null) item.shelfLifeDays = sd;
    if (Object.keys(item).length === 1) continue;   // presetId だけ（全部空欄）は保存しない
    seen.add(presetId);
    out.push(item);
  }
  return out;
}

/**
 * 印刷に使う保存方法・コメント・期限を決める。
 * presetId が空（標準）または見つからないときは標準の値をそのまま返す。
 */
export function resolveStoragePattern(
  base: StorageBase,
  presets: StoragePreset[],
  variants: StorageVariant[],
  presetId: string | null | undefined,
): ResolvedStorage {
  const baseType: ShelfLifeTypeValue = base.shelfLifeType === 'USE_BY' ? 'USE_BY' : 'BEST_BEFORE';
  const standard: ResolvedStorage = {
    patternName: null, found: !presetId,
    storageMethod: base.storageMethod, storageMethodEn: base.storageMethodEn, printComment: base.printComment,
    shelfLifeType: baseType, shelfLifeDays: base.shelfLifeDays, daysFromStandard: false,
  };
  if (!presetId) return standard;
  const preset = presets.find(p => p.id === presetId);
  if (!preset) return standard;
  const v = variants.find(x => x.presetId === presetId);

  const storageMethod = v?.storageMethod || preset.storageMethod || base.storageMethod;
  const storageMethodChanged = (storageMethod ?? '') !== (base.storageMethod ?? '');
  const storageMethodEn = v?.storageMethodEn || preset.storageMethodEn || (storageMethodChanged ? null : base.storageMethodEn);
  const patternDays = v?.shelfLifeDays ?? preset.shelfLifeDays ?? null;
  return {
    patternName: preset.name,
    found: true,
    storageMethod,
    storageMethodEn,
    printComment: v?.printComment || preset.printComment || base.printComment,
    shelfLifeType: v?.shelfLifeType || preset.shelfLifeType || baseType,
    shelfLifeDays: patternDays ?? base.shelfLifeDays,
    daysFromStandard: patternDays === null,
  };
}
