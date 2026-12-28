// ============================================================
// app/dashboard/recipes/_form.tsx
// レシピ作成・編集フォーム（新規・編集共用）*
// ============================================================
'use client';

import { toGrams } from '@/lib/nutrition';
import { getIngredientWarnings } from '@/lib/ingredient-warnings';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Plus, Trash2, GripVertical, Search, ChevronDown, ChevronUp,
  AlertTriangle, CheckCircle2, Loader2, ArrowLeft, Info,
  Flame, FlaskConical, Thermometer,
} from 'lucide-react';
import type { BakingStep, RecipeDetail } from '@/types';
import { sanitizeVariants, type StoragePreset } from '@/lib/storage-pattern';

// 保存パターンごとの上書き（画面の入力値。空欄＝共通パターンの値を使う）2026-12-16
type VariantInput = { storageMethod: string; storageMethodEn: string; printComment: string; shelfLifeType: ''|'BEST_BEFORE'|'USE_BY'; shelfLifeDays: string };
const EMPTY_VARIANT: VariantInput = { storageMethod: '', storageMethodEn: '', printComment: '', shelfLifeType: '', shelfLifeDays: '' };


// ---- 型 ----
interface IngredientRow {
  key:              string;
  ingredientId:     string;
  name:             string;
  amount:           string;
  unit:             string;
  costPrice:        string;
  originCountry:    string;
  // 自分以外が登録した共有食材のデフォルト原産地をそのまま引き継いだ場合はtrue。
  // 仕入れ先によって実際の原産国は変わりうる（例：鶏肉が国産のときもブラジル産のときもある）ため、
  // 「共有元の設定をそのまま信じず、自分の仕入れ先に合わせて確認してください」という注意表示に使う。
  // ユーザーがこの欄を編集した時点でfalseに戻す（確認・修正済みとみなす）。
  originCountryUnconfirmed: boolean;
  allergenOverride: string[];
  nutritionUnconfirmed: boolean;
  isAdditive:       boolean;  // 添加物フラグ
  additiveReason:   string;   // 添加物の使用理由
  // このレシピでの使用分だけを原材料表示から除外する（例：焼成後に表示義務の閾値未満になる添加物など）
  hideFromLabel:    boolean;
  // 食材マスタ側で「常に非表示」に設定されている食材かどうか（参照専用。食材マスタ側で変更する）
  ingredientAlwaysHideFromLabel?: boolean;
  // 工程・用途名（任意、例：湯種／本ごね／仕上げ）。計量を分けて仕込むときの表示グループ分け用
  processLabel:     string;
  // 2026-12-22追加: 食材が決まっている行か（候補から選んだ／「手入力食材として追加」を押した／保存済みを読み込んだ）。
  // 以前は材料名を書き換えても ingredientId が元のまま残り、保存すると書き換える前の食材に戻っていた
  // （例：ほうじ茶をコピーして「ビーツ」と入力 → 保存後もほうじ茶）。書き換えた時点で false にし、保存前に止める。
  picked:           boolean;
  // 2026-12-28追加: ラベル作成時に出る注意を編集中に知らせるための、食材マスタ側の情報（手入力の材料は null／false）
  masterAllergens?:   string[] | null;
  masterGenericName?: string | null;
  hasComposite?:      boolean;
  // computed
  energyKcal: number | null;
  costTotal:  number | null;
}

