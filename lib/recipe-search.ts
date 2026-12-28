// ============================================================
// lib/recipe-search.ts - レシピのあいまい検索（2026-12-28新設）
// ============================================================
// レシピ一覧（API）・ラベル印刷のレシピ選択・アレルゲン一覧表で共通に使う。
// - スペース（全角・半角）で区切ると、すべての語を含むレシピだけに絞る（AND検索）。語の順番は問わない
// - 品名・バリエーション名・品名（カナ）が対象。ひらがな／カタカナ、全角／半角、大文字／小文字の違いは無視する
// - 見つからないときだけ条件をゆるめる：①長音・小さい文字の違いを無視 → ②4文字以上の語は1文字違いまで許す
//   （最初からゆるめると、「コーン」で「ベーコン」が出るなど関係ないレシピが混ざるため）

export interface SearchableRecipe {
  name: string;
  variationName?: string | null;
  nameKana?: string | null;
}

export interface RecipeSearchResult<T> {
  /** 一致したレシピ。品名での一致 → バリエーション名 → カナ の順（同じ順位の中では元の並びのまま） */
  items: T[];
  /** そのままでは見つからず、近い名前で探した結果かどうか */
  fuzzy: boolean;
}

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[\s・×\/\-‐–—()\[\]「」『』【】、。,.&+]/g, '');
}

const SMALL: Record<string, string> = { ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ヮ: 'ワ', ヵ: 'カ', ヶ: 'ケ' };

function loosen(normalized: string): string {
  return normalized
    .replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
    .replace(/ー/g, '')
    .replace(/[ァィゥェォッャュョヮヵヶ]/g, c => SMALL[c]);
}

/** text のどこかに、term と1文字違い（入れ違い・抜け・余分）までの部分があるか */
function includesNearly(text: string, term: string): boolean {
  if (text.includes(term)) return true;
  if (term.length < 4) return false;
  let prev: number[] = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= term.length; i++) {
    const cur = [i];
    for (let j = 1; j <= text.length; j++) {
      cur[j] = Math.min(prev[j - 1] + (term[i - 1] === text[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
    }
    prev = cur;
  }
  return Math.min(...prev) <= 1;
}

export function searchRecipes<T extends SearchableRecipe>(recipes: T[], query: string): RecipeSearchResult<T> {
  const terms = query.normalize('NFKC').split(/\s+/).map(normalize).filter(Boolean);
  if (terms.length === 0) return { items: recipes, fuzzy: false };

  const targets = recipes.map(recipe => ({ recipe, fields: [recipe.name, recipe.variationName ?? '', recipe.nameKana ?? ''].map(normalize) }));
  const run = (words: string[], convert: (s: string) => string, hit: (text: string, term: string) => boolean): T[] => {
    if (words.some(w => !w)) return [];
    const found: Array<{ recipe: T; rank: number }> = [];
    for (const { recipe, fields } of targets) {
      const texts = fields.map(convert);
      // 語ごとに一番優先度の高い欄を探し、レシピの順位は一番低い欄に合わせる
      const ranks = words.map(w => texts.findIndex(t => hit(t, w)));
      if (ranks.every(r => r >= 0)) found.push({ recipe, rank: Math.max(...ranks) });
    }
    return found.sort((a, b) => a.rank - b.rank).map(f => f.recipe);
  };

  const exact = run(terms, t => t, (text, term) => text.includes(term));
  if (exact.length > 0) return { items: exact, fuzzy: false };
  const looseTerms = terms.map(loosen);
  const loose = run(looseTerms, loosen, (text, term) => text.includes(term));
  if (loose.length > 0) return { items: loose, fuzzy: true };
  const near = run(terms, t => t, includesNearly);
  return { items: near, fuzzy: near.length > 0 };
}
