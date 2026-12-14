// ============================================================
// app/dashboard/recipes/[id]/page.tsx - レシピ詳細
// ============================================================
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Edit2, Tag, Trash2, Flame, Wheat,
  AlertTriangle, CheckCircle2, Loader2, Printer,
  ChevronRight, Info, TrendingUp, Copy, ShieldCheck, Lock,
  ShoppingBag, ChevronDown, EyeOff, Eye, FileText,
} from 'lucide-react';
import type { RecipeDetail } from '@/types';
import { checkRecipeCompliance, type ComplianceIssue } from '@/lib/compliance-check';
import { isOmittableWater } from '@/lib/allergen';
import NutritionClaims from '@/components/recipe/NutritionClaims';
import { generateEcText, EC_TEXT_STYLES, type EcTextStyle } from '@/lib/ec-text-generator';
import { calcElectricityCostEstimate, type ElectricityCostSettings } from '@/lib/electricity-cost';
import { getPlanLimits } from '@/lib/plan-limits';

// アレルゲン表示
function AllergenChip({ name, required }: { name: string; required: boolean }) {
  return (
    <span className={`badge text-xs ${required ? 'badge-red' : 'badge-yellow'}`}>
      {required && '⚑ '}{name}
    </span>
  );
}

// 栄養成分テーブル行
function NutritionRow({ label, value, unit, highlight }: { label: string; value: number | null; unit: string; highlight?: boolean }) {
  return (
    <div className={`flex justify-between py-2 text-sm border-b border-cream-100 last:border-0 ${highlight ? 'font-semibold' : ''}`}>
      <span className="text-stone-600">{label}</span>
      <span className={highlight ? 'text-stone-800' : 'text-stone-700'}>
        {value != null ? `${value}${unit}` : <span className="text-stone-300">—</span>}
      </span>
    </div>
  );
}

const REQUIRED_ALLERGENS = ['えび','かに','小麦','そば','卵','乳','落花生','くるみ','カシューナッツ'];  // 2026-04改正で9品目

