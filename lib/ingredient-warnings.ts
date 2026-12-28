// ============================================================
// lib/ingredient-warnings.ts - 材料1件ごとの「ラベル作成時に出る注意」（2026-12-28新設）
// ============================================================
// ラベル印刷画面で初めて注意が出て、レシピに戻って直す手間をなくすため、レシピ編集画面で先に知らせる。
// 判定の条件は lib/label-build.ts（ラベル作成時の警告）と同じにすること。片方を変えたらもう片方も直す。
import { checkMasterAllergens, isOmittableWater } from './allergen';
import { toGrams } from './nutrition';

export interface IngredientWarningInput {
  ingredientId?: string | null;
  name: string;
  unit: string;
  nutritionUnconfirmed: boolean;
  /** 食材マスタのアレルゲン（手入力の材料は null） */
  masterAllergens?: string[] | null;
  /** 食材マスタの一般名 */
  masterGenericName?: string | null;
  /** 複合原材料の内訳が登録されているか（あればアレルゲンは内訳から自動判定される） */
  hasComposite?: boolean;
}

export interface IngredientWarning {
  code: 'nutrition' | 'unit' | 'allergen_missing' | 'allergen_peach';
  message: string;
  /** 食材マスタを直すと消える注意かどうか */
  fixInMaster: boolean;
}

export function getIngredientWarnings(ing: IngredientWarningInput): IngredientWarning[] {
  const out: IngredientWarning[] = [];
  if (!ing.ingredientId) {
    // 水・お湯は栄養成分が0なので知らせない
    if (!isOmittableWater(ing.name)) out.push({ code: 'nutrition', fixInMaster: false, message: '手入力の材料のため、栄養成分の計算に含まれません（食材マスタの食材を候補から選ぶと計算されます）' });
  } else if (ing.nutritionUnconfirmed) {
    out.push({ code: 'nutrition', fixInMaster: true, message: '成分情報が未確認です（食材マスタで栄養成分を登録してください）' });
  } else if (toGrams(1, ing.unit) == null) {
    out.push({ code: 'unit', fixInMaster: false, message: `単位が「${ing.unit}」のため、栄養成分の計算に含まれません（g・kg・ml・Lで入力すると計算されます）` });
  }
  if (ing.ingredientId && ing.masterAllergens) {
    const names = Array.from(new Set([ing.name, ing.masterGenericName].filter(Boolean) as string[]));
    const missing = new Set<string>();
    const suspicious = new Set<string>();
    names.forEach(n => {
      const r = checkMasterAllergens(n, ing.masterAllergens!);
      r.missing.forEach(a => missing.add(a));
      r.suspicious.forEach(a => suspicious.add(a));
    });
    if (missing.size && !ing.hasComposite) out.push({ code: 'allergen_missing', fixInMaster: true,
      message: `名前から「${Array.from(missing).join('・')}」を含む可能性がありますが、食材マスタのアレルゲンに入っていません（含む場合は食材マスタで追加してください）` });
    if (suspicious.size) out.push({ code: 'allergen_peach', fixInMaster: true,
      message: '果物の「もも」がアレルゲンとして登録されています。肉の部位の「もも」であれば食材マスタで外してください' });
  }
  return out;
}
