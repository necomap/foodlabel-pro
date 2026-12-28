// ============================================================
// app/dashboard/labels/page.tsx - ラベル印刷ページ
// ============================================================
'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Printer, RefreshCw, Settings, AlertTriangle, ChevronLeft, ChevronDown, Eye, Loader2, CheckCircle2, Info, Bookmark, Save, Trash2, Lock, History, Usb } from 'lucide-react';
import toast from 'react-hot-toast';
import type { LabelTemplateConfig, LabelContent } from '@/types';
import { printFoodLabel } from '@/lib/bpac-print';
import { printHtmlDocument } from '@/lib/print-html';
import { searchRecipes } from '@/lib/recipe-search';
import PrintGuide from '@/components/label/PrintGuide';
import { resolveStoragePattern, type StoragePreset, type StorageVariant, type StorageBase } from '@/lib/storage-pattern';

interface RecipeOption { id: string; name: string; nameKana?: string | null; variationName?: string | null; shelfLifeDays: number | null; shelfLifeType: string; contentAmount: string | null; }
interface ShopOption   { id: string; shopName: string; isDefault: boolean; }


// レシピ検索付きセレクト
function RecipeSearchSelect({ recipes, value, onChange }: {
  recipes: Array<{id:string;name:string;nameKana?:string|null;variationName?:string|null}>;
  value:    string;
  onChange: (v:string) => void;
}) {
  const [search, setSearch] = useState('');
  const [open,   setOpen]   = useState(false);
  const filtered = searchRecipes(recipes, search).items;
  const selected = recipes.find(r => r.id === value);
  return (
    <div className="relative">
      <div className="field-input flex items-center gap-2 cursor-pointer" onClick={() => setOpen(!open)}>
        <span className={selected ? 'text-stone-800' : 'text-stone-400'}>
          {selected ? `${selected.name}${selected.variationName ? '　' + selected.variationName : ''}` : 'レシピを選択...'}
        </span>
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-cream-300 rounded-xl shadow-warm-lg overflow-hidden">
          <div className="p-2 border-b border-cream-200">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              className="field-input py-1.5 text-sm" placeholder="レシピ名で検索（例：米粉　パン）" autoFocus />
          </div>
          <div className="max-h-60 overflow-y-auto">
            <button type="button" className="w-full text-left px-3 py-2 text-sm text-stone-400 hover:bg-cream-50"
              onClick={() => { onChange(''); setOpen(false); setSearch(''); }}>
              選択解除
            </button>
            {filtered.map(r => (
              <button key={r.id} type="button"
                className={`w-full text-left px-3 py-2 text-sm hover:bg-cream-50 ${value===r.id?'bg-brand-50 text-brand-700 font-medium':''}`}
                onClick={() => { onChange(r.id); setOpen(false); setSearch(''); }}>
                {r.name}
                {r.variationName && <span className="text-stone-400 ml-1.5 font-normal">{r.variationName}</span>}
              </button>
            ))}
            {filtered.length === 0 && <p className="px-3 py-3 text-sm text-stone-400">見つかりません</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// 2026-09-30新設: 用紙プリセット。選ぶとラベル幅・高さ（ラベルプリンタ）または列×行（A4）が入る。
// 特定メーカーの型番には依存させず、よく使われるサイズ・面付けだけを並べている。
const PAPER_PRESETS: Array<{ id: string; device: 'LABEL_PRINTER' | 'A4_PRINTER'; label: string; w?: number; h?: number; cols?: number; rows?: number }> = [
  { id: 'l62x60',   device: 'LABEL_PRINTER', label: '幅62 × 高さ60mm（62mm幅ロール・標準）', w: 62,  h: 60 },
  { id: 'l62x80',   device: 'LABEL_PRINTER', label: '幅62 × 高さ80mm（62mm幅ロール・項目が多いとき）', w: 62,  h: 80 },
  { id: 'l62x100',  device: 'LABEL_PRINTER', label: '幅62 × 高さ100mm（62mm幅ロール・長め）', w: 62,  h: 100 },
  { id: 'l60x60',   device: 'LABEL_PRINTER', label: '幅60 × 高さ60mm', w: 60,  h: 60 },
  { id: 'l50x70',   device: 'LABEL_PRINTER', label: '幅50 × 高さ70mm', w: 50,  h: 70 },
  { id: 'l40x60',   device: 'LABEL_PRINTER', label: '幅40 × 高さ60mm（小さめ）', w: 40,  h: 60 },
  { id: 'l100x100', device: 'LABEL_PRINTER', label: '幅100 × 高さ100mm（100mm幅ロール）', w: 100, h: 100 },
  { id: 'a1x1',  device: 'A4_PRINTER', label: 'A4 ノーカット（1面）', cols: 1, rows: 1 },
  { id: 'a2x4',  device: 'A4_PRINTER', label: 'A4 8面（2列×4行）',   cols: 2, rows: 4 },
  { id: 'a2x5',  device: 'A4_PRINTER', label: 'A4 10面（2列×5行）',  cols: 2, rows: 5 },
  { id: 'a2x6',  device: 'A4_PRINTER', label: 'A4 12面（2列×6行）',  cols: 2, rows: 6 },
  { id: 'a3x5',  device: 'A4_PRINTER', label: 'A4 15面（3列×5行）',  cols: 3, rows: 5 },
  { id: 'a3x6',  device: 'A4_PRINTER', label: 'A4 18面（3列×6行）',  cols: 3, rows: 6 },
  { id: 'a3x7',  device: 'A4_PRINTER', label: 'A4 21面（3列×7行）',  cols: 3, rows: 7 },
  { id: 'a3x8',  device: 'A4_PRINTER', label: 'A4 24面（3列×8行）',  cols: 3, rows: 8 },
];

export default function LabelsPage() {
  const searchParams = useSearchParams();
  const iframeRef    = useRef<HTMLIFrameElement>(null);

  // 補助：localStorageからの取得
  const loadValue = (key: string, def: string) => {
    if (typeof window === 'undefined') return def;
    return localStorage.getItem('label_' + key) ?? def;
  };

  const [recipes,  setRecipes]  = useState<RecipeOption[]>([]);
  const [shops,    setShops]    = useState<ShopOption[]>([]);
  const [recipeId, setRecipeId] = useState('');
  const [shopId,   setShopId]   = useState('');
  const [loading,  setLoading]  = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [generated, setGenerated] = useState(false);
  const [generatedKey, setGeneratedKey] = useState('');  // 生成したときの印刷内容（変更の検知用）
  // previewHtmlが「1枚プレビュー」（isPreview:true、はみ出し警告バッジ入り）由来か、
  // 「ラベルを生成」（isPreview:false、印刷用のクリーンなHTML）由来かを区別するフラグ。
  // これが無いと、プレビュー直後に印刷ボタンを押した際、警告バッジ付きのHTMLが
  // そのまま印刷されてしまう（品名がバッジに押し出されて欠ける等の不具合の原因になっていた）。
  const [printReady, setPrintReady] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [printStats, setPrintStats] = useState<{used: number; limit: number; resetDate: string; isPremium: boolean; todayCount: number; canUseLotTracking?: boolean; canUseStockSync?: boolean; stockSyncConfigured?: boolean} | null>(null);

  // b-PAC連携（Windows＋Brother QL-820NWB限定・任意）。設定画面でテンプレートパスが
  // 入力されている場合のみ「b-PAC印刷」ボタンを表示する。labelContentは「ラベルを生成」で
  // 得た構造化データ（HTMLではなくbpac.jsに差し込む用）で、printReadyがtrueの間だけ使う。
  const [bpacTemplatePath, setBpacTemplatePath] = useState('');
  const [labelContent, setLabelContent] = useState<LabelContent | null>(null);
  const [bpacPrinting, setBpacPrinting] = useState(false);
  // ロット番号トレーサビリティ（Proプラン限定・任意入力）
  const [lots, setLots] = useState<Array<{ ingredientName: string; lotNumber: string }>>([]);

  // ラベルデザインテンプレート（Proプラン限定機能）
  const [labelTemplates,     setLabelTemplates]     = useState<Array<{id:string; name:string; config: LabelTemplateConfig}>>([]);
  const [canUseTemplates,    setCanUseTemplates]    = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateSaving,     setTemplateSaving]     = useState(false);
  const [templateDeleting,   setTemplateDeleting]   = useState<string | null>(null);

  // 印刷設定 (初期値はデフォルト)
  const [mfgDate, setMfgDate] = useState('');  const [shelfOverride, setShelfOverride] = useState('');
  const [printCount,    setPrintCount]    = useState('1');
  // 2026-09新設: 印刷時の在庫自動差し引き（Pro限定）。デフォルトON。再印刷・修正印刷で
  // 二重に差し引かれるのを防ぐため、その回はOFFにしてもらう想定のチェックボックス。
  const [deductStock,   setDeductStock]   = useState(true);
  const [fontSizePt,    setFontSizePt]    = useState('8');
  const [fontFamily,    setFontFamily]    = useState('noto-sans-jp');
  const [deviceType,    setDeviceType]    = useState<'LABEL_PRINTER'|'A4_PRINTER'>('LABEL_PRINTER');
  
  // ラベルプリンタ
  const [labelW,        setLabelW]        = useState('60');
  const [labelH,        setLabelH]        = useState('60');
  // 無定長（連続）ロール：高さを固定せず、印刷側で内容に応じて自動的に長さを決める
  const [labelHeightAuto, setLabelHeightAuto] = useState(false);

  // A4プリンタ
  const [a4Cols,   setA4Cols]   = useState('3');
  const [a4Rows,   setA4Rows]   = useState('5');
  const [marginT,  setMarginT]  = useState('0');
  const [marginB,  setMarginB]  = useState('0');
  const [marginL,  setMarginL]  = useState('10');
  const [marginR,  setMarginR]  = useState('0');
  const [startPos, setStartPos] = useState('1');
  
  // A4 ラベルサイズ
  const [a4SealW,  setA4SealW]  = useState('');
  const [a4SealH,  setA4SealH]  = useState('');
  // A4 シール同士のスキマ（市販のスキマありラベル用紙向け）
  const [a4ColGap, setA4ColGap] = useState('0');
  const [a4RowGap, setA4RowGap] = useState('0');

  // 表示設定
  const [showPostalCode, setShowPostalCode] = useState(true);
  const [showPhone,    setShowPhone]    = useState(true);
  const [showRep,      setShowRep]      = useState(false);
  const [showFiber,    setShowFiber]    = useState(true);
  const [applyZeroRule, setApplyZeroRule] = useState(true);  // 栄養成分の0表示基準（2026-10-22）
  const [labelLang, setLabelLang] = useState<'ja' | 'en'>('ja');  // 英語の補助ラベル（2026-10-22）
  const [showSugar,    setShowSugar]    = useState(true);
  const [showCholest,  setShowCholest]  = useState(false);
  const [showComment,  setShowComment]  = useState(true);
  const [showQC,       setShowQC]       = useState(true);
  // 表示可能面積が小さい場合など、栄養成分表示自体を省略できるようにする（食品表示基準上、一定面積以下は省略可）
  const [showNutrition, setShowNutrition] = useState(true);
  const [logoHeightMm,   setLogoHeightMm]   = useState(8);
  const [qrSizeMm,       setQrSizeMm]       = useState(6);
  // シールサイズが小さい場合など、店舗設定（ロゴ/QR URL）を消さずにこの印刷ジョブだけ一時的に非表示にする
  const [showLogo, setShowLogo] = useState(true);
  const [showQr,   setShowQr]   = useState(true);
  const [showBarcode,     setShowBarcode]     = useState(true);
  const [barcodeHeightMm, setBarcodeHeightMm] = useState(7);
  const [showBarcodeText, setShowBarcodeText] = useState(true);
  // ラベル内側の余白（ラベルプリンタのみ・実機での欠け具合に応じて調整する用）。
  // 未調整の場合はサーバー側の既定値（上1.2mm・左右下各2mm）がそのまま使われる。
  const [labelPaddingTopMm,    setLabelPaddingTopMm]    = useState(3);
  const [labelPaddingBottomMm, setLabelPaddingBottomMm] = useState(2);
  const [labelPaddingLeftMm,   setLabelPaddingLeftMm]   = useState(2);
  const [labelPaddingRightMm,  setLabelPaddingRightMm]  = useState(2);
  // 識別マーク（リサイクルマーク）：選択中のマーク一覧・マークごとの役割名・マーク自体のサイズ（バーコードとは別設定）
  const [recycleMarks,        setRecycleMarks]        = useState<string[]>([]);
  const [recycleMarkRoles,    setRecycleMarkRoles]    = useState<Record<string,string>>({});
  const [recycleMarkHeightMm, setRecycleMarkHeightMm] = useState(8);

  // 表示可能面積（法令上の文字サイズ下限判定用・任意入力）
  const [packageWidthMm,  setPackageWidthMm]  = useState('');
  const [packageHeightMm, setPackageHeightMm] = useState('');

  // レシピ内容確認パネル（編集画面に飛ばずにその場で確認する用）
  const [recipeDetail,        setRecipeDetail]        = useState<any>(null);
  // 保存パターン（2026-12-16）: ''＝標準。選ぶと保存方法・印字コメント・期限の種類と日数を切り替える（lib/storage-pattern.ts）
  const [storagePresets,   setStoragePresets]   = useState<StoragePreset[]>([]);
  const [storagePatternId, setStoragePatternId] = useState('');
  const [recipeStorage,    setRecipeStorage]    = useState<{ recipeId: string; base: StorageBase; variants: StorageVariant[] } | null>(null);
  const [showRecipeDetail,    setShowRecipeDetail]    = useState(false);
  const [loadingRecipeDetail, setLoadingRecipeDetail] = useState(false);
  const [editingGenericFor,   setEditingGenericFor]   = useState<string | null>(null);
  const [genericNameInput,    setGenericNameInput]    = useState('');
  const [savingGeneric,       setSavingGeneric]       = useState(false);

  const saveGenericName = async (ingredientId: string) => {
    setSavingGeneric(true);
    try {
      const res = await fetch(`/api/ingredients/${ingredientId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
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
        setRecipeDetail((prev: any) => prev && ({
          ...prev,
          ingredients: prev.ingredients.map((i: any) =>
            i.ingredientId === ingredientId
              ? { ...i, genericName: genericNameInput.trim() || null, genericNameConfirmed: true }
              : i
          ),
        }));
        setEditingGenericFor(null);
      } else {
        toast.error(data.error ?? '更新に失敗しました');
      }
    } catch { toast.error('通信エラー'); }
    finally { setSavingGeneric(false); }
  };

  // ▼ 初期マウント時にlocalStorageから設定を復元 (Hydration Mismatch防止)
  useEffect(() => {
    const getL = (k: string) => localStorage.getItem('label_' + k);
    const getB = (k: string, def: boolean) => {
      const v = getL(k);
      return v !== null ? v === 'true' : def;
    };

    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    setMfgDate(`${yyyy}-${mm}-${dd}`);
    const qsRecipeId = searchParams.get('recipeId');
    if (qsRecipeId) {
      setRecipeId(qsRecipeId);
      localStorage.setItem('label_recipeId', qsRecipeId);
    } else if (getL('recipeId')) setRecipeId(getL('recipeId')!);

    if (getL('shopId')) setShopId(getL('shopId')!);
    
    if (getL('printCount')) setPrintCount(getL('printCount')!);
    setDeductStock(getB('deductStock', true));
    if (getL('fontSizePt')) setFontSizePt(getL('fontSizePt')!);
    if (getL('fontFamily')) setFontFamily(getL('fontFamily')!);
    if (getL('deviceType') === 'A4_PRINTER' || getL('deviceType') === 'LABEL_PRINTER') {
      setDeviceType(getL('deviceType') as any);
    }

    if (getL('labelW')) setLabelW(getL('labelW')!);
    if (getL('labelH')) setLabelH(getL('labelH')!);
    if (getL('labelHeightAuto') !== null) setLabelHeightAuto(getL('labelHeightAuto') === 'true');

    if (getL('a4Cols')) setA4Cols(getL('a4Cols')!);
    if (getL('a4Rows')) setA4Rows(getL('a4Rows')!);
    if (getL('marginT')) setMarginT(getL('marginT')!);
    if (getL('marginB')) setMarginB(getL('marginB')!);
    if (getL('marginL')) setMarginL(getL('marginL')!);
    if (getL('marginR')) setMarginR(getL('marginR')!);
    if (getL('startPos')) setStartPos(getL('startPos')!);

    if (getL('a4SealW') !== null) setA4SealW(getL('a4SealW')!);
    if (getL('a4SealH') !== null) setA4SealH(getL('a4SealH')!);
    if (getL('a4ColGap') !== null) setA4ColGap(getL('a4ColGap')!);
    if (getL('a4RowGap') !== null) setA4RowGap(getL('a4RowGap')!);

    if (getL('showPostalCode') !== null) setShowPostalCode(getB('showPostalCode', true));
    setShowPhone(getB('showPhone', true));
    setShowRep(getB('showRep', false));
    setShowFiber(getB('showFiber', true));
    setApplyZeroRule(getB('applyZeroRule', true));
    // 2026-11: ラベルの言語も保存する（まとめてラベル印刷画面が同じ設定を読むため）
    if (getL('language') === 'en' || getL('language') === 'ja') setLabelLang(getL('language') as 'ja' | 'en');
    setShowSugar(getB('showSugar', true));
    setShowCholest(getB('showCholest', false));
    setShowComment(getB('showComment', true));
    setShowQC(getB('showQC', true));
    setShowNutrition(getB('showNutrition', true));
    if (getL('logoHeightMm'))    setLogoHeightMm(Number(getL('logoHeightMm')));
    if (getL('qrSizeMm'))        setQrSizeMm(Number(getL('qrSizeMm')));
    if (getL('showLogo') !== null) setShowLogo(getL('showLogo') !== 'false');
    if (getL('showQr')   !== null) setShowQr(getL('showQr') !== 'false');
    if (getL('showBarcode') !== null)     setShowBarcode(getL('showBarcode') !== 'false');
    if (getL('barcodeHeightMm'))          setBarcodeHeightMm(Number(getL('barcodeHeightMm')));
    if (getL('recycleMarks'))             { try { setRecycleMarks(JSON.parse(getL('recycleMarks')!)); } catch {} }
    if (getL('recycleMarkRoles'))         { try { setRecycleMarkRoles(JSON.parse(getL('recycleMarkRoles')!)); } catch {} }
    if (getL('recycleMarkHeightMm'))      setRecycleMarkHeightMm(Number(getL('recycleMarkHeightMm')));
    if (getL('showBarcodeText') !== null) setShowBarcodeText(getL('showBarcodeText') !== 'false');
    if (getL('packageWidthMm') !== null)  setPackageWidthMm(getL('packageWidthMm')!);
    if (getL('packageHeightMm') !== null) setPackageHeightMm(getL('packageHeightMm')!);
    if (getL('labelPaddingTopMm'))    setLabelPaddingTopMm(Number(getL('labelPaddingTopMm')));
    if (getL('labelPaddingBottomMm')) setLabelPaddingBottomMm(Number(getL('labelPaddingBottomMm')));
    if (getL('labelPaddingLeftMm'))   setLabelPaddingLeftMm(Number(getL('labelPaddingLeftMm')));
    if (getL('labelPaddingRightMm'))  setLabelPaddingRightMm(Number(getL('labelPaddingRightMm')));
  }, [searchParams]);

  useEffect(() => {
    // 印刷枚数の残り確認
    fetch('/api/labels/print-stats')
      .then(r => r.json())
      .then(d => { if (d.success) setPrintStats(d.data); })
      .catch(() => {});

    // 保存済みラベルデザインテンプレート（Pro限定。Pro未満はcanUse:falseが返る）
    fetch('/api/label-templates')
      .then(r => r.json())
      .then(d => { if (d.success) { setCanUseTemplates(d.data.canUse); setLabelTemplates(d.data.templates); } })
      .catch(() => {});

    // b-PACテンプレートパス（設定画面で入力されていれば「b-PAC印刷」ボタンを出す）
    fetch('/api/user/profile')
      .then(r => r.json())
      .then(d => { if (d.success && d.data?.bpacTemplatePath) setBpacTemplatePath(d.data.bpacTemplatePath); })
      .catch(() => {});

    // レシピ一覧を取得
    fetch('/api/recipes?perPage=1000').then(r => r.json()).then(d => {
      if (d.success) setRecipes(d.data.items.map((r: RecipeOption) => ({ id: r.id, name: r.name, nameKana: r.nameKana, variationName: r.variationName, shelfLifeDays: r.shelfLifeDays, shelfLifeType: r.shelfLifeType, contentAmount: r.contentAmount })));
    });
    // 店舗一覧を取得
    fetch('/api/shops').then(r => r.json()).then(d => {
      if (d.success) { 
        setShops(d.data); 
        if (!shopId) { // 初期値がない場合のみデフォルト店舗をセット
          const def = d.data.find((s: ShopOption) => s.isDefault); 
          if (def) setShopId(def.id); 
        }
      }
    });
  }, []);

  const updateLabelStorage = (key: string, val: string) => {
    localStorage.setItem('label_' + key, val);
  };

  // 2026-09-30新設: 用紙プリセット・印刷手順ガイド
  const [showPrintGuide, setShowPrintGuide] = useState(false);
  const currentPaperPreset = (PAPER_PRESETS.find(p => p.device === deviceType && (
    deviceType === 'LABEL_PRINTER'
      ? !labelHeightAuto && Number(labelW) === p.w && Number(labelH) === p.h
      : Number(a4Cols) === p.cols && Number(a4Rows) === p.rows
  ))?.id) ?? 'custom';
  const applyPaperPreset = (id: string) => {
    const p = PAPER_PRESETS.find(x => x.id === id);
    if (!p) return; // 「その他」は現在の数値のまま
    if (p.device === 'LABEL_PRINTER') {
      setLabelW(String(p.w)); updateLabelStorage('labelW', String(p.w));
      setLabelH(String(p.h)); updateLabelStorage('labelH', String(p.h));
      setLabelHeightAuto(false); localStorage.setItem('label_labelHeightAuto', 'false');
    } else {
      setA4Cols(String(p.cols)); updateLabelStorage('a4Cols', String(p.cols));
      setA4Rows(String(p.rows)); updateLabelStorage('a4Rows', String(p.rows));
    }
  };

  // ============================================================
  // ラベルデザインテンプレート（Proプラン限定機能）
  // ============================================================
  // 現在の印刷設定（レシピ・店舗・製造日・印刷枚数は含まない、デザインに関わる部分のみ）をまとめる
  const buildTemplateConfig = (): LabelTemplateConfig => ({
    fontSizePt, fontFamily, deviceType,
    labelW, labelH, labelHeightAuto,
    a4Cols, a4Rows, marginT, marginB, marginL, marginR,
    a4SealW, a4SealH, a4ColGap, a4RowGap,
    showPostalCode, showPhone, showRep, showFiber, showSugar, showCholest, showComment, showQC, showNutrition,
    logoHeightMm, qrSizeMm, showLogo, showQr,
    showBarcode, barcodeHeightMm, showBarcodeText,
    recycleMarks, recycleMarkRoles, recycleMarkHeightMm,
    packageWidthMm, packageHeightMm,
  });

  // テンプレートの内容を現在の画面状態に反映する（localStorageにも書き込み、次回訪問時も維持されるようにする）
  const applyTemplateConfig = (config: LabelTemplateConfig) => {
    setFontSizePt(config.fontSizePt);           updateLabelStorage('fontSizePt', config.fontSizePt);
    setFontFamily(config.fontFamily);           updateLabelStorage('fontFamily', config.fontFamily);
    setDeviceType(config.deviceType);           updateLabelStorage('deviceType', config.deviceType);
    setLabelW(config.labelW);                   updateLabelStorage('labelW', config.labelW);
    setLabelH(config.labelH);                   updateLabelStorage('labelH', config.labelH);
    setLabelHeightAuto(config.labelHeightAuto); updateLabelStorage('labelHeightAuto', String(config.labelHeightAuto));
    setA4Cols(config.a4Cols);                   updateLabelStorage('a4Cols', config.a4Cols);
    setA4Rows(config.a4Rows);                   updateLabelStorage('a4Rows', config.a4Rows);
    setMarginT(config.marginT);                 updateLabelStorage('marginT', config.marginT);
    setMarginB(config.marginB);                 updateLabelStorage('marginB', config.marginB);
    setMarginL(config.marginL);                 updateLabelStorage('marginL', config.marginL);
    setMarginR(config.marginR);                 updateLabelStorage('marginR', config.marginR);
    setA4SealW(config.a4SealW);                 updateLabelStorage('a4SealW', config.a4SealW);
    setA4SealH(config.a4SealH);                 updateLabelStorage('a4SealH', config.a4SealH);
    setA4ColGap(config.a4ColGap);               updateLabelStorage('a4ColGap', config.a4ColGap);
    setA4RowGap(config.a4RowGap);               updateLabelStorage('a4RowGap', config.a4RowGap);
    setShowPostalCode(config.showPostalCode);   updateLabelStorage('showPostalCode', String(config.showPostalCode));
    setShowPhone(config.showPhone);             updateLabelStorage('showPhone', String(config.showPhone));
    setShowRep(config.showRep);                 updateLabelStorage('showRep', String(config.showRep));
    setShowFiber(config.showFiber);             updateLabelStorage('showFiber', String(config.showFiber));
    setShowSugar(config.showSugar);             updateLabelStorage('showSugar', String(config.showSugar));
    setShowCholest(config.showCholest);         updateLabelStorage('showCholest', String(config.showCholest));
    setShowComment(config.showComment);         updateLabelStorage('showComment', String(config.showComment));
    setShowQC(config.showQC);                   updateLabelStorage('showQC', String(config.showQC));
    setShowNutrition(config.showNutrition);     updateLabelStorage('showNutrition', String(config.showNutrition));
    setLogoHeightMm(config.logoHeightMm);       updateLabelStorage('logoHeightMm', String(config.logoHeightMm));
    setQrSizeMm(config.qrSizeMm);               updateLabelStorage('qrSizeMm', String(config.qrSizeMm));
    setShowLogo(config.showLogo);               updateLabelStorage('showLogo', String(config.showLogo));
    setShowQr(config.showQr);                   updateLabelStorage('showQr', String(config.showQr));
    setShowBarcode(config.showBarcode);         updateLabelStorage('showBarcode', String(config.showBarcode));
    setBarcodeHeightMm(config.barcodeHeightMm); updateLabelStorage('barcodeHeightMm', String(config.barcodeHeightMm));
    setShowBarcodeText(config.showBarcodeText); updateLabelStorage('showBarcodeText', String(config.showBarcodeText));
    setRecycleMarks(config.recycleMarks);               updateLabelStorage('recycleMarks', JSON.stringify(config.recycleMarks));
    setRecycleMarkRoles(config.recycleMarkRoles);       updateLabelStorage('recycleMarkRoles', JSON.stringify(config.recycleMarkRoles));
    setRecycleMarkHeightMm(config.recycleMarkHeightMm); updateLabelStorage('recycleMarkHeightMm', String(config.recycleMarkHeightMm));
    setPackageWidthMm(config.packageWidthMm);   updateLabelStorage('packageWidthMm', config.packageWidthMm);
    setPackageHeightMm(config.packageHeightMm); updateLabelStorage('packageHeightMm', config.packageHeightMm);
  };

  const handleApplyTemplate = (id: string) => {
    const t = labelTemplates.find(t => t.id === id);
    if (!t) return;
    applyTemplateConfig(t.config);
    setSelectedTemplateId(id);
    toast.success(`テンプレート「${t.name}」を適用しました`);
  };

  const handleSaveTemplate = async () => {
    const name = window.prompt('テンプレート名を入力してください（例：小ロット用シール）');
    if (!name || !name.trim()) return;
    setTemplateSaving(true);
    try {
      const res  = await fetch('/api/label-templates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), config: buildTemplateConfig() }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('テンプレートを保存しました');
        setLabelTemplates(prev => [{ id: data.data.id, name: data.data.name, config: data.data.config }, ...prev]);
        setSelectedTemplateId(data.data.id);
      } else {
        toast.error(data.error ?? '保存に失敗しました');
      }
    } catch { toast.error('通信エラーが発生しました'); }
    finally { setTemplateSaving(false); }
  };

  const handleDeleteTemplate = async (id: string, name: string) => {
    if (!confirm(`テンプレート「${name}」を削除しますか？`)) return;
    setTemplateDeleting(id);
    try {
      const res  = await fetch(`/api/label-templates/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success('削除しました');
        setLabelTemplates(prev => prev.filter(t => t.id !== id));
        if (selectedTemplateId === id) setSelectedTemplateId('');
      } else {
        toast.error(data.error ?? '削除に失敗しました');
      }
    } catch { toast.error('通信エラーが発生しました'); }
    finally { setTemplateDeleting(null); }
  };

  // 表示可能面積から法令上の文字サイズ下限を計算
  // 150cm²超: 8pt以上 / 150cm²以下: 5.5pt以上（食品表示基準）
  // 容器全体サイズが未入力の場合はシールサイズから推定（実際の容器全体の面積と異なる場合あり）
  const computeDisplayAreaCm2 = () => {
    const pw = parseFloat(packageWidthMm);
    const ph = parseFloat(packageHeightMm);
    if (pw > 0 && ph > 0) return (pw / 10) * (ph / 10);
    const lw = parseFloat(labelW) || 60;
    const lh = parseFloat(labelH) || 60;
    return (lw / 10) * (lh / 10);
  };
  const computeLegalMinFontPt = () => (computeDisplayAreaCm2() > 150 ? 8 : 5.5);



  // 保存パターン：共通パターンの一覧
  useEffect(() => {
    fetch('/api/storage-presets').then(r => r.json()).then(d => { if (d.success) setStoragePresets(d.data.presets ?? []); }).catch(() => {});
  }, []);
  // 保存パターン：選んだレシピの標準の値と上書き
  useEffect(() => {
    setRecipeStorage(null);
    if (!recipeId || storagePresets.length === 0) return;
    let cancelled = false;
    fetch(`/api/storage-presets?recipeIds=${encodeURIComponent(recipeId)}`).then(r => r.json()).then(d => {
      const rs = d.success ? d.data.recipes?.[recipeId] : null;
      if (!cancelled && rs) setRecipeStorage({ recipeId, base: rs.base, variants: rs.variants ?? [] });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [recipeId, storagePresets.length]);
  const resolvedStorage = (storagePatternId && recipeStorage && recipeStorage.recipeId === recipeId)
    ? resolveStoragePattern(recipeStorage.base, storagePresets, recipeStorage.variants, storagePatternId) : null;
  // パターンを選んだ／レシピを変えたら、期限の日数をそのパターンの日数にする（手入力で上書き可）
  useEffect(() => {
    if (!storagePatternId) return;
    if (resolvedStorage?.shelfLifeDays != null) setShelfOverride(String(resolvedStorage.shelfLifeDays));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storagePatternId, recipeStorage]);

  useEffect(() => {
    const r = recipes.find(r => r.id === recipeId);
    if (r?.shelfLifeDays != null && !storagePatternId) setShelfOverride(String(r.shelfLifeDays));
    // レシピを切り替えたら確認パネルは閉じる（古い内容の誤表示防止）
    setShowRecipeDetail(false);
    setRecipeDetail(null);
  }, [recipeId, recipes]);

  const toggleRecipeDetail = async () => {
    if (!recipeId) { toast.error('レシピを選択してください'); return; }
    if (showRecipeDetail) { setShowRecipeDetail(false); return; }
    if (recipeDetail) { setShowRecipeDetail(true); return; }
    setLoadingRecipeDetail(true);
    try {
      const res = await fetch(`/api/recipes/${recipeId}`);
      const data = await res.json();
      if (data.success) {
        setRecipeDetail(data.data);
        setShowRecipeDetail(true);
      } else {
        toast.error(data.error ?? 'レシピ詳細の取得に失敗しました');
      }
    } catch { toast.error('通信エラーが発生しました'); }
    finally { setLoadingRecipeDetail(false); }
  };

  // 生成（プレビュー）した後に印刷内容の入力欄を変えたかどうか。変えたのに古いラベルを印刷する事故を防ぐ
  const printInputKey = (preview: boolean) => JSON.stringify([
    recipeId, shopId, mfgDate, shelfOverride, storagePatternId,
    // 枚数・開始位置は1枚プレビューには影響しない
    ...(preview ? [] : [printCount, deviceType === 'A4_PRINTER' ? startPos : '']),
  ]);
  const inputsChanged = generated && !loading && generatedKey !== printInputKey(!printReady);

  const handlePreview = async () => {
    if (!recipeId) { toast.error('レシピを選択してください'); return; }
    setLoading(true);
    setGenerated(false);
    try {
      const fs = parseFloat(fontSizePt);
      const payload = {
        recipeId,
        shopId: shopId || undefined,
        manufactureDate: mfgDate,
        shelfLifeDays: shelfOverride ? parseInt(shelfOverride) : undefined,
        storagePatternId: storagePatternId || undefined,
        printCount: 1,  // プレビューは1枚固定
        isPreview: true, // カウントしない
        fontSizePt: fs,
        fontFamily,
        deviceType,
        ...(deviceType === 'LABEL_PRINTER' ? {
          labelWidthMm:  parseFloat(labelW),
          labelHeightMm: parseFloat(labelH),
          labelHeightAuto,
          labelPaddingTopMm,
          labelPaddingBottomMm,
          labelPaddingLeftMm,
          labelPaddingRightMm,
        } : {
          a4Cols:       parseInt(a4Cols),
          a4Rows:       parseInt(a4Rows),
          marginTopMm:  parseFloat(marginT),
          marginBottomMm: parseFloat(marginB),
          marginLeftMm: parseFloat(marginL),
          marginRightMm: parseFloat(marginR),
          startPosition: 1,
          a4SealWidthMm:  a4SealW ? parseFloat(a4SealW) : undefined,
          a4SealHeightMm: a4SealH ? parseFloat(a4SealH) : undefined,
          a4ColGapMm:     a4ColGap ? parseFloat(a4ColGap) : undefined,
          a4RowGapMm:     a4RowGap ? parseFloat(a4RowGap) : undefined,
        }),
        language: labelLang,
        displaySettings: {
          showPostalCode, showPhone, showRepresentative: showRep, showEmail: false,
          showNutrition, showDietaryFiber: showFiber, applyZeroRule,
          showSugar, showCholesterol: showCholest,
          showQualityControl: showQC, showComment,
          nutritionNote: '※推定値',
        },
        logoHeightMm,
        qrSizeMm,
        showLogo,
        showQr,
        showBarcode,
        barcodeHeightMm,
        recycleMarks: recycleMarks.map(key => ({ key, role: recycleMarkRoles[key]?.trim() || undefined })),
        recycleMarkHeightMm,
        showBarcodeText,
        packageWidthMm:  packageWidthMm  ? parseFloat(packageWidthMm)  : undefined,
        packageHeightMm: packageHeightMm ? parseFloat(packageHeightMm) : undefined,
      };
      const res = await fetch('/api/labels/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (data.success) {
        setPreviewHtml(data.data.html);
        // 以前はプレビュー時にwarnings（成分未確認など）を無視していたため、無料プランで
        // 印刷枚数を消費してから初めて警告に気づく、という不親切な挙動になっていた。
        // ラベル生成時と同じ警告をプレビュー時点で表示することで、事前に気づけるようにする。
        setWarnings(data.data.warnings ?? []);
        setGenerated(true);
        setGeneratedKey(printInputKey(true));
        setPrintReady(false); // プレビューHTMLには警告バッジが焼き込まれる可能性があるため、そのままの印刷は許可しない
        setLabelContent(null); // b-PAC印刷もプレビュー由来のデータでは行わせない（下のhandleGenerateでのみセットする）
        if (data.data.warnings?.length > 0) toast.error(`${data.data.warnings.length}件の警告があります（内容を確認してください）`);
        else toast.success('プレビューを生成しました（印刷枚数にカウントされません）');
      } else {
        toast.error(data.error ?? 'プレビュー生成に失敗しました');
      }
    } catch { toast.error('通信エラーが発生しました'); }
    finally { setLoading(false); }
  };

  const handleGenerate = async () => {
    if (!recipeId) { toast.error('レシピを選択してください'); return; }

    // フォントサイズ警告（表示可能面積に応じた法令上の下限を下回る場合）
    const fs = parseFloat(fontSizePt);
    const legalMinFontPt = computeLegalMinFontPt();
    if (fs < legalMinFontPt) {
      const areaCm2 = computeDisplayAreaCm2();
      if (!confirm(`フォントサイズ${fontSizePt}ptは、現在の表示可能面積（約${areaCm2.toFixed(1)}cm²）での法令上の下限（${legalMinFontPt}pt）を下回っています。\n続けますか？`)) return;
    }

    setLoading(true);
    setGenerated(false);
    try {
      const payload = {
        recipeId,
        shopId: shopId || undefined,
        manufactureDate: mfgDate,
        shelfLifeDays:   shelfOverride ? parseInt(shelfOverride) : undefined,
        storagePatternId: storagePatternId || undefined,
        printCount:      parseInt(printCount) || 1,
        fontSizePt:      fs,
        fontFamily,
        deviceType,
        ...(deviceType === 'LABEL_PRINTER' ? {
          labelWidthMm:  parseFloat(labelW),
          labelHeightMm: parseFloat(labelH),
          labelHeightAuto,
          labelPaddingTopMm,
          labelPaddingBottomMm,
          labelPaddingLeftMm,
          labelPaddingRightMm,
        } : {
          a4Cols:       parseInt(a4Cols),
          a4Rows:       parseInt(a4Rows),
          marginTopMm:  parseFloat(marginT),
          marginBottomMm: parseFloat(marginB),
          marginLeftMm: parseFloat(marginL),
          marginRightMm: parseFloat(marginR),
          startPosition: parseInt(startPos) || 1,
          a4SealWidthMm:  a4SealW ? parseFloat(a4SealW) : undefined,
          a4SealHeightMm: a4SealH ? parseFloat(a4SealH) : undefined,
          a4ColGapMm:     a4ColGap ? parseFloat(a4ColGap) : undefined,
          a4RowGapMm:     a4RowGap ? parseFloat(a4RowGap) : undefined,
        }),
        language: labelLang,
        displaySettings: {
          showPostalCode, showPhone, showRepresentative: showRep, showEmail: false,
          showNutrition, showDietaryFiber: showFiber, applyZeroRule,
          showSugar, showCholesterol: showCholest,
          showQualityControl: showQC, showComment,
          nutritionNote: '※推定値',
        },
        logoHeightMm,
        qrSizeMm,
        showLogo,
        showQr,
        showBarcode,
        barcodeHeightMm,
        recycleMarks: recycleMarks.map(key => ({ key, role: recycleMarkRoles[key]?.trim() || undefined })),
        recycleMarkHeightMm,
        showBarcodeText,
        packageWidthMm:  packageWidthMm  ? parseFloat(packageWidthMm)  : undefined,
        packageHeightMm: packageHeightMm ? parseFloat(packageHeightMm) : undefined,
        // ロット番号トレーサビリティ（Pro限定・任意）。空欄の行は送らない
        lots: lots.filter(l => l.ingredientName.trim() && l.lotNumber.trim()),
        // 印刷時の在庫自動差し引き（Pro限定）。プラン・連携未設定の場合はサーバー側で無視される。
        deductStock,
      };

      const res  = await fetch('/api/labels/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();

      if (data.success) {
        setPreviewHtml(data.data.html);
        setWarnings(data.data.warnings ?? []);
        setGenerated(true);
        setGeneratedKey(printInputKey(false));
        setPrintReady(true); // isPreview:falseで生成した、警告バッジの入らない印刷用HTML
        setLabelContent(data.data.content ?? null); // b-PAC印刷用の構造化データ（HTMLではなくオブジェクト単位で差し込む）
        if (data.data.warnings?.length > 0) toast.error(`${data.data.warnings.length}件の警告があります`);
        else toast.success('ラベルを生成しました');
        // 2026-09新設: 在庫自動差し引きの結果をトーストで案内（失敗してもラベル生成自体は成功のまま）。
        const sync = data.data.stockSync;
        if (sync?.attempted) {
          if (sync.ok) toast.success(sync.target === 'haccp' ? 'HACCP経由で在庫を差し引きました' : '在庫アプリの在庫を差し引きました');
          else toast.error(`在庫の差し引きに失敗しました: ${sync.error ?? '不明なエラー'}`);
        }
      } else {
        toast.error(data.error ?? 'ラベル生成に失敗しました');
      }
    } catch { toast.error('通信エラーが発生しました'); }
    finally   { setLoading(false); }
  };

  const handlePrint = () => {
    if (!previewHtml) return;
    if (!printReady) {
      toast.error('「1枚プレビュー」の内容は確認用です。印刷する前に「ラベルを生成」を押してください');
      return;
    }
    // 2026-09修正: 以前はwindow.open('', '_blank')で別タブを開いて印刷していたが、
    // スマートフォン（特にiOS Safari）では別タブへの読み込みが正しく完了せず印刷シートが
    // 一切開かないという不具合があった。新しいタブを開かない方式（lib/print-html.ts）に変更。
    printHtmlDocument(previewHtml);
  };

  // b-PAC経由の不定長印刷（Windows＋Brother QL-820NWB限定・任意設定）。
  // ブラウザ印刷（handlePrint、HTML）とは別系統で、構造化データ（labelContent）をP-touch Editor
  // テンプレートのオブジェクトへ直接差し込んで印刷する（詳細はlib/bpac-print.ts参照）。
  const handleBpacPrint = async () => {
    if (!printReady || !labelContent) {
      toast.error('先に「ラベルを生成」を押してください');
      return;
    }
    setBpacPrinting(true);
    try {
      // 2026-11-12: 画面の「印刷枚数」を反映（以前は1枚固定だった）
      const copies = Math.min(999, Math.max(1, parseInt(printCount) || 1));
      const result = await printFoodLabel(bpacTemplatePath, labelContent, copies);
      if (result.success) toast.success(`b-PACで${copies}枚印刷しました`);
      else toast.error(result.error ?? 'b-PAC印刷に失敗しました');
    } finally {
      setBpacPrinting(false);
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      {printStats && (
        <div className="bg-brand-50 border border-brand-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Info className="w-6 h-6 text-brand-500" />
            <div>
              {printStats.isPremium ? (
                <>
                  <p className="text-brand-800 font-medium font-display">本日の印刷枚数</p>
                  <p className="text-brand-600 text-sm mt-0.5">
                    本日: <span className="font-bold">{printStats.todayCount ?? 0}</span>枚
                    　今月合計: <span className="font-bold">{printStats.used}</span>枚
                  </p>
                </>
              ) : (
                <>
                  <p className="text-brand-800 font-medium font-display">今月の残り印刷枚数</p>
                  <p className="text-brand-600 text-sm mt-0.5">
                    使用済み: <span className="font-bold">{printStats.used}</span>枚 / 上限: {printStats.limit}枚
                    <span className="ml-2 px-2 py-0.5 bg-brand-100 text-brand-700 rounded-md font-medium text-xs">
                      残り: {Math.max(0, printStats.limit - printStats.used)}枚
                    </span>
                  </p>
                </>
              )}
            </div>
          </div>
          {!printStats.isPremium && (
            <div className="text-right hidden sm:block">
              <p className="text-xs text-brand-500">リセット予定日</p>
              <p className="font-medium text-brand-700 text-sm">{printStats.resetDate}</p>
            </div>
          )}
        </div>
      )}

      <div>
        <div className="flex items-center gap-3">
          {recipeId && (
            <a href={`/dashboard/recipes/${recipeId}`}
              className="flex items-center gap-1 text-sm text-brand-600 hover:underline">
              <ChevronLeft className="w-4 h-4" />レシピに戻る
            </a>
          )}
          <h1 className="text-2xl font-bold text-stone-800 font-display">ラベル印刷</h1>
          {/* 2026-11新設: まとめてラベル印刷（この画面の印刷設定をそのまま使う） */}
          <a href="/dashboard/labels/batch" className="ml-auto text-sm text-brand-600 hover:underline">複数のレシピをまとめて印刷 →</a>
        </div>
        <p className="text-stone-500 text-sm mt-0.5">製造日を入力してラベルを生成・印刷します（ここで決めた用紙・表示などの設定は「まとめて印刷」でも使われます）</p>
      </div>

      <div className="space-y-5">
        {/* ============ 印刷内容・プレビュー ============ */}
        {/* 2026-12-28: 以前は「基本設定」（レシピ・製造日・枚数など）が一番上、プレビューが一番下で、
            印刷のたびに長い用紙・書式設定をまたいでスクロールが必要だった。
            毎回変える項目とボタンとプレビューを1枚のカードにまとめて一番上に置き、
            普段変えない用紙・書式の設定はその下に分けた。 */}
        <div className="space-y-4">
          <div className="card min-h-64">
            <h2 className="section-title flex items-center gap-2">
              <Printer className="w-5 h-5 text-brand-500" />
              印刷内容・プレビュー
            </h2>
            {/* 印刷のたびに変える項目。用紙・書式の設定は下の「用紙・書式の設定」に分けている */}
            <div className="space-y-4 mb-5">
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3 sm:items-start">
            <div>
              <label className="field-label">レシピ <span className="text-red-500">*</span></label>
              <RecipeSearchSelect
                recipes={recipes}
                value={recipeId}
                onChange={(v) => { setRecipeId(v); updateLabelStorage('recipeId', v); }}
              />
            </div>

            <div>
              <label className="field-label">店舗</label>
              <select value={shopId} onChange={e => { setShopId(e.target.value); updateLabelStorage('shopId', e.target.value); }} className="field-select">
                <option value="">デフォルト店舗</option>
                {shops.map(s => <option key={s.id} value={s.id}>{s.shopName}{s.isDefault ? '（デフォルト）' : ''}</option>)}
              </select>
            </div>
            </div>
            {recipeId && (
              <div>
                <button type="button" onClick={toggleRecipeDetail} disabled={loadingRecipeDetail}
                  className="flex items-center gap-1.5 text-sm text-brand-600 hover:underline disabled:opacity-50">
                  {loadingRecipeDetail ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronDown className={`w-4 h-4 transition-transform ${showRecipeDetail ? 'rotate-180' : ''}`} />}
                  レシピ内容を確認
                </button>
                {showRecipeDetail && recipeDetail && (
                  <div className="mt-2 p-3 rounded-lg bg-stone-50 border border-stone-200 text-sm space-y-2 max-h-96 overflow-y-auto">
                    <div><span className="font-medium text-stone-600">名称：</span>{recipeDetail.categoryName || '（未設定）'}</div>
                    <div><span className="font-medium text-stone-600">内容量：</span>{recipeDetail.contentAmount || '（未設定）'}</div>
                    <div><span className="font-medium text-stone-600">{recipeDetail.shelfLifeType === 'BEST_BEFORE' ? '賞味期限' : '消費期限'}：</span>{recipeDetail.shelfLifeDays ?? '（未設定）'}日</div>
                    <div><span className="font-medium text-stone-600">保存方法：</span>{recipeDetail.storageMethod || '（未設定）'}</div>
                    <div><span className="font-medium text-stone-600">バーコード：</span>{recipeDetail.barcode || '（未設定）'}</div>
                    <div><span className="font-medium text-stone-600">原材料名：</span>{recipeDetail.ingredientsLabel || '（未設定）'}</div>
                    <div><span className="font-medium text-stone-600">アレルゲン：</span>{recipeDetail.allergensLabel || 'なし'}</div>
                    <div>
                      <span className="font-medium text-stone-600">栄養成分（1個あたり）：</span>
                      熱量{recipeDetail.nutritionPerUnit?.energyKcal ?? '-'}kcal・
                      たんぱく質{recipeDetail.nutritionPerUnit?.protein ?? '-'}g・
                      脂質{recipeDetail.nutritionPerUnit?.fat ?? '-'}g・
                      炭水化物{recipeDetail.nutritionPerUnit?.carbohydrate ?? '-'}g・
                      食塩相当量{recipeDetail.nutritionPerUnit?.saltEquivalent ?? '-'}g
                      {recipeDetail.nutritionPerUnit?.sugar != null && `・糖質${recipeDetail.nutritionPerUnit.sugar}g`}
                      {recipeDetail.nutritionPerUnit?.dietaryFiber != null && `・食物繊維${recipeDetail.nutritionPerUnit.dietaryFiber}g`}
                      {recipeDetail.nutritionPerUnit?.cholesterol != null && `・コレステロール${recipeDetail.nutritionPerUnit.cholesterol}mg`}
                    </div>
                    {recipeDetail.printComment && <div><span className="font-medium text-stone-600">印字コメント：</span>{recipeDetail.printComment}</div>}
                    {recipeDetail.qualityControl && <div><span className="font-medium text-stone-600">お客様へのお願い・注意事項：</span>{recipeDetail.qualityControl}</div>}
                    {recipeDetail.notes && <div><span className="font-medium text-stone-600">メモ：</span>{recipeDetail.notes}</div>}
                    {recipeDetail.ingredients?.length > 0 && (
                      <details open>
                        <summary className="font-medium text-stone-600 cursor-pointer">原材料明細（{recipeDetail.ingredients.length}件）</summary>
                        <ul className="mt-1 pl-4 space-y-1.5">
                          {recipeDetail.ingredients.map((ing: any) => (
                            <li key={ing.id} className="list-disc">
                              {ing.ingredientName} {ing.amount}{ing.unit}
                              {ing.originCountry ? `（${ing.originCountry}）` : ''}
                              {ing.isAdditive ? `［添加物：${ing.additiveReason ?? ''}］` : ''}
                              {ing.ingredientId ? (
                                editingGenericFor === ing.ingredientId ? (
                                  <span className="flex items-center gap-1 mt-1">
                                    <input type="text" value={genericNameInput} onChange={e => setGenericNameInput(e.target.value)}
                                      placeholder="ラベル表示用の一般名（例:バター）" autoFocus
                                      className="field-input py-1 text-xs w-48" />
                                    <button type="button" disabled={savingGeneric} onClick={() => saveGenericName(ing.ingredientId)}
                                      className="text-xs text-brand-600 font-medium disabled:opacity-50">保存</button>
                                    <button type="button" onClick={() => setEditingGenericFor(null)}
                                      className="text-xs text-stone-400">キャンセル</button>
                                  </span>
                                ) : (
                                  <button type="button"
                                    onClick={() => { setEditingGenericFor(ing.ingredientId); setGenericNameInput(ing.genericName ?? ''); }}
                                    className="ml-2 text-xs text-brand-600 hover:underline">
                                    {ing.genericName
                                      ? `表示名: ${ing.genericName}${ing.genericNameConfirmed === false ? '（要確認）' : ''} を編集`
                                      : '一般名を設定'}
                                  </button>
                                )
                              ) : (
                                <span className="ml-2 text-xs text-stone-400">（食材マスタ未リンクのため一般名は設定できません）</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <a href={`/dashboard/recipes/${recipeId}`} className="inline-block text-brand-600 hover:underline pt-1">編集画面を開く →</a>
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 items-start">
            <div>
              <label className="field-label">製造日</label>
              <input type="date" value={mfgDate} onChange={e => setMfgDate(e.target.value)} className="field-input" />
            </div>
            {storagePresets.length > 0 && (
              <div>
                <label className="field-label">保存パターン</label>
                <select value={storagePatternId}
                  onChange={e => {
                    const v = e.target.value;
                    setStoragePatternId(v);
                    // 標準に戻したらレシピの日数に戻す
                    if (!v) { const r = recipes.find(x => x.id === recipeId); setShelfOverride(r?.shelfLifeDays != null ? String(r.shelfLifeDays) : ''); }
                  }}
                  className="field-select">
                  <option value="">標準（レシピの保存方法・期限）</option>
                  {storagePresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {storagePatternId && !recipeId && <p className="field-hint">レシピを選ぶと内容を表示します</p>}
              </div>
            )}
            <div>
              <label className="field-label">賞味/消費期限（日数）</label>
              <input type="text" inputMode="numeric" pattern="[0-9]*" value={shelfOverride} onChange={e => setShelfOverride(e.target.value)}
                className="field-input" placeholder="レシピ設定値を使用" min="0" />
              <p className="field-hint">空欄の場合はレシピの設定値を使用</p>
            </div>
            <div>
              <label className="field-label">印刷枚数</label>
              <input type="text" inputMode="numeric" pattern="[0-9]*" value={printCount} onChange={e => { setPrintCount(e.target.value); updateLabelStorage('printCount', e.target.value); }}
                className="field-input" min="1" max="200" />
            </div>
            {deviceType === 'A4_PRINTER' && (
              <div>
                <label className="field-label">印刷開始位置</label>
                <input type="text" inputMode="numeric" pattern="[0-9]*" value={startPos} onChange={e => { setStartPos(e.target.value); updateLabelStorage('startPos', e.target.value); }}
                  className="field-input" min="1" placeholder="1（左上から）" />
                <p className="field-hint">使用済みラベル用紙を使う場合に指定</p>
              </div>
            )}
            </div>
            {resolvedStorage && (
              <div className="text-xs text-stone-600 bg-sky-50 border border-sky-100 rounded-lg p-2 space-y-0.5">
                <p>保存方法：{resolvedStorage.storageMethod || '（未設定）'}</p>
                <p>{resolvedStorage.shelfLifeType === 'USE_BY' ? '消費期限' : '賞味期限'}：製造日から{resolvedStorage.shelfLifeDays ?? '（未設定）'}日</p>
                {resolvedStorage.printComment && <p>印字コメント：{resolvedStorage.printComment}</p>}
                {resolvedStorage.daysFromStandard && <p className="text-amber-700">このパターンには期限の日数が無いため、標準の日数を入れています。レシピ編集画面の「保存パターンごとの設定」で日数を入力できます。</p>}
              </div>
            )}
            {printStats?.canUseStockSync && printStats?.stockSyncConfigured && (
              <div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={deductStock}
                    onChange={e => { setDeductStock(e.target.checked); localStorage.setItem('label_deductStock', String(e.target.checked)); }}
                    className="accent-brand-500" />
                  <span className="text-sm font-medium text-stone-700">在庫を差し引く</span>
                </label>
                <p className="field-hint">印刷した分だけ材料の在庫を自動で減らします。同じ内容を再印刷・修正印刷するときは、二重に差し引かれないようチェックを外してください。</p>
              </div>
            )}
            {printStats?.canUseStockSync && !printStats?.stockSyncConfigured && (
              <div>
                <p className="text-xs text-stone-400">
                  印刷時に在庫を自動で差し引くには、<a href="/dashboard/settings" className="text-brand-600 hover:underline">設定画面</a>で連携先（HACCPまたは在庫アプリ）を登録してください。
                </p>
              </div>
            )}
            {!printStats?.canUseStockSync && (
              <div>
                <p className="text-xs text-stone-400 flex items-center gap-1">
                  印刷時の在庫自動差し引きは<span className="badge bg-brand-100 text-brand-700 text-[10px]">Pro</span>限定機能です。<a href="/dashboard/upgrade" className="text-brand-600 hover:underline">アップグレード →</a>
                </p>
              </div>
            )}
            {/* ロット番号トレーサビリティ（Proプラン限定・任意入力） */}
            {printStats?.canUseLotTracking && (
              <details open={lots.length > 0} className="pt-2 border-t border-stone-200">
                <summary className="text-sm text-stone-600 cursor-pointer">
                  使用ロット番号（トレーサビリティ・任意）{lots.length > 0 ? `：${lots.length}件` : ''}
                  <span className="badge bg-brand-100 text-brand-700 text-[10px] ml-1">Pro</span>
                </summary>
                <div className="space-y-3 mt-3">
                {lots.map((lot, i) => (
                  <div key={i} className="flex gap-2">
                    <input type="text" placeholder="食材名（例：小麦粉）" value={lot.ingredientName}
                      onChange={e => setLots(prev => prev.map((l, idx) => idx === i ? { ...l, ingredientName: e.target.value } : l))}
                      className="field-input flex-1" />
                    <input type="text" placeholder="ロット番号" value={lot.lotNumber}
                      onChange={e => setLots(prev => prev.map((l, idx) => idx === i ? { ...l, lotNumber: e.target.value } : l))}
                      className="field-input flex-1" />
                    <button type="button" onClick={() => setLots(prev => prev.filter((_, idx) => idx !== i))}
                      className="p-2 text-stone-400 hover:text-red-500 flex-shrink-0">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => setLots(prev => [...prev, { ingredientName: '', lotNumber: '' }])}
                  className="btn-secondary w-full text-sm">
                  ＋ ロットを追加
                </button>
                <p className="text-xs text-stone-400">
                  ここで入力した内容は「ラベルを生成」時にこの製造バッチの記録として保存されます（プレビューでは保存されません）。
                  <a href="/dashboard/lots" className="text-brand-600 hover:underline ml-1">過去のロットを検索 →</a>
                </p>
                </div>
              </details>
            )}
            </div>

            <div className="flex items-center gap-2 flex-wrap mb-4">
              <button onClick={handlePreview} disabled={loading || !recipeId}
                className="flex items-center justify-center gap-1.5 px-3 py-2 border-2 border-brand-500 text-brand-600 hover:bg-brand-50 rounded-xl text-sm font-medium transition-all disabled:opacity-50">
                <Eye className="w-4 h-4" />1枚プレビュー
              </button>
              <button onClick={handleGenerate} disabled={loading || !recipeId}
                className="btn-primary flex items-center justify-center gap-1.5 px-3 py-2 text-sm disabled:opacity-50">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin" />処理中...</> :
                  <><RefreshCw className="w-4 h-4" />ラベルを生成</>}
              </button>
              {generated && (
                <button onClick={handlePrint}
                  title={printReady ? undefined : '「1枚プレビュー」の内容は確認用です。印刷する前に「ラベルを生成」を押してください'}
                  className={`btn-primary flex items-center gap-1.5 px-3 py-2 text-sm ${printReady ? '' : 'opacity-50'}`}>
                  <Printer className="w-4 h-4" />
                  印刷する
                </button>
              )}
              {/* b-PAC印刷（Windows＋Brother QL-820NWB限定）。設定画面でテンプレートパスを
                  入力したユーザーにのみ表示する任意機能。ラベルプリンタ選択時のみ意味があるため
                  deviceType === 'LABEL_PRINTER' でも絞り込む。 */}
              {generated && bpacTemplatePath && deviceType === 'LABEL_PRINTER' && labelLang === 'ja' && (
                <button onClick={handleBpacPrint} disabled={bpacPrinting}
                  title={printReady ? 'b-PAC経由でBrotherプリンターに不定長印刷します' : '印刷する前に「ラベルを生成」を押してください'}
                  className={`btn-secondary flex items-center gap-1.5 px-3 py-2 text-sm disabled:opacity-50 ${printReady ? '' : 'opacity-50'}`}>
                  {bpacPrinting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Usb className="w-4 h-4" />}
                  b-PAC印刷
                </button>
              )}
            </div>

            {inputsChanged && (
              <div className="alert-warning mb-4">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <p className="text-sm">印刷内容を変更しましたが、下のラベルにはまだ反映されていません。{printReady ? '印刷する前に「ラベルを生成」を押し直してください。' : '「1枚プレビュー」か「ラベルを生成」を押すと反映されます。'}</p>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="alert-warning mb-4">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <div>
                  <p className="font-medium">確認が必要な項目があります</p>
                  <ul className="text-sm mt-1 space-y-0.5">
                    {warnings.map((w, i) => <li key={i}>• {w}</li>)}
                  </ul>
                </div>
              </div>
            )}

            {generated && previewHtml ? (
              <div className="border border-cream-200 rounded-xl overflow-hidden bg-white">
                <div className="flex items-center gap-3 px-4 py-2 border-b border-cream-200 bg-cream-50">
                  <span className="text-xs text-stone-500">ズーム</span>
                  <input type="range" min="50" max="200" value={zoom} onChange={e => setZoom(Number(e.target.value))} className="flex-1" />
                  <span className="text-xs text-stone-600 w-12 text-right">{zoom}%</span>
                  <button onClick={() => setZoom(100)} className="text-xs text-brand-600 hover:underline">リセット</button>
                </div>
                <div style={{ overflow: 'hidden' }}>
                <iframe
                  ref={iframeRef}
                  srcDoc={previewHtml}
                  className="w-full"
                  style={{ height: '600px', transform: `scale(${zoom/100})`, transformOrigin: 'top left', width: `${10000/zoom}%` }}
                  title="ラベルプレビュー"
                />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-48 text-stone-400">
                <Printer className="w-12 h-12 mb-3 opacity-30" />
                <p className="text-sm">レシピを選んで「1枚プレビュー」か「ラベルを生成」を押してください</p>
              </div>
            )}
          </div>

          {generated && (
            <div className="alert-info">
              <Info className="w-5 h-5 flex-shrink-0" />
              <div className="text-sm">
                <p className="font-medium mb-1">印刷方法</p>
                <p>「印刷する」でブラウザの印刷画面が開きます。<strong>余白：なし・倍率：100%・ヘッダーとフッター：オフ</strong>で印刷してください。</p>
                <p className="mt-1">{deviceType === 'LABEL_PRINTER' ? 'ラベルプリンタは、プリンタ本体側の用紙サイズもラベルと同じにしておく必要があります。' : 'A4ラベル用紙は、先に普通紙で1枚試し刷りして位置を確認すると安心です。'}</p>
                <button type="button" onClick={() => setShowPrintGuide(true)} className="mt-1 text-brand-600 hover:underline">詳しい手順（印刷手順ガイド）を見る</button>
              </div>
            </div>
          )}
        </div>

        {/* ============ 用紙・書式の設定 ============ */}
        <div className="pt-2">
          <h2 className="text-lg font-bold text-stone-800 font-display">用紙・書式の設定</h2>
          <p className="text-stone-500 text-sm mt-0.5">一度決めれば次回もそのまま使われます。変更したら、上の「1枚プレビュー」で確認してください。</p>
        </div>
        {/* 以前は左右分割（設定|プレビュー）にしていたため、ブラウザ幅がそれほど広くない
            環境（タブレット並みの画面でブラウザと横並び表示、等）では、設定側の実質幅が
            さらに半分になり、カード1枚がとても細くなって見づらかった。
            左右分割自体をやめ、設定パネルは常に画面の全幅を使う。
            以前はCSSのcolumns-2で自動的に左右へ振り分けていたが、「プリンタ設定」カードが
            突出して長いため自動バランスだと片方の列だけ極端に長くなりがちだった。
            そこで、長いカード（デザインテンプレート・プリンタ設定）を右カラムに、
            それ以外（表示項目設定・ロゴ/QR/バーコード）を左カラムに固定している（sm以上）。
            sm未満（スマホ縦）は1カラムに戻る。 */}
        <div className="grid sm:grid-cols-2 sm:gap-5 gap-4 sm:items-start">
          {/* 左カラム：表示項目・ロゴ/QR/バーコード */}
          <div className="space-y-4">

          {/* 表示設定 */}
          <div className="card space-y-3">
            <h2 className="section-title">表示項目設定</h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-stone-700">ラベルの言語</span>
              {([['ja', '日本語（法定表示）'], ['en', 'English（補助ラベル）']] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => { setLabelLang(v); localStorage.setItem('label_language', v); }}
                  className={`text-xs px-3 py-1.5 rounded-lg border ${labelLang === v ? 'bg-brand-500 text-white border-brand-500' : 'border-cream-300 text-stone-600'}`}>{l}</button>
              ))}
            </div>
            {labelLang === 'en' && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">
                訪日客向けに、日本語のラベルとあわせて貼る英語の補助表示です。日本語の法定表示の代わりにはならず、輸出先の国の表示基準にも対応していません。英語名が未設定の原材料は日本語のまま表示され、プレビュー時に警告が出ます。
              </p>
            )}
            {[
              { label: '栄養成分表示を表示', value: showNutrition, onChange: (v:boolean)=>{setShowNutrition(v);localStorage.setItem('label_showNutrition',String(v));},
                note: `現在の表示可能面積は約${computeDisplayAreaCm2().toFixed(1)}cm²です。食品表示基準上、表示可能面積が30cm²以下の場合は栄養成分表示を省略できます（詳細は最新の基準をご確認ください）。シールが小さいときはOFFにできます。` },
              { label: '栄養成分の「0」表示基準を適用', value: applyZeroRule, onChange: (v:boolean)=>{setApplyZeroRule(v);localStorage.setItem('label_applyZeroRule',String(v));},
                note: '100gあたり 熱量5kcal・たんぱく質/脂質/炭水化物0.5g・ナトリウム5mg 未満の項目を「0」と表示します（食品表示基準で認められた表示方法）。' },
              { label: '郵便番号を表示', value: showPostalCode, onChange: (v:boolean)=>{setShowPostalCode(v);localStorage.setItem('label_showPostalCode',String(v));} },
              { label: '電話番号を表示', value: showPhone,   onChange: (v:boolean)=>{setShowPhone(v);localStorage.setItem('label_showPhone',String(v));} },
              { label: '代表者名を表示', value: showRep,     onChange: (v:boolean)=>{setShowRep(v);localStorage.setItem('label_showRep',String(v));}, note: '個人事業主は法的義務を確認してください' },
              { label: '食物繊維を表示', value: showFiber,   onChange: (v:boolean)=>{setShowFiber(v);localStorage.setItem('label_showFiber',String(v));} },
              { label: '糖質を表示',     value: showSugar,   onChange: (v:boolean)=>{setShowSugar(v);localStorage.setItem('label_showSugar',String(v));} },
              { label: 'コレステロールを表示', value: showCholest, onChange: (v:boolean)=>{setShowCholest(v);localStorage.setItem('label_showCholest',String(v));} },
              { label: 'お客様へのお願い・注意事項を表示', value: showQC,      onChange: (v:boolean)=>{setShowQC(v);localStorage.setItem('label_showQC',String(v));} },
              { label: '印字コメントを表示', value: showComment, onChange: (v:boolean)=>{setShowComment(v);localStorage.setItem('label_showComment',String(v));} },
            ].map(item => (
              <label key={item.label} className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={item.value} onChange={e => item.onChange(e.target.checked)}
                  className="mt-0.5 accent-brand-500" />
                <div>
                  <span className="text-sm font-medium text-stone-700">{item.label}</span>
                  {item.note && <p className="text-xs text-yellow-600 mt-0.5">{item.note}</p>}
                </div>
              </label>
            ))}
          </div>

          {/* ロゴ・QRサイズ調整 */}
          <div className="card space-y-3">
            <h2 className="section-title">ロゴ・QRコード・バーコード</h2>
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={showLogo} onChange={e => { setShowLogo(e.target.checked); localStorage.setItem('label_showLogo', String(e.target.checked)); }} className="accent-brand-500" />
              <span className="text-sm font-medium text-stone-700">ロゴを表示</span>
            </label>
            {showLogo && (
              <div>
                <label className="field-label">ロゴの高さ: {logoHeightMm}mm</label>
                <input type="range" min="4" max="20" value={logoHeightMm}
                  onChange={e => { setLogoHeightMm(Number(e.target.value)); localStorage.setItem('label_logoHeightMm', e.target.value); }}
                  className="w-full accent-brand-500" />
                <div className="flex justify-between text-xs text-stone-400"><span>4mm</span><span>20mm</span></div>
              </div>
            )}
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={showQr} onChange={e => { setShowQr(e.target.checked); localStorage.setItem('label_showQr', String(e.target.checked)); }} className="accent-brand-500" />
              <span className="text-sm font-medium text-stone-700">QRコードを表示</span>
            </label>
            {showQr && (
              <div>
                <label className="field-label">QRコードサイズ: {qrSizeMm}mm</label>
                <input type="range" min="4" max="20" value={qrSizeMm}
                  onChange={e => { setQrSizeMm(Number(e.target.value)); localStorage.setItem('label_qrSizeMm', e.target.value); }}
                  className="w-full accent-brand-500" />
                <div className="flex justify-between text-xs text-stone-400"><span>4mm（小）</span><span>20mm（大）</span></div>
                <p className="text-xs text-amber-600 mt-1">※6mm未満はスマホで読み込めない場合があります</p>
              </div>
            )}
            <p className="text-xs text-stone-400">ロゴ・QRコードのURL自体は設定画面のまま保持されます。シールサイズが小さいときなど、この印刷ジョブだけ一時的に非表示にしたい場合はチェックを外してください。</p>
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={showBarcode} onChange={e => { setShowBarcode(e.target.checked); localStorage.setItem('label_showBarcode', String(e.target.checked)); }} className="accent-brand-500" />
              <span className="text-sm font-medium text-stone-700">バーコードを表示</span>
            </label>
            {showBarcode && (
              <div>
                <label className="field-label">バーコード縦幅: {barcodeHeightMm}mm</label>
                <input type="range" min="3" max="15" value={barcodeHeightMm}
                  onChange={e => { setBarcodeHeightMm(Number(e.target.value)); localStorage.setItem('label_barcodeHeightMm', e.target.value); }}
                  className="w-full accent-brand-500" />
                <div className="flex justify-between text-xs text-stone-400"><span>3mm（細）</span><span>15mm（太）</span></div>
                {barcodeHeightMm < 7 && showBarcodeText && (
                  <p className="text-xs text-amber-600 mt-1">※7mm未満は数値表示ONだとリーダーで読み取れない場合があります。数値表示をOFFにすると読み取りやすくなります。</p>
                )}
                {barcodeHeightMm < 5 && (
                  <p className="text-xs text-amber-600 mt-1">※5mm未満は特に薄いので、実際にお使いのスキャナー・レジ端末で読み取れるか、印刷して事前に確認することをおすすめします。</p>
                )}
              </div>
            )}
            {showBarcode && (
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={showBarcodeText} onChange={e => { setShowBarcodeText(e.target.checked); localStorage.setItem('label_showBarcodeText', String(e.target.checked)); }} className="accent-brand-500" />
                <span className="text-sm font-medium text-stone-700">バーコード数値を表示</span>
              </label>
            )}
          </div>

          </div>

          {/* 右カラム：デザインテンプレート・プリンタ設定（プリンタ設定が長いため分離） */}
          <div className="space-y-4">

          {/* デザインテンプレート（Proプラン限定機能） */}
          {canUseTemplates ? (
            <div className="card space-y-3">
              <h2 className="section-title flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-brand-500" />
                デザインテンプレート
                <span className="badge bg-brand-100 text-brand-700 text-[10px] ml-1">Pro</span>
              </h2>
              {labelTemplates.length > 0 && (
                <div className="space-y-1.5">
                  {labelTemplates.map(t => (
                    <div key={t.id}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm ${selectedTemplateId === t.id ? 'border-brand-300 bg-brand-50/40' : 'border-cream-200'}`}>
                      <button type="button" onClick={() => handleApplyTemplate(t.id)} className="flex-1 text-left truncate">
                        {t.name}
                      </button>
                      <button type="button" onClick={() => handleDeleteTemplate(t.id, t.name)} disabled={templateDeleting === t.id}
                        className="p-1 text-stone-400 hover:text-red-500 disabled:opacity-50 flex-shrink-0">
                        {templateDeleting === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" onClick={handleSaveTemplate} disabled={templateSaving}
                className="btn-secondary w-full text-sm flex items-center justify-center gap-2">
                {templateSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                現在の設定を名前を付けて保存
              </button>
              <p className="text-xs text-stone-400">レシピ・店舗・製造日・印刷枚数は含まれず、プリンタ種別・サイズ・表示項目などのデザイン設定のみ保存されます。</p>
            </div>
          ) : (
            // Pro限定機能の案内は、Pro未満のユーザーの設定操作の邪魔にならないよう
            // 既定で折りたたんでおき、興味があれば開けば詳細（アップグレード導線）が見える形にする
            <details className="card bg-cream-50 group">
              <summary className="flex items-center gap-2 text-sm text-stone-500 cursor-pointer list-none">
                <Lock className="w-4 h-4 flex-shrink-0" />
                デザインテンプレートの保存はProプラン限定機能です
                <ChevronDown className="w-4 h-4 ml-auto flex-shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <a href="/dashboard/upgrade" className="text-brand-600 text-sm font-medium hover:underline block mt-2">
                詳しく見る →
              </a>
            </details>
          )}

          {/* プリンタ設定 */}
          <div className="card space-y-4">
            <h2 className="section-title">プリンタ設定</h2>
            <div>
              <label className="field-label">プリンタ種別</label>
              <select value={deviceType} onChange={e => { setDeviceType(e.target.value as 'LABEL_PRINTER'|'A4_PRINTER'); updateLabelStorage('deviceType', e.target.value); }} className="field-select">
                <option value="LABEL_PRINTER">ラベルプリンタ（サーマル等）</option>
                <option value="A4_PRINTER">A4プリンタ（レーザー・インクジェット）</option>
              </select>
            </div>
            {/* 2026-09-30新設: 用紙プリセット（選ぶだけでサイズ・面付けが入る）と印刷手順ガイド */}
            <div>
              <label className="field-label">用紙</label>
              <select value={currentPaperPreset} onChange={e => applyPaperPreset(e.target.value)} className="field-select">
                {PAPER_PRESETS.filter(p => p.device === deviceType).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                <option value="custom">その他（サイズを自分で入力）</option>
              </select>
              <p className="field-hint">
                {deviceType === 'LABEL_PRINTER'
                  ? '近いサイズを選ぶと下の幅・高さが入ります。お使いの用紙に合わせて数値を直してもかまいません。'
                  : '面付け（列×行）が入ります。1枚のサイズや余白は、用紙のパッケージに書かれた数値を「用紙の細かい寸法」に入力してください。'}
              </p>
              <button type="button" onClick={() => setShowPrintGuide(true)} className="mt-2 text-sm text-brand-600 hover:underline">
                うまく印刷できないときは → 印刷手順ガイド
              </button>
            </div>

            {deviceType === 'LABEL_PRINTER' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="field-label">↔ ラベル幅（横方向・mm）</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={labelW} onChange={e => { setLabelW(e.target.value); updateLabelStorage('labelW', e.target.value); }} className="field-input" />
                  </div>
                  <div>
                    <label className="field-label">↕ {labelHeightAuto ? '目安の高さ（縦方向・mm）' : 'ラベル高さ（縦方向・mm）'}</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={labelH} onChange={e => { setLabelH(e.target.value); updateLabelStorage('labelH', e.target.value); }} className="field-input" />
                  </div>
                </div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={labelHeightAuto}
                    onChange={e => { setLabelHeightAuto(e.target.checked); localStorage.setItem('label_labelHeightAuto', String(e.target.checked)); }}
                    className="accent-brand-500" />
                  <span className="text-sm font-medium text-stone-700">内容に合わせて長さを変える（可変長印刷）</span>
                </label>
                <p className="text-xs text-stone-400">
                  {labelHeightAuto
                    ? '内容に合わせて1枚ごとに長さが変わります（上の高さは文字サイズ計算の目安です）。サイズをそろえたい場合はチェックを外してください。'
                    : '通常はチェック不要です。連続（長尺）ロール紙でも、高さを固定すればその長さで印刷されます。プリンタ本体側の用紙サイズも同じにしてください（「印刷手順ガイド」参照）。'}
                </p>
                <details className="pt-2 border-t border-stone-200">
                  <summary className="text-sm text-stone-600 cursor-pointer">印字位置の微調整（端が欠けるときだけ）</summary>
                  <div className="mt-2">
                  <p className="text-xs text-stone-400 mb-2">
                    プリンタードライバー側の余白設定と合わせて二重にならないよう、少し控えめな初期値にしています。
                    上端が欠ける／余白が広すぎる等ある場合は、実際に印刷しながらここで調整してください。
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-stone-500">↑ 上余白: {labelPaddingTopMm}mm</label>
                      <input type="range" min="0" max="8" step="0.1" value={labelPaddingTopMm}
                        onChange={e => { setLabelPaddingTopMm(Number(e.target.value)); localStorage.setItem('label_labelPaddingTopMm', e.target.value); }}
                        className="w-full accent-brand-500" />
                    </div>
                    <div>
                      <label className="text-xs text-stone-500">↓ 下余白: {labelPaddingBottomMm}mm</label>
                      <input type="range" min="0" max="8" step="0.1" value={labelPaddingBottomMm}
                        onChange={e => { setLabelPaddingBottomMm(Number(e.target.value)); localStorage.setItem('label_labelPaddingBottomMm', e.target.value); }}
                        className="w-full accent-brand-500" />
                    </div>
                    <div>
                      <label className="text-xs text-stone-500">← 左余白: {labelPaddingLeftMm}mm</label>
                      <input type="range" min="0" max="8" step="0.1" value={labelPaddingLeftMm}
                        onChange={e => { setLabelPaddingLeftMm(Number(e.target.value)); localStorage.setItem('label_labelPaddingLeftMm', e.target.value); }}
                        className="w-full accent-brand-500" />
                    </div>
                    <div>
                      <label className="text-xs text-stone-500">→ 右余白: {labelPaddingRightMm}mm</label>
                      <input type="range" min="0" max="8" step="0.1" value={labelPaddingRightMm}
                        onChange={e => { setLabelPaddingRightMm(Number(e.target.value)); localStorage.setItem('label_labelPaddingRightMm', e.target.value); }}
                        className="w-full accent-brand-500" />
                    </div>
                  </div>
                  </div>
                </details>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="field-label">横（列数）</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={a4Cols} onChange={e => { setA4Cols(e.target.value); updateLabelStorage('a4Cols', e.target.value); }} className="field-input" min="1" max="6" />
                  </div>
                  <div>
                    <label className="field-label">縦（行数）</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={a4Rows} onChange={e => { setA4Rows(e.target.value); updateLabelStorage('a4Rows', e.target.value); }} className="field-input" min="1" max="10" />
                  </div>
                </div>
                <details open={!!(a4SealW || a4SealH || Number(a4ColGap) || Number(a4RowGap))} className="pt-2 border-t border-stone-200">
                  <summary className="text-sm text-stone-600 cursor-pointer">用紙の細かい寸法（位置がずれるとき）</summary>
                  <div className="space-y-3 mt-2">
                <div>
                  <label className="field-label">ラベル1枚のサイズ（任意・mm）</label>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <input type="text" inputMode="decimal" value={a4SealW} onChange={e => { setA4SealW(e.target.value); updateLabelStorage('a4SealW', e.target.value); }} className="field-input" placeholder="例：70" />
                      <p className="text-xs text-stone-400 mt-0.5">↔ 幅（横方向）</p>
                    </div>
                    <span className="text-stone-400 text-sm pb-5">×</span>
                    <div className="flex-1">
                      <input type="text" inputMode="decimal" value={a4SealH} onChange={e => { setA4SealH(e.target.value); updateLabelStorage('a4SealH', e.target.value); }} className="field-input" placeholder="例：30" />
                      <p className="text-xs text-stone-400 mt-0.5">↕ 高さ（縦方向）</p>
                    </div>
                    <span className="text-xs text-stone-400 pb-5">mm</span>
                  </div>
                  <p className="text-xs text-stone-400 mt-1">入力するとラベル枠に合わせて配置します</p>
                </div>
                <div>
                  <label className="field-label">シール同士のスキマ（任意・mm）</label>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <input type="text" inputMode="decimal" value={a4ColGap} onChange={e => { setA4ColGap(e.target.value); updateLabelStorage('a4ColGap', e.target.value); }} className="field-input" placeholder="0" />
                      <p className="text-xs text-stone-400 mt-0.5">↔ 横方向のスキマ（列と列の間）</p>
                    </div>
                    <span className="text-stone-400 text-sm pb-5">×</span>
                    <div className="flex-1">
                      <input type="text" inputMode="decimal" value={a4RowGap} onChange={e => { setA4RowGap(e.target.value); updateLabelStorage('a4RowGap', e.target.value); }} className="field-input" placeholder="0" />
                      <p className="text-xs text-stone-400 mt-0.5">↕ 縦方向のスキマ（行と行の間）</p>
                    </div>
                    <span className="text-xs text-stone-400 pb-5">mm</span>
                  </div>
                  <p className="text-xs text-stone-400 mt-1">市販のスキマありラベル用紙（シールとシールの間に紙の地が見える用紙）を使う場合、その間隔を入力してください。隙間なく並んでいる用紙なら0のままで大丈夫です。</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="field-label">上余白（mm）</label>
                    <input type="text" inputMode="decimal" value={marginT} onChange={e => { setMarginT(e.target.value); updateLabelStorage('marginT', e.target.value); }} className="field-input" placeholder="0" />
                  </div>
                  <div>
                    <label className="field-label">左余白（mm）</label>
                    <input type="text" inputMode="decimal" value={marginL} onChange={e => { setMarginL(e.target.value); updateLabelStorage('marginL', e.target.value); }} className="field-input" placeholder="0" />
                  </div>
                </div>
                <p className="text-xs text-stone-400">右余白・下余白はシールサイズから自動計算されます</p>
                  </div>
                </details>
              </div>
            )}
            <details className="pt-2 border-t border-stone-200">
              <summary className="text-sm text-stone-600 cursor-pointer">文字サイズ・フォント・容器サイズ</summary>
              <div className="space-y-4 mt-3">
            <div>
              <label className="field-label">フォントサイズ（pt）</label>
              <input type="text" inputMode="numeric" pattern="[0-9]*" value={fontSizePt} onChange={e => { setFontSizePt(e.target.value); updateLabelStorage('fontSizePt', e.target.value); }}
                className="field-input" min="6" max="12" step="0.5" />
              <p className="field-hint">法令上の下限（現在の表示可能面積 約{computeDisplayAreaCm2().toFixed(1)}cm²）: {computeLegalMinFontPt()}pt</p>
            </div>
            <div>
              <label className="field-label">フォント</label>
              <select value={fontFamily} onChange={e => { setFontFamily(e.target.value); updateLabelStorage('fontFamily', e.target.value); }} className="field-select">
                <option value="noto-sans-jp">Noto Sans JP（標準・全環境で表示崩れなし）</option>
                <option value="yu-gothic">游ゴシック体</option>
                <option value="hiragino-kaku-gothic">ヒラギノ角ゴ</option>
                <option value="meiryo">メイリオ</option>
              </select>
              <p className="field-hint">游ゴシック・ヒラギノ角ゴ・メイリオはOS標準搭載フォントです。印刷環境にそのフォントが無い場合はNoto Sans JPで表示されます。</p>
            </div>
            <div>
              <label className="field-label">容器全体のサイズ（mm・任意）</label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="例：150" value={packageWidthMm}
                    onChange={e => { setPackageWidthMm(e.target.value); updateLabelStorage('packageWidthMm', e.target.value); }} className="field-input" />
                  <p className="text-xs text-stone-400 mt-0.5">↔ 幅（横方向）</p>
                </div>
                <div>
                  <input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="例：100" value={packageHeightMm}
                    onChange={e => { setPackageHeightMm(e.target.value); updateLabelStorage('packageHeightMm', e.target.value); }} className="field-input" />
                  <p className="text-xs text-stone-400 mt-0.5">↕ 高さ（縦方向）</p>
                </div>
              </div>
              <p className="field-hint">シールを貼る容器・袋全体のサイズです。未入力の場合はシールサイズから推定します（実際の容器面積と異なる場合があります）。文字サイズの法令上の下限判定に使用します。</p>
            </div>

              </div>
            </details>

            <details open={recycleMarks.length > 0} className="pt-2 border-t border-stone-200">
              <summary className="text-sm text-stone-600 cursor-pointer">識別マーク（リサイクルマーク）{recycleMarks.length > 0 ? `：${recycleMarks.length}件` : ''}</summary>
              <div className="mt-3">
            <div>
              <div className="flex flex-col gap-2 mt-1">
                {[
                  { key: 'plastic',  label: 'プラ',       rolePlaceholder: '例：袋' },
                  { key: 'paper',    label: '紙',         rolePlaceholder: '例：外箱' },
                  { key: 'pet',      label: 'PET',        rolePlaceholder: '例：容器' },
                  { key: 'steel',    label: 'スチール缶',  rolePlaceholder: '例：缶' },
                  { key: 'aluminum', label: 'アルミ缶',    rolePlaceholder: '例：缶' },
                  { key: 'board',    label: '段ボール（任意）', rolePlaceholder: '例：外箱' },
                ].map(m => {
                  const checked = recycleMarks.includes(m.key);
                  return (
                    <div key={m.key} className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-sm cursor-pointer w-32 flex-shrink-0">
                        <input type="checkbox" checked={checked}
                          onChange={e => {
                            const next = e.target.checked ? [...recycleMarks, m.key] : recycleMarks.filter(k => k !== m.key);
                            setRecycleMarks(next);
                            localStorage.setItem('label_recycleMarks', JSON.stringify(next));
                          }}
                          className="accent-brand-500" />
                        {m.label}
                      </label>
                      {checked && (
                        <input type="text" value={recycleMarkRoles[m.key] ?? ''} placeholder={m.rolePlaceholder}
                          maxLength={20}
                          onChange={e => {
                            const next = { ...recycleMarkRoles, [m.key]: e.target.value };
                            setRecycleMarkRoles(next);
                            localStorage.setItem('label_recycleMarkRoles', JSON.stringify(next));
                          }}
                          className="field-input py-1 text-sm flex-1" />
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="field-hint">マークの下に、何を分別すればよいか（外箱・袋など）を役割名として任意で印字できます。</p>
              <div className="mt-3">
                <label className="field-label">識別マークのサイズ: {recycleMarkHeightMm}mm</label>
                <input type="range" min="6" max="20" value={recycleMarkHeightMm}
                  onChange={e => { setRecycleMarkHeightMm(Number(e.target.value)); localStorage.setItem('label_recycleMarkHeightMm', e.target.value); }}
                  className="w-full accent-brand-500" />
                <div className="flex justify-between text-xs text-stone-400"><span>6mm（法令上の最小）</span><span>20mm</span></div>
                <p className="field-hint">バーコードとは別に、マーク自体の大きさを指定できます。識別マークは法令上、マーク単体で6mm以上必要です。</p>
              </div>
              <p className="field-hint">バーコードの隣に小さく印字されます（ラベルプリンタ・A4どちらでも表示されます）。</p>
            </div>

              </div>
            </details>
          </div>
          </div>
        </div>

      {showPrintGuide && <PrintGuide deviceType={deviceType} onClose={() => setShowPrintGuide(false)} />}
      </div>
    </div>
  );
}
