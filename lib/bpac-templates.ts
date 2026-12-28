// ============================================================
// lib/bpac-templates.ts - b-PACのレイアウト（.lbx）を複数登録して選ぶ（2026-12-29新設）
// ============================================================
// 設定画面の「テンプレートファイルのパス」（users.bpacTemplatePath）に、1行に1つずつ書いてもらう。
// 1行だけなら従来と同じ動作になる。表示名はファイル名（拡張子なし）。
// どのレシピをどのレイアウトで印刷したかはブラウザに覚えておき、次回そのレシピを選んだときの初期値にする
// （パス自体がこのPC固有のため、DBではなくブラウザに保存する）。

export interface BpacTemplate { path: string; name: string; }

const STORAGE_KEY = 'label_bpacLayouts';

export function parseBpacTemplates(text: string | null | undefined): BpacTemplate[] {
  const seen = new Set<string>();
  const out: BpacTemplate[] = [];
  for (const line of (text ?? '').split(/\r?\n/)) {
    // エクスプローラーの「パスのコピー」は前後に " が付くので外す
    const path = line.trim().replace(/^"+|"+$/g, '').trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const file = path.split(/[\\/]/).pop() || path;
    out.push({ path, name: file.replace(/\.lbx$/i, '') });
  }
  return out;
}

function readMemory(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

/** そのレシピで前回選んだレイアウト。無い（または登録から消えた）ときは一番上のもの */
export function layoutForRecipe(recipeId: string, templates: BpacTemplate[]): string {
  const saved = readMemory()[recipeId];
  return templates.some(t => t.path === saved) ? saved : (templates[0]?.path ?? '');
}

export function rememberLayout(recipeId: string, path: string): void {
  if (!recipeId) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readMemory(), [recipeId]: path })); } catch { /* 保存できない環境では毎回一番上になる */ }
}