// ---- 食材検索コンポーネント ----
function IngredientSearch({ value, onChange, onSelect }: {
  value:    string;
  onChange: (v: string) => void;
  onSelect: (ing: { id: string; name: string; allergens: string[]; unitPrice: number | null; nutrition: { energyKcal: number | null } | null; nutritionUnconfirmed: boolean; originCountry?: string | null; isOwnRecord?: boolean; genericName?: string | null; compositeIngredients?: string | null; compositeAdditives?: string | null }) => void;
}) {
  const [results, setResults] = useState<{ id: string; name: string; allergens: string[]; unitPrice: number | null; nutrition: { energyKcal: number | null } | null; originCountry?: string | null; isOwnRecord?: boolean; genericName?: string | null; compositeIngredients?: string | null; compositeAdditives?: string | null }[]>([]);
  const [open,    setOpen]    = useState(false);
  const [loading, setLoading] = useState(false);
  const userTyped = useRef(false);

  // マウント時はドロップダウンを閉じる
  useEffect(() => { setOpen(false); setResults([]); userTyped.current = false; }, []);

  const search = useCallback(async (q: string) => {
    if (!q.trim()) { setResults([]); setOpen(false); return; }
    setLoading(true);
    try {
      const res  = await fetch(`/api/ingredients?q=${encodeURIComponent(q)}&perPage=8`);
      const data = await res.json();
      if (data.success) {
        setResults(data.data.items);
        if (userTyped.current) setOpen(true);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(value), 300);
    return () => clearTimeout(t);
  }, [value, search]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400" />
        <input
          type="text" value={value}
          onChange={e => { userTyped.current = true; onChange(e.target.value); }}
          className="field-input pl-9 text-sm py-2"
          placeholder="食材名を入力（日本食品成分表から検索）"
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-stone-400" />}
      </div>
      {open && results.length > 0 && (
        // 以前は w-full（＝材料名入力欄が並ぶ狭いflexカラムの幅）にドロップダウンを合わせていたため、
        // 食品成分表由来の長い食材名（例：「＜いも類＞（さつまいも類）さつまいも 塊根 皮なし 生」等）が
        // ブラウザの画面幅を最大まで広げても2文字程度で折り返してしまい読みにくいという問題があった。
        // w-max（内容に応じて広がる）+ min-w-full（入力欄より狭くはならない）+ max-w-[90vw]（画面外に
        // はみ出さない上限）にすることで、材料名カラムの狭さに縛られず横に広がるようにする。
        <div className="absolute z-50 mt-1 w-max min-w-full max-w-[90vw] bg-white border border-cream-300 rounded-xl shadow-warm-lg overflow-hidden">
          {results.map(r => (
            <button key={r.id} type="button"
              className="w-full flex flex-col items-start gap-0.5 px-3 py-2 hover:bg-cream-50 text-sm text-left"
              onMouseDown={() => {
                // 選択直後にvalueの変化で検索し直してドロップダウンが再度開いてしまい、
                // すぐ下の「＋手入力食材として追加」を誤クリックしてしまう事故があったため、
                // 選択時はuserTypedを落として再オープンを防ぐ
                userTyped.current = false;
                onSelect({ ...r, nutritionUnconfirmed: !r.nutrition });
                setOpen(false);
                onChange(r.name);
              }}>
              {/* 食材名は栄養成分・アレルゲン表示に幅を圧迫されないよう別行にし、1行で収まるようにする */}
              <span className="font-medium text-stone-800 whitespace-nowrap">{r.name}</span>
              {(r.nutrition?.energyKcal != null || r.allergens.length > 0) && (
                <span className="text-xs text-stone-400 flex items-center gap-2 whitespace-nowrap">
                  {r.nutrition?.energyKcal != null && <span><Flame className="inline w-3 h-3 text-orange-300" /> {r.nutrition.energyKcal}kcal/100g</span>}
                  {r.allergens.length > 0 && <span className="badge badge-red">{r.allergens.slice(0,2).join('・')}</span>}
                </span>
              )}
            </button>
          ))}
          {/* 入力中の名前が食材マスタの候補と完全一致する場合、手入力（未リンク・成分未確認）での重複登録は
              紛らわしく事故のもとになるため「＋手入力食材として追加」を出さない */}
          {!results.some(r => r.name.trim() === value.trim()) && (
            <button type="button"
              className="w-full px-3 py-2 text-xs text-brand-600 hover:bg-brand-50 border-t border-cream-200 text-left"
              onMouseDown={() => {
                userTyped.current = false;
                onSelect({ id: '', name: value, allergens: [], unitPrice: null, nutrition: null, nutritionUnconfirmed: true });
                setOpen(false);
              }}>
              ＋ 「{value}」を手入力食材として追加（成分未確認）
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---- メインフォーム ----
export default function RecipeForm() {
  const router = useRouter();
  const params = useParams();
  const editId = params?.id as string | undefined;
  const isEdit = !!editId;

  const [loading,   setLoading]   = useState(false);
  const [fetching,  setFetching]  = useState(isEdit);
  const [showBaking, setShowBaking] = useState(false);

  // 基本情報
  const [name,          setName]          = useState('');
  const [nameKana,      setNameKana]      = useState('');
  const [variationName, setVariationName] = useState('');
  const [categoryId,    setCategoryId]    = useState('');
  const [unitCount,     setUnitCount]     = useState('1');
  const [moldType,      setMoldType]      = useState('');
  const [wasteAmountG,  setWasteAmountG]  = useState('');
  const [salePrice,     setSalePrice]     = useState('');
  const [shelfLifeDays, setShelfLifeDays] = useState('');
  const [shelfLifeType, setShelfLifeType] = useState<'BEST_BEFORE'|'USE_BY'>('BEST_BEFORE');
  const [contentAmount, setContentAmount] = useState('');
  const [storageMethod, setStorageMethod] = useState('直射日光・高温多湿を避けて保存してください。');
  // 英語の補助ラベル用（2026-10-22）
  const [nameEn, setNameEn] = useState('');
  const [storageMethodEn, setStorageMethodEn] = useState('');
  const [barcode,       setBarcode]       = useState('');
  const [notes,         setNotes]         = useState('');
  const [printComment,  setPrintComment]  = useState('');
  const [qualityControl, setQualityControl] = useState('');
  // POP・プライスカードの「おすすめポイント」（2026-11-18）
  const [popPoint, setPopPoint] = useState('');
  // 保存パターン（2026-12-16）: 設定画面の共通パターンと、このレシピだけの上書き
  const [storagePresets, setStoragePresets] = useState<StoragePreset[] | null>(null);
  const [storageVariants, setStorageVariants] = useState<Record<string, VariantInput>>({});
  const setVariant = (presetId: string, patch: Partial<VariantInput>) =>
    setStorageVariants(prev => ({ ...prev, [presetId]: { ...(prev[presetId] ?? EMPTY_VARIANT), ...patch } }));

  // 表示内容の確認記録（レシピ詳細画面で記録）が、いまの保存内容で有効かどうか
  const [labelChecked, setLabelChecked] = useState(false);

  // 材料
  const [ingredients, setIngredients] = useState<IngredientRow[]>([
    { key: 'r0', ingredientId: '', name: '', amount: '', unit: 'g', costPrice: '', originCountry: '', originCountryUnconfirmed: false, allergenOverride: [], nutritionUnconfirmed: false, isAdditive: false, additiveReason: '', hideFromLabel: false, processLabel: '', picked: false, energyKcal: null, costTotal: null },
  ]);

  // 手順
  const [steps, setSteps] = useState<string[]>(['']);

  // 焼成条件
  const [bakingSteps, setBakingSteps] = useState<BakingStep[]>([
    { steam: 'OFF', topHeat: null, bottomHeat: null, timeMin: null },
  ]);

  // カテゴリ一覧
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);

  // 計算済み値
  const [calcResult, setCalcResult] = useState<{
    totalCost: number; unitCost: number; costRate: number | null; energyKcal: number;
  } | null>(null);

  // 保存パターン（共通パターン）取得。失敗したときは null のまま（保存時に上書きを送らない＝消さない）
  useEffect(() => {
    fetch('/api/storage-presets').then(r => r.json()).then(d => { if (d.success) setStoragePresets(d.data.presets); }).catch(() => {});
  }, []);

  // カテゴリ取得
  useEffect(() => {
    fetch('/api/categories').then(r => r.json()).then(d => {
      if (d.success) setCategories(d.data ?? []);
    }).catch(() => {});
  }, []);

  // 編集時：既存データ取得
  useEffect(() => {
    if (!isEdit) return;
    (async () => {
      setFetching(true);
      try {
        const res  = await fetch(`/api/recipes/${editId}`);
        const data = await res.json();
        if (!data.success) { toast.error('レシピの取得に失敗しました'); router.push('/dashboard/recipes'); return; }
        const r: RecipeDetail = data.data;
        setName(r.name);
        setNameKana(r.nameKana ?? '');
        setVariationName((r as any).variationName ?? '');
        setCategoryId(r.categoryId ?? '');
        setUnitCount(String(r.unitCount));
        setMoldType((r as any).moldType ?? '');
        setWasteAmountG((r as any).wasteAmountG != null ? String((r as any).wasteAmountG) : '');
        setSalePrice(r.salePrice != null ? String(r.salePrice) : '');
        setShelfLifeDays(r.shelfLifeDays != null ? String(r.shelfLifeDays) : '');
        setShelfLifeType(r.shelfLifeType);
        setContentAmount(r.contentAmount ?? '');
        setStorageMethod(r.storageMethod ?? '');
        setNameEn((r as any).nameEn ?? '');
        setStorageMethodEn((r as any).storageMethodEn ?? '');
        setBarcode(r.barcode ?? '');
        setNotes(r.notes ?? '');
        setPrintComment(r.printComment ?? '');
        setQualityControl(r.qualityControl ?? '');
        setPopPoint((r as any).popPoint ?? '');
        setLabelChecked(!!(r as any).labelCheck?.isCurrent);
        setStorageVariants(Object.fromEntries(sanitizeVariants((r as any).storageVariants).map(v => [v.presetId, {
          storageMethod: v.storageMethod ?? '', storageMethodEn: v.storageMethodEn ?? '', printComment: v.printComment ?? '',
          shelfLifeType: v.shelfLifeType ?? '', shelfLifeDays: v.shelfLifeDays != null ? String(v.shelfLifeDays) : '',
        }])));
        // bakingConditions: JSON文字列の場合はパース
        let baking = r.bakingConditions;
        if (baking && typeof baking === 'string') {
          try { baking = JSON.parse(baking); } catch { baking = []; }
        }
        if (Array.isArray(baking) && baking.length > 0) {
          setBakingSteps(baking);
          setShowBaking(true);
        } else if (!Array.isArray(baking)) {
          setBakingSteps([{ steam: 'OFF', topHeat: null, bottomHeat: null, timeMin: null }]);
        }
        if (r.ingredients.length > 0) {
          setIngredients(r.ingredients.map((ing, i) => ({
            key:          `r${i}`,
            ingredientId: ing.ingredientId ?? '',
            name:         ing.ingredientName,
            isAdditive:   (ing as any).isAdditive ?? false,
            amount:       String(ing.amount),
            unit:         ing.unit,
            costPrice:    ing.costPrice != null ? String(ing.costPrice) : '',
            originCountry: ing.originCountry ?? '',
            // 保存済みレシピを読み込んだ時点では既に確認済みとみなし、要確認表示はしない
            // （このフラグはUI上のみの一時的な状態で、DBには保存されていない）
            originCountryUnconfirmed: false,
            allergenOverride: ing.allergenOverride ?? [],
            nutritionUnconfirmed: ing.nutritionUnconfirmed,
            energyKcal:   ing.nutrition.energyKcal,
            costTotal:    ing.costTotal,
            additiveReason: (ing as any).additiveReason ?? '',
            hideFromLabel: (ing as any).hideFromLabel ?? false,
            ingredientAlwaysHideFromLabel: (ing as any).ingredientAlwaysHideFromLabel ?? false,
            processLabel: (ing as any).processLabel ?? '',
            picked:       true,
            masterAllergens:   (ing as any).masterAllergens ?? null,
            masterGenericName: (ing as any).masterGenericName ?? null,
            hasComposite:      !!((ing as any).compositeIngredients?.trim() || (ing as any).compositeAdditives?.trim()),
          })));
        }
        if (r.steps.length > 0) setSteps(r.steps);
      } finally { setFetching(false); }
    })();
  }, [isEdit, editId, router]);

  // 原価・栄養のリアルタイム概算（簡易）
  useEffect(() => {
    const cost = ingredients.reduce((s, ing) => {
      const amount = parseFloat(ing.amount) || 0;
      const price  = parseFloat(ing.costPrice) || 0;
      return s + (amount * price);
    }, 0);
    const kcal = ingredients.reduce((s, ing) => s + (ing.energyKcal ?? 0), 0);
    const cnt  = parseInt(unitCount) || 1;
    const sale = parseFloat(salePrice) || null;
    setCalcResult({
      totalCost: cost,
      unitCost:  cost / cnt,
      costRate:  sale ? cost / cnt / sale : null,
      energyKcal: kcal,
    });
  }, [ingredients, unitCount, salePrice]);

  // ---- ラベル作成時に出る注意（2026-12-28） ----
  // 判定は lib/ingredient-warnings.ts。食材が決まっていない行は別の注意（候補から選んでください）を出すので対象外
  const warningsOf = (i: IngredientRow) => (i.name.trim() && i.picked ? getIngredientWarnings(i) : []);
  const masterInfoOf = (m: { id: string; allergens: string[]; genericName?: string | null; compositeIngredients?: string | null; compositeAdditives?: string | null }) => ({
    masterAllergens:   m.id ? m.allergens : null,
    masterGenericName: m.id ? (m.genericName ?? null) : null,
    hasComposite:      !!m.id && !!(m.compositeIngredients?.trim() || m.compositeAdditives?.trim()),
  });

  // 別のタブで食材マスタを直して戻ってきたら、注意が出ている材料だけ最新の食材マスタで判定し直す
  // （入力中のほかの内容には触らない）
  const ingredientsRef = useRef(ingredients);
  useEffect(() => { ingredientsRef.current = ingredients; }, [ingredients]);
  useEffect(() => {
    let busy = false;
    const recheck = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      const targets = new Map<string, string>();
      ingredientsRef.current.forEach(i => {
        if (i.ingredientId && i.picked && getIngredientWarnings(i).some(w => w.fixInMaster)) targets.set(i.ingredientId, i.name);
      });
      if (targets.size === 0) return;
      busy = true;
      try {
        await Promise.all(Array.from(targets, async ([id, ingName]) => {
          const d = await fetch(`/api/ingredients?q=${encodeURIComponent(ingName)}&perPage=50`).then(r => r.json()).catch(() => null);
          const m = d?.success ? d.data.items.find((x: any) => x.id === id) : null;
          if (!m) return;
          setIngredients(prev => prev.map(i => i.ingredientId !== id ? i : {
            ...i, ...masterInfoOf(m), nutritionUnconfirmed: !m.nutrition,
            energyKcal: m.nutrition?.energyKcal != null ? m.nutrition.energyKcal * (parseFloat(i.amount) || 0) / 100 : null,
          }));
        }));
      } finally { busy = false; }
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => { window.removeEventListener('focus', recheck); document.removeEventListener('visibilitychange', recheck); };
  }, []);

  // ---- 材料操作 ----
  const addIngredient = () => {
    setIngredients(prev => [...prev, {
      key: `r${Date.now()}`, ingredientId: '', name: '', amount: '', unit: 'g',
      costPrice: '', originCountry: '', originCountryUnconfirmed: false, allergenOverride: [], nutritionUnconfirmed: false,
      isAdditive: false, additiveReason: '', hideFromLabel: false,
      // 直前の材料と同じ工程・用途（湯種／本ごね／仕上げなど）が続くことが多いため、初期値として引き継ぐ
      processLabel: prev.length > 0 ? prev[prev.length - 1].processLabel : '',
      picked: false,
      energyKcal: null, costTotal: null,
    }]);
  };

  const removeIngredient = (key: string) => {
    setIngredients(prev => prev.filter(i => i.key !== key));
  };

  const updateIngredient = (key: string, field: keyof IngredientRow, value: string | number | boolean | null | string[]) => {
    setIngredients(prev => prev.map(i => {
      if (i.key !== key) return i;
      // 材料名を書き換えたら、書き換える前の食材とのつながりを切る（候補を選び直すまで「未選択」）。
      // 候補を選んだ直後にも同じ名前で呼ばれるため、名前が変わっていないときは何もしない
      if (field === 'name') {
        if (value === i.name) return i;
        return { ...i, name: value as string, picked: false, ingredientId: '', allergenOverride: [], nutritionUnconfirmed: false, energyKcal: null };
      }
      // 原産地欄をユーザーが自分で編集したら「確認・修正済み」とみなし、要確認表示を消す
      const clearUnconfirmed = field === 'originCountry' ? { originCountryUnconfirmed: false } : {};
      return { ...i, [field]: value, ...clearUnconfirmed };
    }));
  };

  // ---- 材料の並び替え（ドラッグ＆ドロップ） ----
  // 材料の配列の並び順＝保存時のdisplayOrder（原材料表示の並びのベース）になるため、
  // ここで配列の順番を入れ替えるだけで、保存後のラベル表示順にも反映される。
  const [dragIdx, setDragIdx] = useState<number|null>(null);
  const moveIngredient = (from: number, to: number) => {
    if (from === to) return;
    setIngredients(prev => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const onIngredientSelect = (key: string, ing: { id: string; name: string; allergens: string[]; unitPrice: number | null; nutrition: { energyKcal: number | null } | null; nutritionUnconfirmed: boolean; originCountry?: string | null; isOwnRecord?: boolean; genericName?: string | null; compositeIngredients?: string | null; compositeAdditives?: string | null }) => {
    setIngredients(prev => prev.map(i => {
      if (i.key !== key) return i;
      const amount = parseFloat(i.amount) || 0;
      const kcal   = ing.nutrition?.energyKcal != null ? (ing.nutrition.energyKcal * amount / 100) : null;
      const cost   = ing.unitPrice && amount ? ing.unitPrice * amount : null;
      // 自分以外（コミュニティ共有・食品成分表由来）が登録した食材の原産地デフォルトを引き継ぐ場合は、
      // 仕入れ先によって実際の原産国が変わりうるため「要確認」フラグを立てる（下のUIで注意表示する）。
      const originCountryFromOther = !!ing.originCountry && ing.isOwnRecord === false;
      return {
        // 食材マスタにリンクする場合、アレルゲンは常にマスタ側の最新値を使うため
        // ここではスナップショットを持たせない（[]のまま）。手入力食材（ing.idが空）の場合のみ、
        // その場で自動判定された値をallergenOverrideとして保持する。
        ...i, ingredientId: ing.id, name: ing.name, allergenOverride: ing.id ? [] : ing.allergens, picked: true,
        nutritionUnconfirmed: ing.nutritionUnconfirmed,
        ...masterInfoOf(ing),
        // 食材マスタに原産地のデフォルト値が設定されていれば、それを引き継ぐ
        // （この食材が最多重量の原材料になった場合、原産国表示欄に自動で入る）
        originCountry: ing.originCountry || i.originCountry,
        originCountryUnconfirmed: originCountryFromOther,
        energyKcal: kcal, costTotal: cost,
        costPrice: ing.unitPrice ? String(Math.round(ing.unitPrice * 1000) / 1000) : i.costPrice,
      };
    }));
  };

  // 材料合計重量・廃棄率のリアルタイム計算。重量換算はサーバー側（保存・ラベル）と同じtoGramsを使う
  // （以前は画面はgのみ・サーバーはg+mlで合算しており、画面の廃棄率と保存値が食い違っていた）
  const ingredientTotalWeightG = ingredients.reduce((sum, i) => {
    const amt = parseFloat(i.amount);
    const g = amt > 0 ? toGrams(amt, i.unit) : null;
    return g != null ? sum + g : sum;
  }, 0);
  const wastePercent = (ingredientTotalWeightG > 0 && parseFloat(wasteAmountG) > 0)
    ? (parseFloat(wasteAmountG) / ingredientTotalWeightG) * 100
    : 0;

  // ---- 手順操作 ----
  const addStep    = () => setSteps(prev => [...prev, '']);
  const removeStep = (idx: number) => setSteps(prev => prev.filter((_, i) => i !== idx));

  // ---- 保存 ----
  const handleSave = async () => {
    if (!name.trim()) { toast.error('品名を入力してください'); return; }
    const validIngs = ingredients.filter(i => i.name.trim() && parseFloat(i.amount) > 0);
    if (validIngs.length === 0) { toast.error('材料を1つ以上入力してください'); return; }
    // 名前を入力しただけで候補を選んでいない材料があれば保存しない（書き換える前の食材や、成分なしの材料で保存されるのを防ぐ）
    const unpicked = ingredients.filter(i => i.name.trim() && !i.picked);
    if (unpicked.length > 0) {
      toast.error(`材料「${unpicked.map(i => i.name.trim()).join('」「')}」が決まっていません。入力欄の下に出る候補から食材を選ぶか、「＋手入力食材として追加」を押してください`, { duration: 8000 });
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        nameKana: nameKana.trim() || undefined,
        variationName: variationName.trim() || undefined,
        categoryId: categoryId || undefined,
        unitCount: parseInt(unitCount) || 1,
        moldType: moldType.trim() || undefined,
        wasteAmountG: wasteAmountG ? parseFloat(wasteAmountG) : undefined,
        wasteRatio: Math.round(wastePercent * 100) / 100,
        totalWeightG: ingredientTotalWeightG > 0 ? ingredientTotalWeightG : undefined,
        salePrice: salePrice ? parseFloat(salePrice) : undefined,
        shelfLifeDays: shelfLifeDays ? parseInt(shelfLifeDays) : undefined,
        shelfLifeType,
        contentAmount: contentAmount.trim() || undefined,
        storageMethod: storageMethod.trim() || undefined,
        nameEn: nameEn.trim() || undefined,
        storageMethodEn: storageMethodEn.trim() || undefined,
        barcode: barcode.trim() || undefined,
        notes: notes.trim() || undefined,
        printComment: printComment.trim() || undefined,
        qualityControl: qualityControl.trim() || undefined,
        popPoint: popPoint.trim() || undefined,
        // 共通パターンを読み込めたときだけ送る（読み込めなかったときは送らず、保存済みの上書きを残す）
        storageVariants: storagePresets ? storagePresets.map(p => {
          const v = storageVariants[p.id] ?? EMPTY_VARIANT;
          return { presetId: p.id, storageMethod: v.storageMethod, storageMethodEn: v.storageMethodEn, printComment: v.printComment,
            shelfLifeType: v.shelfLifeType || null, shelfLifeDays: v.shelfLifeDays === '' ? null : Number(v.shelfLifeDays) };
        }) : undefined,
        bakingConditions: showBaking ? bakingSteps : undefined,
        ingredients: validIngs.map((ing, idx) => ({
          ingredientId:           ing.ingredientId || undefined,
          ingredientNameOverride: !ing.ingredientId ? ing.name : undefined,
          amount:                 parseFloat(ing.amount),
          unit:                   ing.unit,
          displayOrder:           idx,
          sortByWeight:           true,
          originCountry:          ing.originCountry || undefined,
          additiveReason:         ing.additiveReason || undefined,
          costPrice:              ing.costPrice ? parseFloat(ing.costPrice) : undefined,
          allergenOverride:       ing.allergenOverride,
          isAdditive:            (ing as IngredientRow).isAdditive ?? false,
          hideFromLabel:         (ing as IngredientRow).hideFromLabel ?? false,
          processLabel:          (ing as IngredientRow).processLabel || undefined,
        })),
        steps: steps.filter(s => s.trim()),
      };

      const url    = isEdit ? `/api/recipes/${editId}` : '/api/recipes';
      const method = isEdit ? 'PUT' : 'POST';
      const res    = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success) {
        toast.success(isEdit ? 'レシピを更新しました' : 'レシピを保存しました');
        router.push(`/dashboard/recipes/${isEdit ? editId : data.data?.id ?? ''}`);
      } else {
        toast.error(data.error ?? '保存に失敗しました');
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-brand-400" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5 animate-fade-in">
      {/* ヘッダー */}
      <div className="flex items-center gap-3">
        <button onClick={() => router.back()} className="btn-ghost p-2">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-stone-800 font-display">
            {isEdit ? 'レシピを編集' : '新規レシピ作成'}
          </h1>
          <p className="text-stone-500 text-xs mt-0.5">材料を入力すると栄養成分・アレルゲンが自動計算されます</p>
        </div>
      </div>

      {/* ============================================================
          基本情報
          ============================================================ */}
      <div className="card space-y-4">
        <h2 className="section-title">基本情報</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="field-label">品名 <span className="text-red-500">*</span></label>
            <input type="text" value={name} onChange={e => setName(e.target.value)}
              className="field-input" lang="ja" placeholder="例: ガレットブルトンヌ" inputMode="text" />
          </div>
          <div>
            <label className="field-label">品名（カナ）<span className="text-stone-400 text-xs ml-1">（手入力）</span></label>
            <input type="text" value={nameKana}
              onChange={e => setNameKana(e.target.value)}
              onBlur={e => {
                // ひらがなが入力された場合はカタカナに変換（食材マスタと同じ挙動）
                const val = e.target.value;
                if (val) {
                  const katakana = val.replace(/[ぁ-ゖ]/g, ch =>
                    String.fromCharCode(ch.charCodeAt(0) + 0x60)
                  );
                  if (katakana !== val) setNameKana(katakana);
                }
              }}
              className="field-input" lang="ja" placeholder="例: ガレットブルトンヌ" inputMode="text" />
            <p className="field-hint">ひらがなで入力するとカタカナに自動変換されます</p>
          </div>
          <div>
            <label className="field-label">バリエーション名<span className="text-stone-400 text-xs ml-1">（任意・一覧での識別用）</span></label>
            <input type="text" value={variationName} onChange={e => setVariationName(e.target.value)}
              className="field-input" placeholder="例：ホール・カット・バニラ・抹茶" />
          </div>
          <div>
            <label className="field-label">カテゴリ</label>
            <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="field-select">
              <option value="">カテゴリなし</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label">仕上げ数量 <span className="text-red-500">*</span></label>
            <div className="flex items-center gap-2">
              <input type="number" value={unitCount} onChange={e => setUnitCount(e.target.value)}
                className="field-input w-24" min="1" />
              <span className="text-stone-500 text-sm">個（枚・本）</span>
            </div>
          </div>
          <div>
            <label className="field-label">型<span className="text-stone-400 text-xs ml-1">（任意・記録用）</span></label>
            <input type="text" value={moldType} onChange={e => setMoldType(e.target.value)}
              className="field-input" placeholder="例: 15cm丸型" />
          </div>
          <div>
            <label className="field-label">廃棄数量（g）<span className="text-stone-400 text-xs ml-1">（任意・栄養成分の計算に反映）</span></label>
            <input type="number" value={wasteAmountG} onChange={e => setWasteAmountG(e.target.value)}
              className="field-input" min="0" step="0.1" placeholder="例: 50" />
            {ingredientTotalWeightG > 0 && (
              <p className="field-hint">
                材料合計{ingredientTotalWeightG}g中 {wasteAmountG || 0}g廃棄
                {wastePercent > 0 && ` → 廃棄率 ${wastePercent.toFixed(1)}%（栄養成分から自動控除されます）`}
              </p>
            )}
          </div>
          <div>
            <label className="field-label">内容量（ラベル表示）</label>
            <input type="text" value={contentAmount} onChange={e => setContentAmount(e.target.value)}
              className="field-input" placeholder="例: 1個, 200g, 3枚入り" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="field-label">賞味/消費期限</label>
            <div className="flex gap-2">
              <select value={shelfLifeType} onChange={e => setShelfLifeType(e.target.value as 'BEST_BEFORE'|'USE_BY')}
                className="field-select w-28 text-sm">
                <option value="BEST_BEFORE">賞味期限</option>
                <option value="USE_BY">消費期限</option>
              </select>
              <div className="flex items-center gap-1 flex-1">
                <input type="number" value={shelfLifeDays} onChange={e => setShelfLifeDays(e.target.value)}
                  className="field-input" placeholder="日数" min="0" />
                <span className="text-stone-500 text-sm whitespace-nowrap">日</span>
              </div>
            </div>
          </div>
          <div>
            <label className="field-label">販売価格（円）</label>
            <input type="number" value={salePrice} onChange={e => setSalePrice(e.target.value)}
              className="field-input" placeholder="例: 380" min="0" />
          </div>
          <div>
            <label className="field-label">お客様へのお願い・注意事項</label>
            <input type="text" value={qualityControl} onChange={e => setQualityControl(e.target.value)}
              className="field-input" placeholder="例: はちみつを使用しています。なるべく早めにお召し上がりください。" />
          </div>
        </div>

        <div>
          <label className="field-label">保存方法</label>
          <input type="text" value={storageMethod} onChange={e => setStorageMethod(e.target.value)}
            className="field-input" />
        </div>

        <details className="border border-cream-200 rounded-xl p-3">
          <summary className="text-sm font-medium text-stone-700 cursor-pointer">英語の補助ラベル用（任意）</summary>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            <div>
              <label className="field-label">商品名（英語）</label>
              <input type="text" value={nameEn} onChange={e => setNameEn(e.target.value)} className="field-input" placeholder="例: Matcha Pound Cake" />
            </div>
            <div>
              <label className="field-label">保存方法（英語）</label>
              <input type="text" value={storageMethodEn} onChange={e => setStorageMethodEn(e.target.value)} className="field-input" placeholder="空欄なら定型文は自動で英訳" />
            </div>
          </div>
          <p className="field-hint mt-1">ラベル印刷画面で「English」を選んだときに使います。訪日客向けの補助表示で、日本語の法定表示の代わりにはなりません。</p>
        </details>

        {/* 保存パターンごとの設定（2026-12-16） */}
        <details className="border border-cream-200 rounded-xl p-3">
          <summary className="text-sm font-medium text-stone-700 cursor-pointer">保存パターンごとの設定（冷蔵・冷凍発送など。任意）</summary>
          {storagePresets === null ? (
            <p className="text-xs text-stone-400 mt-2">読み込み中…</p>
          ) : storagePresets.length === 0 ? (
            <p className="text-sm text-stone-500 mt-2">保存パターンがまだありません。<a href="/dashboard/settings" target="_blank" rel="noopener" className="text-brand-600 underline">設定画面の「保存パターン」</a>で「冷凍発送」などを登録すると、ここでこのレシピだけの日数などを入力できます。</p>
          ) : (
            <div className="space-y-3 mt-2">
              <p className="field-hint">上の保存方法・期限は「標準（焼きたてなど）」として使います。ラベル印刷で保存パターンを選ぶと、ここの値 → 設定画面のパターンの値 → 標準 の順に使います。空欄でかまいません。</p>
              {storagePresets.map(p => {
                const v = storageVariants[p.id] ?? EMPTY_VARIANT;
                const typeName = (t: string | null) => t === 'USE_BY' ? '消費期限' : t === 'BEST_BEFORE' ? '賞味期限' : null;
                return (
                  <div key={p.id} className="border border-cream-200 rounded-lg p-3 bg-cream-50 space-y-2">
                    <p className="text-sm font-medium text-stone-700">{p.name}</p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <div>
                        <label className="field-label">期限の種類</label>
                        <select value={v.shelfLifeType} onChange={e => setVariant(p.id, { shelfLifeType: e.target.value as VariantInput['shelfLifeType'] })} className="field-select text-sm">
                          <option value="">{`パターンの値（${typeName(p.shelfLifeType) ?? '標準のまま'}）`}</option>
                          <option value="BEST_BEFORE">賞味期限</option>
                          <option value="USE_BY">消費期限</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">期限の日数</label>
                        <div className="flex items-center gap-1">
                          <input type="text" inputMode="numeric" value={v.shelfLifeDays} onChange={e => setVariant(p.id, { shelfLifeDays: e.target.value.replace(/[^0-9]/g, '') })}
                            className="field-input text-sm" placeholder={p.shelfLifeDays != null ? `パターンの値：${p.shelfLifeDays}` : `標準：${shelfLifeDays || '未設定'}`} />
                          <span className="text-stone-500 text-sm">日</span>
                        </div>
                      </div>
                      <div>
                        <label className="field-label">保存方法（英語）</label>
                        <input type="text" value={v.storageMethodEn} onChange={e => setVariant(p.id, { storageMethodEn: e.target.value })} className="field-input text-sm" placeholder={p.storageMethodEn ?? '任意'} />
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <div>
                        <label className="field-label">保存方法</label>
                        <input type="text" value={v.storageMethod} onChange={e => setVariant(p.id, { storageMethod: e.target.value })} className="field-input text-sm" placeholder={p.storageMethod ?? '標準のまま'} />
                      </div>
                      <div>
                        <label className="field-label">印字コメント</label>
                        <input type="text" value={v.printComment} onChange={e => setVariant(p.id, { printComment: e.target.value })} className="field-input text-sm" placeholder={p.printComment ?? '標準のまま'} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </details>

        <div>
          <label className="field-label">バーコード（任意）</label>
          <input type="text" value={barcode} onChange={e => setBarcode(e.target.value)}
            className="field-input" placeholder="例: 4901234567890（JAN-13）" />
          <p className="field-hint">JAN-13（13桁）・JAN-8（8桁）・UPC-A（12桁）・Code128に対応</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="field-label">メモ（自分用・ラベル非印字）</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)}
              className="field-input resize-none text-sm" rows={2}
              placeholder="例: 製造時の注意点、仕入れ先など" />
          </div>
          <div>
            <label className="field-label">印字コメント</label>
            <textarea value={printComment} onChange={e => setPrintComment(e.target.value)}
              className="field-input resize-none text-sm" rows={2}
              placeholder="例: なるべく早めにお召し上がりください" />
          </div>
        </div>

        <div>
          <label className="field-label">POPのおすすめポイント（任意）</label>
          <input type="text" value={popPoint} onChange={e => setPopPoint(e.target.value)}
            className="field-input" maxLength={60} />
          <p className="field-hint">POP・プライスカードの商品名の下に印刷します（2行まで）。POP画面からも編集できます。</p>
        </div>
      </div>

      {/* ============================================================
          材料入力
          ============================================================ */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="section-title mb-0">材料</h2>
          {calcResult && (
            <div className="flex gap-3 text-xs text-stone-500">
              <span className="flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                概算 {Math.round(calcResult.energyKcal / (parseInt(unitCount)||1))}kcal/個
              </span>
              {calcResult.totalCost > 0 && (
                <span className="flex items-center gap-1 text-brand-600 font-medium">
                  原価 ¥{Math.round(calcResult.unitCost)}
                  {calcResult.costRate != null && ` (${(calcResult.costRate*100).toFixed(0)}%)`}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 工程・用途の入力補助（過去に入力した工程名を候補表示） */}
        <datalist id="process-label-suggestions">
          {Array.from(new Set(ingredients.map(i => i.processLabel).filter(Boolean))).map(p => (
            <option key={p} value={p} />
          ))}
        </datalist>

        <div className="space-y-2">
          {ingredients.map((ing, idx) => {
            const prevProcessLabel = idx > 0 ? ingredients[idx - 1].processLabel : '';
            const showProcessHeader = !!ing.processLabel && ing.processLabel !== prevProcessLabel;
            return (
            <div key={ing.key}
              onDragOver={e => { if (dragIdx !== null && dragIdx !== idx) e.preventDefault(); }}
              onDrop={e => { e.preventDefault(); if (dragIdx !== null) { moveIngredient(dragIdx, idx); setDragIdx(null); } }}
              className={dragIdx === idx ? 'opacity-40' : ''}
            >
              {showProcessHeader && (
                <div className="flex items-center gap-2 mt-4 mb-1.5 first:mt-1">
                  <span className="text-xs font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-full">{ing.processLabel}</span>
                  <div className="flex-1 h-px bg-cream-200" />
                </div>
              )}
            {/* 2026-09修正: 添加物・ラベル非表示・工程・原価単価の各項目が幅の狭い画面では
                hidden sm:*で完全に非表示（＝スマホからは入力不可能）になっていたのを、
                flex-wrapで折り返して常に操作できるように修正（詳細は各項目のコメント参照）。 */}
            <div className="group flex flex-wrap gap-2 items-start">
              {/* 2026-09修正: ドラッグ&ドロップ（HTML5 draggable）はタッチ操作に対応しておらず、
                  スマートフォンでは材料の並び替えが一切できなかった（PCのマウス操作でのみ動作）。
                  タップで使える上下移動ボタンを追加し、スマホでも並び替えできるようにする。
                  ドラッグ操作自体はPC向けに残す（幅に余裕があるsm以上でのみ表示）。 */}
              <div className="pt-1 flex flex-col items-center gap-0.5">
                <button type="button" onClick={() => moveIngredient(idx, idx - 1)} disabled={idx === 0}
                  className="text-stone-300 hover:text-stone-500 disabled:opacity-20 disabled:cursor-not-allowed p-0.5"
                  title="上に移動">
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <div className="hidden sm:block text-stone-300 cursor-grab active:cursor-grabbing"
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragEnd={() => setDragIdx(null)}
                  title="ドラッグして材料の順番を入れ替え">
                  <GripVertical className="w-4 h-4" />
                </div>
                <button type="button" onClick={() => moveIngredient(idx, idx + 1)} disabled={idx === ingredients.length - 1}
                  className="text-stone-300 hover:text-stone-500 disabled:opacity-20 disabled:cursor-not-allowed p-0.5"
                  title="下に移動">
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-xs text-stone-400 pt-3 w-5 text-center">{idx + 1}</div>

              {/* 食材名。2026-12-13修正: 最小幅が無く、添加物の使用理由欄を出すと横幅を取られて
                  材料名がほとんど見えなくなっていた。最小幅を付けて縮みすぎないようにする */}
              <div className="flex-1 min-w-[9rem]">
                <IngredientSearch
                  value={ing.name}
                  onChange={v => updateIngredient(ing.key, 'name', v)}
                  onSelect={s => onIngredientSelect(ing.key, s)}
                />
                {ing.name.trim() && !ing.picked && (
                  <p className="text-xs text-amber-700 mt-0.5 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />候補から食材を選んでください（このままでは保存できません）
                  </p>
                )}
              </div>

              {/* 分量 */}
              <input type="number" value={ing.amount}
                onChange={e => updateIngredient(ing.key, 'amount', e.target.value)}
                className="field-input w-20 text-sm py-2" placeholder="分量" min="0" />

              {/* 単位 */}
              <select value={ing.unit}
                onChange={e => updateIngredient(ing.key, 'unit', e.target.value)}
                className="field-select w-16 text-sm py-2">
                {['g','ml','個','枚','本','袋','缶','cc','kg','L','%'].map(u => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>

              {/* 添加物フラグ */}
              <label className="flex items-center gap-1 text-xs text-stone-500 whitespace-nowrap cursor-pointer">
                <input type="checkbox"
                  checked={!!(ing as IngredientRow).isAdditive}
                  onChange={e => updateIngredient(ing.key, 'isAdditive', e.target.checked)}
                  className="accent-brand-500" />
                添加物
              </label>
              {/* ラベル非表示フラグ（今回だけ非表示） */}
              {(ing as IngredientRow).ingredientAlwaysHideFromLabel ? (
                <span className="flex items-center gap-1 text-xs text-stone-400 whitespace-nowrap">
                  常に非表示（食材マスタ設定）
                </span>
              ) : (
                <label className="flex items-center gap-1 text-xs text-stone-500 whitespace-nowrap cursor-pointer">
                  <input type="checkbox"
                    checked={!!(ing as IngredientRow).hideFromLabel}
                    onChange={e => updateIngredient(ing.key, 'hideFromLabel', e.target.checked)}
                    className="accent-brand-500" />
                  ラベル非表示
                </label>
              )}

              {/* 工程・用途（湯種／本ごね／仕上げなど、計量を分けて仕込むときのグループ分け・任意） */}
              <input type="text"
                list="process-label-suggestions"
                value={(ing as IngredientRow).processLabel}
                onChange={e => updateIngredient(ing.key, 'processLabel', e.target.value)}
                placeholder="工程（任意）"
                title="工程・用途（例：湯種／本ごね／仕上げ）。同じ工程名を続けて入力すると見出しでまとめて表示されます"
                className="field-input text-xs py-1.5 w-24" />

              {/* 原価単価 */}
              <input type="number" value={ing.costPrice}
                onChange={e => updateIngredient(ing.key, 'costPrice', e.target.value)}
                className="field-input w-20 text-sm py-2" placeholder="単価/g" step="0.001" />

              {/* ラベル作成時に出る注意（2026-12-28）。材料名の欄は幅が狭いので、行の下に全幅で出す。
                  削除ボタンは折り返して次の行に回ることが多く、その後に置くと次の材料の注意に見えるため、削除ボタンの前に置く */}
              {warningsOf(ing).length > 0 && (
                <div className="basis-full pl-12 space-y-0.5">
                  {warningsOf(ing).map(w => (
                    <p key={w.code} className="text-xs text-amber-700 flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" /><span>{w.message}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* 削除。2026-09修正: opacity-0 + group-hoverのみで表示していたため、
                  ホバー状態を持たないタッチ操作（スマホ）では表示されず削除できなかった。
                  スマホでは常に表示し、PC（sm以上）では従来通りホバー時のみ表示する。 */}
              <button type="button" onClick={() => removeIngredient(ing.key)}
                className="mt-2 p-1.5 text-stone-300 hover:text-red-500 transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                <Trash2 className="w-4 h-4" />
              </button>

              {/* 添加物の使用理由。2026-12-13修正: 行の途中に置くと材料名の欄を押しつぶしていたため、
                  行の最後に移し、改行して材料名の下の位置（左のボタン・番号の幅だけ字下げ）に表示する */}
              {(ing as IngredientRow).isAdditive && (
                <div className="basis-full flex flex-wrap items-center gap-2 pl-12">
                  <select
                    value={["甘味料として", "着色料として", "保存料として", "増粘剤として", "酸化防止剤として", "発色剤として", "漂白剤として", "防かび剤として", "乳化剤として", "pH調整剤として", "膨張剤として", "香料として", "調味料として", "酸味料として", "強化剤として", "製造用剤として"].includes((ing as IngredientRow).additiveReason ?? '') ? (ing as IngredientRow).additiveReason ?? '' : ((ing as IngredientRow).additiveReason ? 'その他' : '')}
                    onChange={e => updateIngredient(ing.key, 'additiveReason', e.target.value)}
                    className="field-input text-xs py-1 text-stone-600 w-auto max-w-full"
                  >
                    <option value="">使用理由を選択</option>
                    <option value="甘味料として">甘味料（ラベル表記: 甘味料（物質名））</option>
                    <option value="着色料として">着色料（ラベル表記: 着色料（物質名））</option>
                    <option value="保存料として">保存料（ラベル表記: 保存料（物質名））</option>
                    <option value="増粘剤として">増粘剤（ラベル表記: 増粘剤（物質名））</option>
                    <option value="酸化防止剤として">酸化防止剤（ラベル表記: 酸化防止剤（物質名））</option>
                    <option value="発色剤として">発色剤（ラベル表記: 発色剤（物質名））</option>
                    <option value="漂白剤として">漂白剤（ラベル表記: 漂白剤（物質名））</option>
                    <option value="防かび剤として">防かび剤（ラベル表記: 防かび剤（物質名））</option>
                    <option value="乳化剤として">乳化剤（ラベル表記: 乳化剤）</option>
                    <option value="pH調整剤として">pH調整剤（ラベル表記: pH調整剤）</option>
                    <option value="膨張剤として">膨張剤（ラベル表記: 膨張剤）</option>
                    <option value="香料として">香料（ラベル表記: 香料）</option>
                    <option value="調味料として">調味料（ラベル表記: 調味料（物質名））</option>
                    <option value="酸味料として">酸味料（ラベル表記: 酸味料）</option>
                    <option value="強化剤として">強化剤（ラベル表記: 物質名のみ）</option>
                    <option value="製造用剤として">製造用剤（ラベル表記: 物質名のみ）</option>
                    <option value="その他">その他（自由入力）</option>
                  </select>
                  {((ing as IngredientRow).additiveReason === 'その他' || (!(['甘味料として','着色料として','保存料として','増粘剤として','酸化防止剤として','発色剤として','漂白剤として','防かび剤として','乳化剤として','pH調整剤として','膨張剤として','香料として','調味料として','酸味料として','強化剤として','製造用剤として',''].includes((ing as IngredientRow).additiveReason ?? '')))) && (
                    <input type="text"
                      value={(ing as IngredientRow).additiveReason === 'その他' ? '' : (ing as IngredientRow).additiveReason ?? ''}
                      onChange={e => updateIngredient(ing.key, 'additiveReason', e.target.value)}
                      placeholder="用途名を直接入力（例: 増粘多糖類）"
                      className="field-input text-xs py-1 w-56 max-w-full"
                    />
                  )}
                </div>
              )}
            </div>
            </div>
            );
          })}
        </div>

        <button type="button" onClick={addIngredient}
          className="btn-secondary text-sm flex items-center gap-2 w-fit">
          <Plus className="w-4 h-4" />
          材料を追加
        </button>

        {/* 最多重量食材の原産国 */}
        {ingredients.filter(i => i.name).length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
            <p className="text-xs font-medium text-amber-800 mb-2 flex items-center gap-1">
              <Info className="w-3.5 h-3.5" />
              食品表示法：最も重量の多い原材料の原産国表示
            </p>
            {(() => {
              const primary = [...ingredients]
                .filter(i => i.name && toGrams(parseFloat(i.amount) || 0, i.unit) != null)
                .sort((a, b) => (toGrams(parseFloat(b.amount)||0, b.unit) ?? 0) - (toGrams(parseFloat(a.amount)||0, a.unit) ?? 0))[0];
              return primary ? (
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-amber-800 font-medium">{primary.name}</span>
                    <input type="text" value={primary.originCountry}
                      onChange={e => updateIngredient(primary.key, 'originCountry', e.target.value)}
                      className="field-input text-sm py-1.5 flex-1"
                      placeholder="例: 国産, 北海道産, フランス産" />
                  </div>
                  {primary.originCountryUnconfirmed && (
                    <p className="text-xs text-amber-700 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                      共有食材の登録者が設定した原産地です。仕入れ先によって実際の原産国は異なる場合があるため、ご自身の仕入れ先に合わせて確認・修正してください
                    </p>
                  )}
                </div>
              ) : null;
            })()}
          </div>
        )}
      </div>

      {/* ============================================================
          焼成条件（任意）
          ============================================================ */}
      <div className="card">
        <button type="button" onClick={() => setShowBaking(!showBaking)}
          className="flex items-center justify-between w-full">
          <h2 className="section-title mb-0 flex items-center gap-2">
            <Thermometer className="w-5 h-5 text-orange-500" />
            焼成条件
            <span className="text-xs font-normal text-stone-400">（任意）</span>
          </h2>
          {showBaking ? <ChevronUp className="w-5 h-5 text-stone-400" /> : <ChevronDown className="w-5 h-5 text-stone-400" />}
        </button>

        {showBaking && (
          <div className="mt-4 space-y-3">
            {bakingSteps.map((step, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-3 p-3 bg-cream-50 rounded-xl">
                <div>
                  <label className="field-label text-xs">スチーム</label>
                  <select value={step.steam ?? 'OFF'}
                    onChange={e => setBakingSteps(prev => prev.map((s, i) => i === idx ? { ...s, steam: e.target.value as 'ON'|'OFF' } : s))}
                    className="field-select text-sm py-1.5">
                    <option value="OFF">OFF</option>
                    <option value="ON">ON</option>
                  </select>
                </div>
                <div>
                  <label className="field-label text-xs">上火（℃）</label>
                  <input type="number" value={step.topHeat ?? ''}
                    onChange={e => setBakingSteps(prev => prev.map((s, i) => i === idx ? { ...s, topHeat: e.target.value ? parseFloat(e.target.value) : null } : s))}
                    className="field-input text-sm py-1.5" placeholder="例: 230" />
                </div>
                <div>
                  <label className="field-label text-xs">下火（℃）</label>
                  <input type="number" value={step.bottomHeat ?? ''}
                    onChange={e => setBakingSteps(prev => prev.map((s, i) => i === idx ? { ...s, bottomHeat: e.target.value ? parseFloat(e.target.value) : null } : s))}
                    className="field-input text-sm py-1.5" placeholder="例: 210" />
                </div>
                <div>
                  <label className="field-label text-xs">時間（分）</label>
                  <div className="flex gap-1">
                    <input type="number" value={step.timeMin ?? ''}
                      onChange={e => setBakingSteps(prev => prev.map((s, i) => i === idx ? { ...s, timeMin: e.target.value ? parseFloat(e.target.value) : null } : s))}
                      className="field-input text-sm py-1.5 flex-1" placeholder="例: 20" />
                    {bakingSteps.length > 1 && (
                      <button type="button"
                        onClick={() => setBakingSteps(prev => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-stone-300 hover:text-red-500">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {bakingSteps.length < 3 && (
              <button type="button"
                onClick={() => setBakingSteps(prev => [...prev, { steam: 'OFF', topHeat: null, bottomHeat: null, timeMin: null }])}
                className="btn-secondary text-sm flex items-center gap-2 w-fit">
                <Plus className="w-4 h-4" />
                焼成段階を追加（最大3段階）
              </button>
            )}
          </div>
        )}
      </div>

      {/* ============================================================
          作り方
          ============================================================ */}
      <div className="card space-y-3">
        <h2 className="section-title">作り方</h2>
        {steps.map((step, idx) => (
          <div key={idx} className="flex gap-2 items-start">
            <span className="mt-2.5 text-xs font-bold text-brand-500 w-5 text-center flex-shrink-0">{idx + 1}</span>
            <input type="text" value={step} onChange={e => setSteps(prev => prev.map((s, i) => i === idx ? e.target.value : s))}
              className="field-input text-sm flex-1" placeholder={`手順${idx + 1}`} />
            {steps.length > 1 && (
              <button type="button" onClick={() => removeStep(idx)}
                className="mt-2 p-1.5 text-stone-300 hover:text-red-500">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={addStep}
          className="btn-secondary text-sm flex items-center gap-2 w-fit">
          <Plus className="w-4 h-4" />
          手順を追加
        </button>
      </div>

      {/* ============================================================
          ラベル印刷で出る注意（2026-12-28）
          以前はラベル印刷画面で初めて分かり、レシピに戻って直す必要があった
          ============================================================ */}
      {(() => {
        const list = ingredients.flatMap((ing, idx) => warningsOf(ing).map(w => ({ ...w, idx, name: ing.name.trim() })));
        return (
          <div className={list.length > 0 ? 'alert-warning' : 'alert-info'}>
            {list.length > 0 ? <AlertTriangle className="w-5 h-5 flex-shrink-0" /> : <Info className="w-5 h-5 flex-shrink-0" />}
            <div className="text-sm space-y-2">
              {list.length > 0 && (
                <div>
                  <p className="font-medium">ラベルを印刷する前に確認が必要な材料があります（{list.length}件）</p>
                  <ul className="mt-1 space-y-0.5">
                    {list.map(w => <li key={`${w.idx}-${w.code}`}>• {w.idx + 1}. {w.name}：{w.message}</li>)}
                  </ul>
                  {list.some(w => w.fixInMaster) && (
                    <p className="mt-1">
                      <a href="/dashboard/ingredients" target="_blank" rel="noopener" className="underline font-medium">食材マスタを別のタブで開く</a>
                      （直してこの画面に戻ると、自動で判定し直します。入力中の内容は消えません）
                    </p>
                  )}
                </div>
              )}
              <p>
                {labelChecked
                  ? 'このレシピは「表示内容の確認」が済んでいますが、品名・材料・内容量・期限・保存方法などを変えて保存すると未確認に戻ります。'
                  : 'このレシピは「表示内容の確認」がまだ済んでいません。'}
                印刷の前に、保存後に開くレシピ画面の「この内容で確認済みにする」を押してください。
              </p>
            </div>
          </div>
        );
      })()}

      {/* ============================================================
          保存ボタン
          ============================================================ */}
      <div className="flex gap-3 pb-20 lg:pb-0">
        <button type="button" onClick={() => router.back()} className="btn-secondary">
          キャンセル
        </button>
        <button type="button" onClick={handleSave} disabled={loading}
          className="btn-primary flex items-center gap-2 flex-1 sm:flex-initial justify-center">
          {loading ? (
            <><Loader2 className="w-4 h-4 animate-spin" />{isEdit ? '更新中...' : '保存中...'}</>
          ) : (
            <><CheckCircle2 className="w-4 h-4" />{isEdit ? 'レシピを更新' : 'レシピを保存'}</>
          )}
        </button>
      </div>
    </div>
  );
}