export default function RecipeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { data: session } = useSession();
  // 2026-09修正: 以前はここで`session?.user?.plan === 'pro' || 'admin'`と直書きしており、
  // lib/plan-limits.tsのPLAN_LIMITSと別管理になっていた（プラン条件を変更する際に
  // このページだけ直し忘れるとズレるリスクがあった）。getPlanLimits()を単一の
  // 判定基準として使うよう統一する。
  const planLimits = getPlanLimits(session?.user?.plan ?? 'free');
  const canUseComplianceCheck = planLimits.canUseComplianceCheck;
  const canUseEcText = planLimits.canUseEcText;

  const [recipe,  setRecipe]  = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // 材料の一般名（ラベル表示用）をこの画面から直接編集する（2026-08新設）。
  // 以前はラベル印刷画面まで移動しないと一般名を設定できず手間だったため、
  // レシピ保存直後のこの詳細画面でもその場で設定できるようにする。
  // 一般名は食材マスタ側のフィールド（Ingredient.genericName）なので、
  // ここで更新すると同じ食材を使う他のレシピにも反映される点はラベル印刷画面と同じ。
  const [editingGenericFor, setEditingGenericFor] = useState<string | null>(null);
  const [genericNameInput,  setGenericNameInput]  = useState('');
  const [savingGeneric,     setSavingGeneric]     = useState(false);
  const [ecStyle, setEcStyle] = useState<EcTextStyle>('simple');
  // ラベル印刷がメインの使い方で、EC用テキスト生成は使う人・頻度とも限定的なため、
  // ページを占有しないよう初期状態は折りたたんでおく（クリックで開閉）
  const [ecExpanded, setEcExpanded] = useState(false);
  // 電気代目安計算（全プラン共通機能）。設定（電力量単価・オーブン消費電力）はアカウント単位
  // （app/dashboard/settings/page.tsxのProフィールタブ）に保存されているため、ここで別途取得する。
  const [electricitySettings, setElectricitySettings] = useState<ElectricityCostSettings>({ electricityUnitPrice: null, ovenPowerKw: null, ovenSteamExtraKw: null });
  useEffect(() => {
    fetch('/api/user/profile').then(r => r.json()).then(d => {
      if (d.success && d.data) {
        setElectricitySettings({
          electricityUnitPrice: d.data.electricityUnitPrice ?? null,
          ovenPowerKw:           d.data.ovenPowerKw           ?? null,
          ovenSteamExtraKw:      d.data.ovenSteamExtraKw      ?? null,
        });
      }
    }).catch(() => {});
  }, []);

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label}をコピーしました`);
    } catch { toast.error('コピーに失敗しました'); }
  };

  // silent=true の場合はページ全体のローディング表示を出さずに裏で再取得する
  // （一般名の保存後など、その場の変化だけ見せたい場合に使う）
  const fetchRecipe = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res  = await fetch(`/api/recipes/${id}`);
      const data = await res.json();
      if (data.success) {
        const r = data.data;
        if (r.bakingConditions && typeof r.bakingConditions === 'string') {
          try { r.bakingConditions = JSON.parse(r.bakingConditions); } catch { r.bakingConditions = []; }
        }
        if (!Array.isArray(r.bakingConditions)) r.bakingConditions = [];
        if (Array.isArray(r.allergens)) {
          r.allergens = { required: [], optional: [], all: r.allergens };
        }
        r.allergens = r.allergens ?? { required: [], optional: [], all: [] };
        setRecipe(r);
      } else if (!silent) {
        toast.error('レシピが見つかりません');
        router.push('/dashboard/recipes');
      }
    } catch { if (!silent) toast.error('取得に失敗しました'); }
    finally  { if (!silent) setLoading(false); }
  };

  useEffect(() => { fetchRecipe(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id, router]);

  // 材料1行の「ラベルに表示しない」をこの画面で切り替える（2026-10-28新設）。
  // 以前はレシピ編集画面に移動しないと切り替えられなかった。このレシピだけの設定（他のレシピには影響しない）。
  // 2026-10-28改善: 以前は「保存API完了（約4秒）→ レシピ全体の再取得（約4秒）」を待ってから表示を切り替えていたため
  // 8秒ほどぐるぐるしていた。押した時点で画面上の表示を先に切り替え（楽観的更新）、保存は裏で行う。
  // 原材料名の表示文字列などサーバー側で組み立てる部分は、保存後の静かな再取得（待たない）で追従させる。
  // 保存に失敗した場合は元の状態に戻してエラーを出す。
  const [togglingHideFor, setTogglingHideFor] = useState<string | null>(null);
  const setRowHidden = (rowId: string, hide: boolean) =>
    setRecipe(prev => prev ? ({
      ...prev,
      ingredients: prev.ingredients.map(i => i.id === rowId ? { ...i, hideFromLabel: hide } : i),
    }) : prev);
  const toggleHideFromLabel = async (rowId: string, hide: boolean) => {
    setTogglingHideFor(rowId);
    setRowHidden(rowId, hide);
    try {
      const res  = await fetch(`/api/recipes/${id}/ingredients/${rowId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hideFromLabel: hide }),
      });
      const data = await res.json();
      if (data.success) { toast.success(data.message); fetchRecipe(true); }
      else { setRowHidden(rowId, !hide); toast.error(data.error ?? '更新に失敗しました'); }
    } catch { setRowHidden(rowId, !hide); toast.error('通信エラー'); }
    finally { setTogglingHideFor(null); }
  };

  // 材料の一般名を保存する（食材マスタ側を更新するAPIなので、成功後は原材料名表示・
  // コンプライアンスチェック等も含めてレシピ全体を静かに再取得し直す）
  const saveGenericName = async (ingredientId: string) => {
    setSavingGeneric(true);
    try {
      const res  = await fetch(`/api/ingredients/${ingredientId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ genericName: genericNameInput.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        // 2026-08: 自分が所有していない共有食材の場合、食材マスタ本体ではなく「自分専用の
        // 表示名」として保存される（app/api/ingredients/[id]/route.ts参照）。他のユーザーには
        // 影響しない旨が伝わるよう、通常の更新（食材マスタ本体の更新）とはトーストの文言を分ける。
        toast.success(
          data.data?.isPersonalOverride
            ? '一般名（自分専用の表示名）を更新しました。他のご契約者様の表示には影響しません。'
            : '一般名を更新しました（同じ食材を使う他のレシピにも反映されます）'
        );
        setEditingGenericFor(null);
        await fetchRecipe(true);
      } else {
        toast.error(data.error ?? '更新に失敗しました');
      }
    } catch { toast.error('通信エラー'); }
    finally { setSavingGeneric(false); }
  };

  // 表示内容の確認記録（簡易承認）（2026-10-22）
  const [checkerName, setCheckerName] = useState('');
  const [savingCheck, setSavingCheck] = useState(false);
  useEffect(() => { try { setCheckerName(localStorage.getItem('label_checkerName') ?? ''); } catch {} }, []);
  const handleLabelCheck = async () => {
    if (!checkerName.trim()) { toast.error('確認者の名前を入力してください'); return; }
    setSavingCheck(true);
    try {
      try { localStorage.setItem('label_checkerName', checkerName.trim()); } catch {}
      const res = await fetch(`/api/recipes/${id}/label-check`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labelHash: (recipe as any)?.labelHash, checkedBy: checkerName.trim() }) });
      const data = await res.json();
      if (data.success) { toast.success(data.message); fetchRecipe(true); }
      else toast.error(data.error ?? '保存に失敗しました');
    } catch { toast.error('通信エラー'); }
    finally { setSavingCheck(false); }
  };

  // 中間品（自家製クリーム・生地など）として食材マスタに登録・更新する（2026-10-22）
  const [savingAsIngredient, setSavingAsIngredient] = useState(false);
  const handleAsIngredient = async () => {
    setSavingAsIngredient(true);
    try {
      const res  = await fetch(`/api/recipes/${id}/as-ingredient`, { method: 'POST' });
      const data = await res.json();
      if (data.success) { toast.success(data.message, { duration: 6000 }); fetchRecipe(true); }
      else toast.error(data.error ?? '登録に失敗しました');
    } catch { toast.error('通信エラー'); }
    finally { setSavingAsIngredient(false); }
  };

  const handleCopy = async () => {
    try {
      const res  = await fetch(`/api/recipes/${id}/copy`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast.success(`「${data.data.name}」を作成しました`);
        router.push(`/dashboard/recipes/${data.data.id}/edit`);
      } else {
        toast.error(data.error ?? 'コピーに失敗しました');
      }
    } catch { toast.error('通信エラー'); }
  };

    const handleDelete = async () => {
    setDeleting(true);
    try {
      const res  = await fetch(`/api/recipes/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) { toast.success('レシピを削除しました'); router.push('/dashboard/recipes'); }
      else toast.error(data.error ?? '削除に失敗しました');
    } catch { toast.error('通信エラー'); }
    finally { setDeleting(false); }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-brand-400" />
      </div>
    );
  }
  if (!recipe) return null;

  const per1 = recipe.nutritionPerUnit;
  const allergens = (recipe.allergens as unknown as { required: string[]; optional: string[]; all: string[] }) ?? { required: [], optional: [], all: [] };

  // 表示法令コンプライアンスチェック（Proプラン限定機能）。店舗（製造者情報）はこの画面では
  // 未確定のため、店舗に関するチェックはここでは行わない（渡さないことでスキップされる）。
  const complianceIssues: ComplianceIssue[] = canUseComplianceCheck
    ? checkRecipeCompliance({
        name: recipe.name,
        ingredients: recipe.ingredients.map(ing => ({
          ingredientName: ing.genericName || ing.ingredientName,
          amount: ing.amount,
          unit: ing.unit,
          isAdditive: ing.isAdditive,
          additiveReason: ing.additiveReason ?? undefined,
          originCountry: ing.originCountry ?? undefined,
          isPrimaryIngredient: ing.isPrimaryIngredient,
          hideFromLabel: ing.hideFromLabel,
          ingredientAlwaysHideFromLabel: ing.ingredientAlwaysHideFromLabel,
          masterAllergens: (ing as any).masterAllergens ?? null,
          masterName: (ing as any).masterName ?? null,
          compositeIngredients: (ing as any).compositeIngredients ?? null,
        })),
        allergens: allergens.all,
        contentAmount: recipe.contentAmount,
        storageMethod: recipe.storageMethod,
        shelfLifeDays: recipe.shelfLifeDays,
        barcode: recipe.barcode,
      })
    : [];
  const severityStyle: Record<ComplianceIssue['severity'], string> = {
    error:   'text-red-600',
    warning: 'text-amber-600',
    info:    'text-stone-500',
  };

  // EC商品ページ用テキスト自動生成（Proプラン限定機能）。外部AIは使わず、
  // 登録済みのレシピ情報からテンプレートで下書きテキストを組み立てる（生成コストゼロ）。
  const ecText = canUseEcText
    ? generateEcText({
        name: recipe.name,
        categoryName: recipe.categoryName,
        ingredientsLabel: recipe.ingredientsLabel,
        allergens: allergens.all,
        contentAmount: recipe.contentAmount,
        storageMethod: recipe.storageMethod,
        shelfLifeDays: recipe.shelfLifeDays,
        shelfLifeType: recipe.shelfLifeType,
        qualityControl: recipe.qualityControl,
        nutritionPerUnit: per1,
      }, ecStyle)
    : null;

  // 電気代目安（全プラン共通）。設定が未入力、または焼成条件に時間が1つも入力されていない場合はnull
  const electricityEstimate = calcElectricityCostEstimate(recipe.bakingConditions, electricitySettings, recipe.unitCount);
  const electricitySettingsMissing = electricitySettings.electricityUnitPrice == null || electricitySettings.ovenPowerKw == null;

  return (
    <div className="max-w-3xl space-y-5 animate-fade-in">
      {/* ヘッダー */}
      <div className="flex items-center gap-3">
        {/* 2026-11-12変更: 以前はrouter.back()でブラウザ履歴を1つ戻していたため、
            一覧→レシピ→ラベル印刷→「レシピに戻る」→レシピ と進むと、「←」でラベル印刷画面に
            戻ってしまい一覧に戻れなかった。一覧が覚えておいたURL（検索語・ページ番号付き）へ
            常に移動するように変更。覚えていなければ一覧トップへ。 */}
        <button
          type="button"
          title="レシピ一覧に戻る"
          onClick={() => {
            let listUrl = '/dashboard/recipes';
            try {
              const saved = sessionStorage.getItem('foodlabel:recipesListUrl');
              if (saved && saved.startsWith('/dashboard/recipes')) listUrl = saved;
            } catch { /* 取得できなければ一覧トップ */ }
            router.push(listUrl);
          }}
          className="btn-ghost p-2"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-stone-800 font-display">{recipe.name}</h1>
          {recipe.categoryName && (
            <span className="text-xs text-stone-400">{recipe.categoryName}</span>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/dashboard/labels?recipeId=${id}`}
            className="btn-primary flex items-center gap-2 text-sm">
            <Printer className="w-4 h-4" />
            ラベル印刷
          </Link>
          {/* 2026-11新設: 商品規格書（卸先・道の駅向け、A4縦1ページ） */}
          <Link href={`/dashboard/recipes/spec-sheet?ids=${id}`}
            className="btn-secondary flex items-center gap-2 text-sm">
            <FileText className="w-4 h-4" />
            商品規格書
          </Link>
          {/* 2026-11新設: POP・プライスカード */}
          <Link href={`/dashboard/recipes/pop?ids=${id}`}
            className="btn-secondary flex items-center gap-2 text-sm">
            <Tag className="w-4 h-4" />
            POP
          </Link>
          <button onClick={handleCopy}
            className="btn-secondary flex items-center gap-2 text-sm">
            <Copy className="w-4 h-4" />
            コピー
          </button>
          <Link href={`/dashboard/recipes/${id}/edit`}
            className="btn-secondary flex items-center gap-2 text-sm">
            <Edit2 className="w-4 h-4" />
            編集
          </Link>
          <button onClick={() => setShowDeleteConfirm(true)}
            className="p-2.5 rounded-xl border border-cream-300 text-stone-400 hover:text-red-500 hover:border-red-200 transition-colors">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 表示内容の確認記録（2026-10-22） */}
      {(() => {
        const lc = (recipe as any).labelCheck as { checkedAt: string | null; checkedBy: string | null; isCurrent: boolean } | undefined;
        const fmt = (d: string) => new Date(d).toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
        const ok = !!lc?.isCurrent;
        return (
          <div className={`rounded-xl border px-3 py-2 text-sm flex flex-wrap items-center gap-2 ${ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
            <span className="font-medium">表示内容の確認：</span>
            {ok
              ? <span>確認済み（{lc!.checkedAt ? fmt(lc!.checkedAt) : ''}・{lc!.checkedBy}）</span>
              : lc?.checkedAt
                ? <span>前回の確認（{fmt(lc.checkedAt)}・{lc.checkedBy}）以降に、原材料・アレルゲン・栄養成分などの表示内容が変わりました。</span>
                : <span>まだ確認されていません。</span>}
            {!ok && (
              <span className="flex items-center gap-2 ml-auto">
                <input type="text" value={checkerName} onChange={e => setCheckerName(e.target.value)} placeholder="確認者名"
                  className="field-input text-xs py-1 w-28" />
                <button onClick={handleLabelCheck} disabled={savingCheck} className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50">
                  {savingCheck ? '保存中…' : 'この内容で確認済みにする'}
                </button>
              </span>
            )}
          </div>
        );
      })()}

      {/* 中間品として使う（2026-10-22） */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 bg-cream-50 border border-cream-200 rounded-xl px-3 py-2">
        {(recipe as any).asIngredient ? (
          <>
            <span>このレシピは食材「{(recipe as any).asIngredient.name}」（中間品）として他のレシピで使えます。保存するたびに自動で更新されます。</span>
            <button onClick={handleAsIngredient} disabled={savingAsIngredient} className="underline text-brand-600 disabled:opacity-50">今すぐ更新</button>
          </>
        ) : (
          <>
            <span>カスタード・生地などの仕込み品なら、食材として他のレシピの材料に使えます（ラベルでは内訳が自動で展開されます）。</span>
            <button onClick={handleAsIngredient} disabled={savingAsIngredient} className="underline text-brand-600 disabled:opacity-50">
              {savingAsIngredient ? '登録中…' : '中間品として食材マスタに登録'}
            </button>
          </>
        )}
      </div>

      {/* 未確認成分の警告 */}
      {recipe.hasUnconfirmedNutrition && (
        <div className="alert-warning">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <div>
            <p className="font-medium">成分未確認の食材があります</p>
            <p className="text-sm mt-0.5">栄養成分値は不完全です。
              <Link href="/dashboard/ingredients" className="underline ml-1">食材マスタ</Link>
              で成分情報を設定してください。
            </p>
          </div>
        </div>
      )}

      {/* ============================================================
          表示法令コンプライアンスチェック（Proプラン限定機能）
          ============================================================ */}
      {canUseComplianceCheck ? (
        <div className="card space-y-3">
          <h2 className="section-title flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-500" />
            表示コンプライアンスチェック
            <span className="badge bg-brand-100 text-brand-700 text-[10px] ml-1">Pro</span>
          </h2>
          {complianceIssues.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-green-600">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              主要な表示項目に不備は見つかりませんでした
            </div>
          ) : (
            <ul className="space-y-2">
              {complianceIssues.map(issue => (
                <li key={issue.code} className={`flex items-start gap-2 text-sm ${severityStyle[issue.severity]}`}>
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">{issue.message}</p>
                    {issue.hint && <p className="text-xs opacity-80 mt-0.5">{issue.hint}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-stone-400 pt-1 border-t border-cream-100">
            ※ このチェックは表示ミスを減らすための参考情報であり、食品表示法への適合を保証するものではありません。最終的な表示内容は必ずご自身でご確認ください。
          </p>
        </div>
      ) : (
        <div className="card flex items-center justify-between gap-3 bg-cream-50">
          <div className="flex items-center gap-2 text-sm text-stone-500">
            <Lock className="w-4 h-4 flex-shrink-0" />
            表示コンプライアンスチェックはProプラン限定機能です
          </div>
          <Link href="/dashboard/upgrade" className="text-brand-600 text-sm font-medium hover:underline whitespace-nowrap">
            詳しく見る →
          </Link>
        </div>
      )}

      {/* ============================================================
          原材料・アレルゲン（ラベル表示内容）
          ============================================================ */}
      <div className="card space-y-4">
        <h2 className="section-title flex items-center gap-2">
          <Tag className="w-5 h-5 text-brand-500" />
          ラベル表示内容
        </h2>

        <div>
          <label className="text-xs font-semibold text-stone-500 uppercase tracking-wide">原材料名（重量順）</label>
          <div className="mt-1.5 p-3 bg-cream-50 rounded-xl text-sm leading-relaxed border border-cream-200">
            {recipe.ingredientsLabel || <span className="text-stone-400">原材料が登録されていません</span>}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-stone-500 uppercase tracking-wide">アレルゲン</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {allergens.all?.length > 0 ? (
              allergens.all.map((a: string) => (
                <AllergenChip key={a} name={a} required={REQUIRED_ALLERGENS.includes(a)} />
              ))
            ) : (
              <span className="text-sm text-stone-400">アレルゲンなし（または未確認）</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          {recipe.contentAmount && (
            <div className="bg-cream-50 rounded-xl p-3">
              <div className="text-xs text-stone-400 mb-1">内容量</div>
              <div className="font-medium">{recipe.contentAmount}</div>
            </div>
          )}
          {recipe.shelfLifeDays != null && (
            <div className="bg-cream-50 rounded-xl p-3">
              <div className="text-xs text-stone-400 mb-1">{recipe.shelfLifeType === 'BEST_BEFORE' ? '賞味期限' : '消費期限'}</div>
              <div className="font-medium">{recipe.shelfLifeDays}日間</div>
            </div>
          )}
          {recipe.barcode && (
            <div className="bg-cream-50 rounded-xl p-3">
              <div className="text-xs text-stone-400 mb-1">バーコード</div>
              <div className="font-medium font-mono">{recipe.barcode}</div>
            </div>
          )}
          {recipe.storageMethod && (
            <div className="bg-cream-50 rounded-xl p-3 sm:col-span-2">
              <div className="text-xs text-stone-400 mb-1">保存方法</div>
              <div className="font-medium text-xs">{recipe.storageMethod}</div>
            </div>
          )}
          {recipe.printComment && (
            <div className="bg-cream-50 rounded-xl p-3 sm:col-span-2">
              <div className="text-xs text-stone-400 mb-1">印字コメント</div>
              <div className="font-medium text-xs">{recipe.printComment}</div>
            </div>
          )}
          {recipe.qualityControl && (
            <div className="bg-cream-50 rounded-xl p-3 sm:col-span-2">
              <div className="text-xs text-stone-400 mb-1">お客様へのお願い・注意事項</div>
              <div className="font-medium text-xs">{recipe.qualityControl}</div>
            </div>
          )}
        </div>
      </div>

      {/* ============================================================
          材料一覧
          ============================================================ */}
      <div className="card">
        <h2 className="section-title flex items-center gap-2">
          <Wheat className="w-5 h-5 text-amber-500" />
          材料（{recipe.unitCount}個分）
        </h2>
        <table className="table-base w-full" style={{tableLayout:"fixed"}}>
          <thead>
            <tr>
              <th style={{width:"30%"}}>材料名</th>
              <th className="text-right" style={{width:"12%"}}>分量</th>
              <th className="text-right hidden sm:table-cell" style={{width:"12%"}}>原価</th>
              <th className="text-right hidden sm:table-cell" style={{width:"14%"}}>熱量</th>
              <th className="text-right hidden sm:table-cell" style={{width:"14%"}}>食塩相当量</th>
              <th className="hidden sm:table-cell" style={{width:"18%"}}>アレルゲン</th>
            </tr>
          </thead>
          <tbody>
            {recipe.ingredients.map(ing => (
              <tr key={ing.id}>
                <td>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`font-medium ${(ing.hideFromLabel || ing.ingredientAlwaysHideFromLabel || isOmittableWater(ing.genericName || ing.ingredientName)) ? 'text-stone-400' : ''}`}>{ing.genericName || ing.ingredientName}</span>
                    {ing.genericName && ing.genericName !== ing.ingredientName && (
                      <span className="text-xs text-stone-400">（{ing.ingredientName}）</span>
                    )}
                    {ing.nutritionUnconfirmed && (
                      <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" aria-label="成分未確認" />
                    )}
                    {ing.originCountry && (
                      <span className="badge badge-brand text-xs">{ing.originCountry}</span>
                    )}
                  </div>
                  {/* 一般名（ラベル表示用）をこの場で設定・編集する（2026-08新設）。
                      ingredientIdが無い（食材マスタに紐づいていない自由入力の材料）場合は
                      一般名の概念自体が無いため編集リンクを出さない */}
                  {ing.ingredientId && (
                    editingGenericFor === ing.ingredientId ? (
                      <span className="flex items-center gap-1 mt-1">
                        <input type="text" value={genericNameInput} onChange={e => setGenericNameInput(e.target.value)}
                          placeholder="ラベル表示用の一般名（例:バター）" autoFocus
                          className="field-input py-1 text-xs w-48" />
                        <button type="button" disabled={savingGeneric} onClick={() => saveGenericName(ing.ingredientId as string)}
                          className="text-xs text-brand-600 font-medium hover:underline disabled:opacity-50">
                          {savingGeneric ? '保存中...' : '保存'}
                        </button>
                        <button type="button" onClick={() => setEditingGenericFor(null)}
                          className="text-xs text-stone-400 hover:underline">
                          キャンセル
                        </button>
                      </span>
                    ) : (
                      <button type="button"
                        onClick={() => { setEditingGenericFor(ing.ingredientId as string); setGenericNameInput(ing.genericName ?? ''); }}
                        className="mt-1 text-xs text-brand-600 hover:underline">
                        {ing.genericName
                          ? `表示名: ${ing.genericName}${ing.genericNameConfirmed === false ? '（要確認）' : ''} を編集`
                          : '一般名を設定'}
                      </button>
                    )
                  )}
                  {/* ラベル（原材料名）への表示・非表示（2026-10-28新設）。
                      水・お湯は全ユーザー共通で自動非表示、食材マスタで「常に非表示」の食材はマスタ側の設定のため、
                      どちらもここでは切り替えボタンを出さず理由だけ表示する */}
                  <div className="mt-1">
                    {isOmittableWater(ing.genericName || ing.ingredientName) ? (
                      <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                        <EyeOff className="w-3 h-3" />ラベル非表示（水・お湯は自動で表示しません）
                      </span>
                    ) : ing.ingredientAlwaysHideFromLabel ? (
                      <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                        <EyeOff className="w-3 h-3" />ラベル非表示（食材マスタで「常に非表示」）
                      </span>
                    ) : (
                      <button type="button" disabled={togglingHideFor === ing.id}
                        onClick={() => toggleHideFromLabel(ing.id, !ing.hideFromLabel)}
                        className={`inline-flex items-center gap-1 text-xs hover:underline disabled:opacity-50 ${ing.hideFromLabel ? 'text-orange-600' : 'text-stone-500'}`}>
                        {ing.hideFromLabel ? (
                          <><EyeOff className="w-3 h-3" />このレシピのラベルに非表示中（表示に戻す）</>
                        ) : (
                          <><Eye className="w-3 h-3" />このレシピのラベルに表示しない</>
                        )}
                      </button>
                    )}
                  </div>
                </td>
                <td className="text-right font-medium">{ing.amount}{ing.unit}</td>
                <td className="text-right text-stone-500 hidden sm:table-cell">
                  {ing.costTotal != null ? `¥${Math.round(ing.costTotal)}` : '—'}
                </td>
                <td className="text-right text-stone-500 hidden sm:table-cell text-xs">
                  {ing.nutrition?.energyKcal != null ? `${Math.round(ing.nutrition.energyKcal)}kcal` : '—'}
                </td>
                <td className="text-right text-stone-500 hidden sm:table-cell text-xs">
                  {ing.nutrition?.saltEquivalent != null ? `${ing.nutrition.saltEquivalent}g` : '—'}
                </td>
                <td className="hidden sm:table-cell">
                  <div className="flex flex-wrap gap-1">
                    {((ing as any).allergensLive ?? ing.allergenOverride)?.map((a: string) => (
                      <span key={a} className={`badge text-[10px] ${REQUIRED_ALLERGENS.includes(a) ? 'badge-red' : 'badge-yellow'}`}>{a}</span>
                    ))}
                  </div>
                </td>
                <td></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="font-semibold text-stone-700">合計</td>
              <td className="text-right font-semibold text-stone-600">{recipe.totalWeightG != null ? `${recipe.totalWeightG}g` : '—'}</td>
              <td className="text-right font-semibold text-brand-600 hidden sm:table-cell">
                {recipe.totalCost != null ? `¥${Math.round(recipe.totalCost)}` : '—'}
              </td>
              <td className="text-right font-semibold hidden sm:table-cell text-xs">
                {recipe.nutrition?.energyKcal != null ? `${Math.round(recipe.nutrition.energyKcal)}kcal` : '—'}
              </td>
              <td className="text-right font-semibold hidden sm:table-cell text-xs">
                {recipe.nutrition?.saltEquivalent != null ? `${recipe.nutrition.saltEquivalent}g` : '—'}
              </td>
              <td className="hidden sm:table-cell"></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* ============================================================
          栄養成分 & 原価
          ============================================================ */}
      <div className="grid sm:grid-cols-2 gap-5">
        {/* 栄養成分 */}
        <div className="card">
          <h2 className="section-title flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-500" />
            栄養成分（1個あたり）
          </h2>
          <div className="text-xs text-stone-400 mb-3">※推定値</div>
          <NutritionRow label="熱量"       value={per1?.energyKcal    ?? null} unit="kcal" highlight />
          <NutritionRow label="たんぱく質" value={per1?.protein       ?? null} unit="g" />
          <NutritionRow label="脂質"       value={per1?.fat           ?? null} unit="g" />
          <NutritionRow label="炭水化物"   value={per1?.carbohydrate  ?? null} unit="g" />
          <NutritionRow label="　糖質"     value={per1?.sugar         ?? null} unit="g" />
          <NutritionRow label="　食物繊維" value={per1?.dietaryFiber  ?? null} unit="g" />
          <NutritionRow label="食塩相当量" value={per1?.saltEquivalent ?? null} unit="g" highlight />
          <NutritionRow label="コレステロール" value={per1?.cholesterol ?? null} unit="mg" />
        </div>

        {/* 原価 */}
        <div className="card">
          <h2 className="section-title flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-green-500" />
            原価計算
          </h2>
          <div className="space-y-3">
            <div className="flex justify-between py-2 border-b border-cream-100">
              <span className="text-stone-600 text-sm">材料合計原価</span>
              <span className="font-medium">{recipe.totalCost != null ? `¥${Math.round(recipe.totalCost)}` : '—'}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-cream-100">
              <span className="text-stone-600 text-sm">1個あたり原価</span>
              <span className="font-medium text-brand-600">{recipe.unitCost != null ? `¥${Math.round(recipe.unitCost)}` : '—'}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-cream-100">
              <span className="text-stone-600 text-sm">販売価格</span>
              <span className="font-medium">{recipe.salePrice != null ? `¥${recipe.salePrice}` : '未設定'}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-cream-100">
              <span className="text-stone-600 text-sm">原価率</span>
              {recipe.costRate != null ? (
                <span className={`font-bold text-lg ${recipe.costRate < 0.3 ? 'text-green-600' : recipe.costRate < 0.4 ? 'text-yellow-600' : 'text-red-600'}`}>
                  {(recipe.costRate * 100).toFixed(1)}%
                </span>
              ) : <span className="text-stone-400">—</span>}
            </div>
          </div>
        </div>
      </div>

      {/* 栄養強調表示の判定（目安）。2026-11新設・lib/nutrition-claims.ts */}
      <NutritionClaims
        perUnit={per1 as any}
        total={(recipe as any).nutrition}
        totalWeightG={recipe.totalWeightG ?? null}
        contentAmount={recipe.contentAmount ?? null}
        unitCount={recipe.unitCount}
        hasUnconfirmedNutrition={!!recipe.hasUnconfirmedNutrition}
      />

      {/* ============================================================
          焼成条件
          ============================================================ */}
      {recipe.bakingConditions && recipe.bakingConditions.length > 0 && (
        <div className="card">
          <h2 className="section-title">焼成条件</h2>
          <div className="space-y-2">
            {recipe.bakingConditions.map((step, idx) => (
              <div key={idx} className="flex gap-4 p-3 bg-cream-50 rounded-xl text-sm">
                <span className="font-medium text-stone-500">段階{idx+1}</span>
                <span>スチーム: <strong>{step.steam ?? '—'}</strong></span>
                {step.topHeat    != null && <span>上火: <strong>{step.topHeat}℃</strong></span>}
                {step.bottomHeat != null && <span>下火: <strong>{step.bottomHeat}℃</strong></span>}
                {step.timeMin    != null && <span>時間: <strong>{step.timeMin}分</strong></span>}
              </div>
            ))}
          </div>
          {electricityEstimate ? (
            <div className="mt-3 pt-3 border-t border-cream-100 flex items-center justify-between gap-2 text-sm">
              <span className="text-stone-500">電気代目安（このレシピ1回分・{electricityEstimate.totalHours}時間）</span>
              <span className="font-semibold text-stone-800">
                約{electricityEstimate.totalYen}円
                {electricityEstimate.perUnitYen != null && <span className="text-stone-400 font-normal ml-1">（1個あたり約{electricityEstimate.perUnitYen}円）</span>}
              </span>
            </div>
          ) : electricitySettingsMissing ? (
            <div className="mt-3 pt-3 border-t border-cream-100 text-xs text-stone-400">
              <Link href="/dashboard/settings" className="text-brand-600 hover:underline">設定</Link>
              で電力量単価・オーブン消費電力を入力すると、電気代の目安がここに表示されます。
            </div>
          ) : null}
        </div>
      )}

      {/* 作り方 */}
      {recipe.steps.length > 0 && (
        <div className="card">
          <h2 className="section-title">作り方</h2>
          <ol className="space-y-2">
            {recipe.steps.map((step, idx) => (
              <li key={idx} className="flex gap-3 text-sm">
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-100 text-brand-700 font-bold text-xs flex items-center justify-center mt-0.5">
                  {idx + 1}
                </span>
                <span className="text-stone-700 pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* ============================================================
          EC商品ページ用テキスト自動生成（Proプラン限定機能）
          ラベル印刷がメインの使い方であるため、ページ下部に控えめに配置し、
          初期状態は折りたたんでおく
          ============================================================ */}
      {canUseEcText ? (
        <div className="card space-y-0">
          <button type="button" onClick={() => setEcExpanded(v => !v)}
            className="w-full flex items-center justify-between gap-2">
            <h2 className="section-title flex items-center gap-2 mb-0">
              <ShoppingBag className="w-5 h-5 text-brand-500" />
              ECページ用テキスト自動生成
              <span className="badge bg-brand-100 text-brand-700 text-[10px] ml-1">Pro</span>
            </h2>
            <ChevronDown className={`w-4 h-4 text-stone-400 flex-shrink-0 transition-transform ${ecExpanded ? 'rotate-180' : ''}`} />
          </button>

          {ecExpanded && ecText && (
            <div className="space-y-4 pt-4 mt-4 border-t border-cream-100">
              <div className="flex flex-wrap gap-2">
                {EC_TEXT_STYLES.map(s => (
                  <button key={s.key} type="button" onClick={() => setEcStyle(s.key)}
                    title={s.desc}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      ecStyle === s.key
                        ? 'bg-brand-500 border-brand-500 text-white'
                        : 'border-cream-300 text-stone-500 hover:border-brand-300'
                    }`}>
                    {s.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-500 uppercase tracking-wide">キャッチコピー候補</label>
                <ul className="mt-1.5 space-y-1.5">
                  {ecText.catchcopies.map((c, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 p-2.5 bg-cream-50 rounded-xl text-sm border border-cream-200">
                      <span className="text-stone-700">{c}</span>
                      <button type="button" onClick={() => handleCopyText(c, 'キャッチコピー')}
                        className="btn-ghost p-1.5 flex-shrink-0">
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-500 uppercase tracking-wide">商品ページ全文（下書き）</label>
                  <button type="button" onClick={() => handleCopyText(ecText.fullText, '全文')}
                    className="btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3">
                    <Copy className="w-3.5 h-3.5" />全文をコピー
                  </button>
                </div>
                <textarea readOnly value={ecText.fullText} rows={10}
                  className="mt-1.5 w-full p-3 bg-cream-50 rounded-xl text-sm leading-relaxed border border-cream-200 text-stone-700 resize-y" />
              </div>

              <p className="text-xs text-stone-400 pt-1 border-t border-cream-100">
                ※ 登録内容から自動生成した下書きです（コピーされる本文には含まれません）。実際の販売ページに掲載する前に、表現内容（景品表示法等）や表示内容（食品表示法等）を必ずご自身でご確認・修正してください。
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="card flex items-center justify-between gap-3 bg-cream-50">
          <div className="flex items-center gap-2 text-sm text-stone-500">
            <Lock className="w-4 h-4 flex-shrink-0" />
            ECページ用テキスト自動生成はProプラン限定機能です
          </div>
          <Link href="/dashboard/upgrade" className="text-brand-600 text-sm font-medium hover:underline whitespace-nowrap">
            詳しく見る →
          </Link>
        </div>
      )}

      {/* 削除確認ダイアログ */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-warm-lg p-6 max-w-sm w-full">
            <h3 className="font-bold text-stone-800 text-lg mb-2">レシピを削除しますか？</h3>
            <p className="text-stone-500 text-sm mb-5">「{recipe.name}」を削除します。この操作は取り消せません。</p>
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteConfirm(false)} className="btn-secondary flex-1">キャンセル</button>
              <button onClick={handleDelete} disabled={deleting} className="btn-danger flex-1 flex items-center justify-center gap-2">
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
