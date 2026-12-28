'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Plus, Search, Filter, AlertTriangle, ChevronRight, Flame, Tag, TrendingUp, RefreshCw, Package, Printer, EyeOff, Eye, CheckSquare, Square, ClipboardList, Sparkles, Tags, ShieldAlert, FileText, FolderOpen, MoreHorizontal, ChevronDown } from 'lucide-react';
import toast from 'react-hot-toast';
import SampleRecipePicker from '@/components/recipe/SampleRecipePicker';

interface RecipeSummary {
  id: string; name: string; nameKana: string|null; variationName: string|null; categoryName: string|null;
  unitCount: number; shelfLifeDays: number|null; shelfLifeType: string;
  salePrice: number|null; unitCost: number|null; costRate: number|null;
  energyKcal: number|null; saltEquivalent: number|null; totalWeightG: number|null;
  allergens: string[]; hasUnconfirmedNutrition: boolean; isActive: boolean;
  createdAt: Date; updatedAt: Date;
  readOnly?: boolean;
}

const REQUIRED_ALLERGENS = ['えび','かに','小麦','そば','卵','乳','落花生','くるみ','カシューナッツ'];  // 2026-04改正で9品目

function AllergenBadge({ name }: { name: string }) {
  const req = REQUIRED_ALLERGENS.includes(name);
  return <span className={`badge text-[10px] ${req ? 'badge-red' : 'badge-yellow'}`}>{name}</span>;
}

function SkeletonCard() {
  return (
    <div className="card space-y-3">
      <div className="flex justify-between"><div className="skeleton h-5 w-48 rounded" /><div className="skeleton h-5 w-16 rounded-full" /></div>
      <div className="skeleton h-4 w-32 rounded" />
      <div className="flex gap-2"><div className="skeleton h-5 w-12 rounded-full" /><div className="skeleton h-5 w-12 rounded-full" /></div>
    </div>
  );
}

// URLのクエリパラメータを読む（SSR時はwindowが無いのでフォールバックを返す）
function readQueryParam(key: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return new URLSearchParams(window.location.search).get(key) ?? fallback;
}

export default function RecipesPage() {
  const router = useRouter();
  const { data: session, update: updateSession } = useSession();
  const plan = (session?.user as any)?.plan ?? 'free';
  const isProOrAdmin = plan === 'pro' || plan === 'admin';
  // Stripe決済完了後（success_url=/dashboard/recipes?upgraded=1）に戻ってきた時だけ、
  // セッション（plan）をDBの最新値で明示的に再取得する。ログアウト→ログインし直さないと
  // 画面上・ナビの表示が変わらない不具合の対策（lib/auth.ts のjwtコールバック参照）。
  // upgraded の値自体は下の「検索条件をURLに同期する」useEffectが自動でURLから消してくれる。
  useEffect(() => {
    if (readQueryParam('upgraded', '') === '1') {
      updateSession();
      // 2026-08: 以前は「プレミアムプランへの」固定文言だったが、プロプラン新設後もこの
      // 成功時トーストはプラン種別を問わず同じ処理を通るため、プロ加入者にも「プレミアム」と
      // 表示される不整合があった。プラン名を含めない文言に変更して解消。
      toast.success('お支払いが完了しました。ありがとうございます！');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [recipes,    setRecipes]    = useState<RecipeSummary[]>([]);
  const [loading,    setLoading]    = useState(true);
  // searchInputは入力欄に即時反映、searchはデバウンス後にAPIへ送る値
  // （分けないと1文字ごとにAPIが呼ばれ、古いリクエストの結果が新しい結果を上書きして
  // 一瞬「見つかりません」のような表示になることがある）
  // 検索語・カテゴリ・ページ番号・非表示モードはURLのクエリパラメータにも同期する。
  // これをしないと「検索→レシピを開く→戻る」で一覧ページが最初から作り直され、
  // 検索条件・ページが失われてすべてのレシピが表示されてしまう
  // （詳細ページの「戻る」はrouter.back()でブラウザ履歴を戻る実装にしており、
  // 履歴に残ったURLからこの初期値を復元することで検索状態を保持している）。
  const [searchInput, setSearchInput] = useState(() => readQueryParam('q', ''));
  const [search,     setSearch]     = useState(() => readQueryParam('q', ''));
  const [category,   setCategory]   = useState(() => readQueryParam('category', ''));
  const [page,       setPage]       = useState(() => {
    const p = parseInt(readQueryParam('page', '1'), 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const [total,      setTotal]      = useState(0);
  // 2026-12-28: 検索語に合うレシピが非表示の中に何件あるか／近い名前で探した結果かどうか
  const [hiddenMatches, setHiddenMatches] = useState(0);
  const [fuzzy,         setFuzzy]         = useState(false);
  const [categories, setCategories] = useState<{id:string;name:string}[]>([]);
  // 2026-09-30新設: サンプルレシピ取り込みモーダル
  const [showSamples, setShowSamples] = useState(false);
  // 非表示モード
  const [showHidden, setShowHidden] = useState(() => readQueryParam('hidden', '') === 'true');
  // 複数選択
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  // 2026-12-13: 「その他のメニュー」の開閉。メニューの外をクリック・Escキーで閉じる
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => { if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setMoreMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [moreMenuOpen]);
  // 何のために選択しているか（2026-11: ボタンが並んで押し間違えやすかったため、選んだ目的のボタンだけ出す）
  const [selectPurpose, setSelectPurpose] = useState<'labels' | 'sheet' | 'spec' | 'pop' | 'hide'>('labels');
  const startSelect = (p: 'labels' | 'sheet' | 'spec' | 'pop' | 'hide') => { setSelectPurpose(p); setSelectMode(true); };
  // 非表示レシピの一括完全削除（2026-08新設）
  const [deletingHidden, setDeletingHidden] = useState(false);
  // レシピの一括非表示（2026-08新設・Pro限定）
  const [bulkHiding, setBulkHiding] = useState(false);
  const PERPAGE = 24;
  // 日本語IME変換中かどうか。変換確定前の中間テキストでAPIが呼ばれてしまい、
  // 無関係なレシピが一瞬表示される不具合を防ぐため、確定するまで検索を実行しない
  // （食材マスタ検索と同じ理由。詳細は食材マスタ側のコメント参照）。
  const [isComposing, setIsComposing] = useState(false);

  // 検索欄の入力を350msデバウンスしてからsearchに反映する
  // （初回マウント時＝URLから復元した直後は、この副作用でpageを1に戻してしまわないようにする）
  const isFirstDebounce = useRef(true);
  useEffect(() => {
    if (isFirstDebounce.current) { isFirstDebounce.current = false; return; }
    if (isComposing) return;
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [searchInput, isComposing]);

  // 現在の検索条件をURLのクエリパラメータに同期する（ブラウザ履歴に残すため）
  useEffect(() => {
    const params = new URLSearchParams();
    if (search)     params.set('q', search);
    if (category)   params.set('category', category);
    if (page > 1)   params.set('page', String(page));
    if (showHidden) params.set('hidden', 'true');
    const qs = params.toString();
    const listUrl = qs ? `/dashboard/recipes?${qs}` : '/dashboard/recipes';
    router.replace(listUrl, { scroll: false });
    // 2026-11-12: レシピ詳細の「←」で、この検索条件のままの一覧に戻れるよう覚えておく
    try { sessionStorage.setItem('foodlabel:recipesListUrl', listUrl); } catch { /* 保存できない環境では一覧トップに戻る */ }
  }, [search, category, page, showHidden, router]);

  // 古いリクエストの結果が新しいリクエストの結果を上書きしないようにするためのガード
  const fetchSeq = useRef(0);
  const fetchRecipes = useCallback(async () => {
    setLoading(true);
    // 2026-11-13: 検索・ページ切り替えで選択が消えないよう、ここでは選択を解除しない
    // （検索して探しながら複数のレシピを選べるようにするため。解除はキャンセル／解除ボタンで行う）
    const seq = ++fetchSeq.current;
    try {
      const params = new URLSearchParams({ page: String(page), perPage: String(PERPAGE), search, category, active: showHidden ? 'false' : 'true', hiddenOnly: showHidden ? 'true' : 'false' });
      const res  = await fetch(`/api/recipes?${params}`);
      const data = await res.json();
      if (seq !== fetchSeq.current) return;
      if (data.success) { setRecipes(data.data.items); setTotal(data.data.total); setHiddenMatches(data.data.hiddenMatches ?? 0); setFuzzy(!!data.data.fuzzy); }
    } catch { if (seq === fetchSeq.current) toast.error('取得に失敗しました'); } finally { if (seq === fetchSeq.current) setLoading(false); }
  }, [page, search, category, showHidden]);

  useEffect(() => { fetchRecipes(); }, [fetchRecipes]);
  const loadCategories = useCallback(() => { fetch('/api/categories').then(r=>r.json()).then(d=>{if(d.success) setCategories(d.data);}); }, []);
  useEffect(() => { loadCategories(); }, [loadCategories]);

  const toggleSelect = (id: string) => {
    setSelected(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  };
  // 表示中のレシピを選択に追加する（他の検索結果・ページで選んだものは残す）
  const selectAll = () => setSelected(prev => { const s = new Set(prev); recipes.forEach(r => s.add(r.id)); return s; });
  const clearSelection = () => { setSelected(new Set()); setSelectMode(false); };

  // 複数レシピ印刷
  const handlePrintSelected = () => {
    if (selected.size === 0) { toast.error('印刷するレシピを選択してください'); return; }
    const ids = Array.from(selected).join(',');
    router.push(`/dashboard/recipes/print?ids=${ids}`);
  };

  // まとめてラベル印刷（2026-11新設）。選んだ順番のまま、まとめて印刷画面へ
  const handleBatchLabels = () => {
    if (selected.size === 0) { toast.error('ラベルを印刷するレシピを選択してください'); return; }
    const ids = Array.from(selected).join(',');
    router.push(`/dashboard/labels/batch?ids=${ids}`);
  };

  // 非表示にしたレシピを元に戻す（個別の非表示ボタン・一括非表示のどちらから
  // 非表示にした場合でも共通で使う。誤操作の取り消し用なのでプラン制限はかけない）
  const restoreRecipes = async (ids: string[]) => {
    try {
      const res  = await fetch('/api/recipes/bulk-hide', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (data.success) { toast.success('元に戻しました'); fetchRecipes(); }
      else toast.error(data.error ?? '元に戻せませんでした');
    } catch { toast.error('通信エラー'); }
  };

  // 「元に戻す」ボタン付きのトースト（数秒操作しなければそのまま非表示状態が確定する）
  const showUndoToast = (message: string, ids: string[]) => {
    toast.custom((t) => (
      <div
        className={`flex items-center gap-3 bg-stone-800 text-white text-sm rounded-xl shadow-warm px-4 py-3 transition-opacity ${t.visible ? 'opacity-100' : 'opacity-0'}`}
      >
        <span>{message}</span>
        <button
          onClick={() => { toast.dismiss(t.id); restoreRecipes(ids); }}
          className="text-amber-300 font-bold hover:underline flex-shrink-0"
        >
          元に戻す
        </button>
      </div>
    ), { duration: 6000 });
  };

  // レシピ非表示/再表示（カード上の個別ボタン）
  // 2026-08: 非表示にする操作は毎回確認ダイアログが出るのが手間という声を受け、
  // 非表示にする方向は確認なしで即実行し、代わりに誤操作対策として「元に戻す」
  // トーストを出す方式に変更。再表示（非表示レシピ一覧からの復元）は従来通り確認あり。
  const handleToggleActive = async (id: string, currentlyActive: boolean) => {
    if (!currentlyActive) {
      if (!confirm('このレシピを再表示にしますか？')) return;
      try {
        const res  = await fetch(`/api/recipes/${id}/toggle-active`, { method: 'POST' });
        const data = await res.json();
        if (data.success) { toast.success('再表示にしました'); fetchRecipes(); }
        else toast.error(data.error ?? '失敗しました');
      } catch { toast.error('通信エラー'); }
      return;
    }
    try {
      const res  = await fetch(`/api/recipes/${id}/toggle-active`, { method: 'POST' });
      const data = await res.json();
      if (data.success) { fetchRecipes(); showUndoToast('非表示にしました', [id]); }
      else toast.error(data.error ?? '失敗しました');
    } catch { toast.error('通信エラー'); }
  };

  // レシピの一括非表示（2026-08新設・Pro限定）
  const handleBulkHide = async () => {
    if (selected.size === 0) { toast.error('非表示にするレシピを選択してください'); return; }
    const ids = Array.from(selected);
    setBulkHiding(true);
    try {
      const res  = await fetch('/api/recipes/bulk-hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (data.success) {
        const hiddenIds: string[] = data.data?.hiddenIds ?? [];
        clearSelection();
        fetchRecipes();
        if (hiddenIds.length > 0) showUndoToast(`${hiddenIds.length}件のレシピを非表示にしました`, hiddenIds);
      } else {
        toast.error(data.error ?? '非表示にできませんでした');
      }
    } catch { toast.error('通信エラー'); } finally { setBulkHiding(false); }
  };

  // 非表示レシピの一括完全削除（2026-08新設）。
  // 非表示にしただけで消したつもりのレシピが溜まり続けて分かりにくい、
  // というユーザーの声を受けて追加。物理削除のため元に戻せない（確認ダイアログで警告）。
  const handleDeleteAllHidden = async () => {
    if (total === 0) return;
    if (!confirm(`非表示レシピを${total}件、完全に削除します。この操作は元に戻せません。よろしいですか？`)) return;
    if (!confirm('本当によろしいですか？削除すると復元できません。')) return;
    setDeletingHidden(true);
    try {
      const res  = await fetch('/api/recipes/bulk-delete-hidden', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) { toast.success(`${data.data?.deleted ?? ''}件の非表示レシピを削除しました`); fetchRecipes(); }
      else toast.error(data.error ?? '削除に失敗しました');
    } catch { toast.error('通信エラー'); } finally { setDeletingHidden(false); }
  };

  const totalPages = Math.ceil(total / PERPAGE);
  const getCostColor = (r: number|null) => !r ? 'text-stone-400' : r < 0.3 ? 'text-green-600' : r < 0.4 ? 'text-yellow-600' : 'text-red-600';

  return (
    <div className={`animate-fade-in space-y-5 ${showHidden ? 'bg-gray-100 p-4 rounded-2xl' : ''}`}>
      {/* ヘッダー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-800 font-display flex items-center gap-2">
            レシピ一覧
            {showHidden && <span className="badge badge-gray text-sm">非表示レシピ</span>}
          </h1>
          <p className="text-stone-500 text-sm mt-0.5">{showHidden ? '非表示' : '登録'}レシピ {total}件</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {!showHidden && (
            <>
              {!selectMode ? (
                <>
                  {/* 2026-11新設: チェックしたレシピのラベルを期限日・枚数を指定してまとめて印刷 */}
                  <button onClick={() => startSelect('labels')} className="btn-secondary flex items-center gap-2 text-sm">
                    <Tags className="w-4 h-4" />ラベルをまとめて印刷
                  </button>
                  {/* 2026-12-13: あまり使わないボタンは「その他のメニュー」にまとめる（ボタンが並びすぎてわかりにくいため） */}
                  <div className="relative" ref={moreMenuRef}>
                    <button onClick={() => setMoreMenuOpen(v => !v)} aria-expanded={moreMenuOpen}
                      className="btn-secondary flex items-center gap-2 text-sm">
                      <MoreHorizontal className="w-4 h-4" />その他のメニュー<ChevronDown className={`w-4 h-4 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {moreMenuOpen && (
                      <div className="absolute right-0 sm:left-0 sm:right-auto mt-1 z-30 w-72 bg-white border border-cream-200 rounded-xl shadow-lg py-1 text-sm">
                        <button onClick={() => { setMoreMenuOpen(false); startSelect('sheet'); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                          <Printer className="w-4 h-4 text-stone-400" />レシピ表を印刷
                        </button>
                        {/* 2026-11新設: 選んだレシピの商品規格書（1件1ページ） */}
                        <button onClick={() => { setMoreMenuOpen(false); startSelect('spec'); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                          <FileText className="w-4 h-4 text-stone-400" />商品規格書
                        </button>
                        {/* 2026-11新設: 選んだレシピのPOP・プライスカード */}
                        <button onClick={() => { setMoreMenuOpen(false); startSelect('pop'); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                          <Tag className="w-4 h-4 text-stone-400" />POP・値札
                        </button>
                        {/* 2026-11新設: 表示中の全レシピ×29品目のアレルゲン一覧表（店頭掲示用） */}
                        <Link href="/dashboard/allergen-table" onClick={() => setMoreMenuOpen(false)} className="w-full flex items-center gap-2 px-4 py-2.5 text-stone-700 hover:bg-cream-50">
                          <ShieldAlert className="w-4 h-4 text-stone-400" />アレルゲン一覧表
                        </Link>
                        {/* 2026-08新設: 非表示レシピも含めた全レシピを一括で保健所提出用に印刷する
                            （Pro限定機能。プランを問わず表示し、非対象プランの場合は遷移先の印刷画面側でアップグレード案内を表示する） */}
                        <Link href="/dashboard/recipes/print?all=1" onClick={() => setMoreMenuOpen(false)} className="w-full flex items-center gap-2 px-4 py-2.5 text-stone-700 hover:bg-cream-50">
                          <ClipboardList className="w-4 h-4 text-stone-400" />全レシピを保健所提出用に印刷
                          <span className="badge bg-brand-100 text-brand-700 text-[10px]">Pro</span>
                        </Link>
                        <div className="my-1 border-t border-cream-100" />
                        <button onClick={() => { setMoreMenuOpen(false); setShowSamples(true); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                          <Sparkles className="w-4 h-4 text-stone-400" />サンプルから追加
                        </button>
                        {/* 2026-08新設: レシピをチェックボックスで選択して一括非表示にする（Pro限定機能） */}
                        {isProOrAdmin && (
                          <button onClick={() => { setMoreMenuOpen(false); startSelect('hide'); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                            <EyeOff className="w-4 h-4 text-stone-400" />選択して非表示にする
                          </button>
                        )}
                        <button onClick={() => { setMoreMenuOpen(false); setShowHidden(true); setPage(1); clearSelection(); }} className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-stone-700 hover:bg-cream-50">
                          <Eye className="w-4 h-4 text-stone-400" />非表示レシピを見る
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {selectPurpose === 'labels' && (
                  <button onClick={handleBatchLabels} disabled={selected.size === 0}
                    className="btn-primary flex items-center gap-2 text-sm disabled:opacity-50">
                    <Tags className="w-4 h-4" />{selected.size > 0 ? `${selected.size}件のラベルをまとめて印刷` : 'ラベルを印刷するレシピを選択'}
                  </button>
                  )}
                  {/* 2026-12-13: レシピを選ばずに、保存したセットを呼び出すためにまとめて印刷画面を開く */}
                  {selectPurpose === 'labels' && (
                  <Link href="/dashboard/labels/batch" className="btn-secondary flex items-center gap-2 text-sm">
                    <FolderOpen className="w-4 h-4" />保存したセットから呼び出す
                  </Link>
                  )}
                  {selectPurpose === 'sheet' && (
                  <button onClick={handlePrintSelected} disabled={selected.size === 0}
                    className="btn-secondary flex items-center gap-2 text-sm disabled:opacity-50">
                    <Printer className="w-4 h-4" />{selected.size > 0 ? `${selected.size}件のレシピ表を印刷` : 'レシピ表を印刷するレシピを選択'}
                  </button>
                  )}
                  {selectPurpose === 'spec' && (
                  <button onClick={() => router.push(`/dashboard/recipes/spec-sheet?ids=${Array.from(selected).join(',')}`)}
                    disabled={selected.size === 0 || selected.size > 50}
                    className="btn-primary flex items-center gap-2 text-sm disabled:opacity-50">
                    <FileText className="w-4 h-4" />
                    {selected.size > 50 ? '一度に選べるのは50件までです' : selected.size > 0 ? `${selected.size}件の商品規格書を作成` : '商品規格書を作るレシピを選択'}
                  </button>
                  )}
                  {selectPurpose === 'pop' && (
                  <button onClick={() => router.push(`/dashboard/recipes/pop?ids=${Array.from(selected).join(',')}`)}
                    disabled={selected.size === 0 || selected.size > 100}
                    className="btn-primary flex items-center gap-2 text-sm disabled:opacity-50">
                    <Tag className="w-4 h-4" />
                    {selected.size > 100 ? '一度に選べるのは100件までです' : selected.size > 0 ? `${selected.size}件のPOPを作成` : 'POPを作るレシピを選択'}
                  </button>
                  )}
                  {isProOrAdmin && selectPurpose === 'hide' && (
                    <button onClick={handleBulkHide} disabled={selected.size === 0 || bulkHiding}
                      className="btn-secondary flex items-center gap-2 text-sm bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100 disabled:opacity-50">
                      <EyeOff className="w-4 h-4" />
                      {bulkHiding ? '処理中...' : selected.size > 0 ? `${selected.size}件を非表示にする` : '非表示にするレシピを選択'}
                    </button>
                  )}
                  <button onClick={clearSelection} className="btn-secondary text-sm">
                    キャンセル
                  </button>
                </>
              )}
              <Link href="/dashboard/recipes/new" className="btn-primary flex items-center gap-2">
                <Plus className="w-4 h-4" />新規作成
              </Link>
            </>
          )}
          {/* 2026-12-28: このボタンは絞り込みに関係なく非表示レシピを全部消すため、検索・カテゴリで絞り込んでいる間は出さない
              （確認の件数が絞り込み後の件数になり、消える件数と食い違っていた） */}
          {showHidden && total > 0 && !search && !category && (
            <button onClick={handleDeleteAllHidden} disabled={deletingHidden}
              className="btn-secondary flex items-center gap-2 text-sm bg-red-50 border-red-200 text-red-700 hover:bg-red-100 disabled:opacity-50">
              <AlertTriangle className="w-4 h-4" />
              {deletingHidden ? '削除中...' : '非表示レシピを全て完全に削除'}
            </button>
          )}
          {/* 2026-12-13: 「非表示レシピ」は「その他のメニュー」へ移動。非表示レシピを表示中だけ「通常表示に戻る」を出す */}
          {showHidden && (
          <button onClick={() => { setShowHidden(false); setPage(1); clearSelection(); }}
            className="btn-secondary flex items-center gap-2 text-sm bg-amber-100 border-amber-300 text-amber-700">
            <Eye className="w-4 h-4" />通常表示に戻る
          </button>
          )}
        </div>
      </div>

      {/* 検索・フィルタ */}
      <div className="card">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input type="text" value={searchInput} onChange={e=>setSearchInput(e.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={e => { setIsComposing(false); setSearchInput(e.currentTarget.value); }}
              className="field-input pl-10" placeholder="レシピ名で検索（スペースで絞り込み　例：米粉　パン）" />
          </div>
          <div className="relative w-full sm:w-44">
            <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}} className="field-select pl-10">
              <option value="">すべてのカテゴリ</option>
              {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button onClick={fetchRecipes} className="btn-secondary flex items-center gap-2 w-fit">
            <RefreshCw className="w-4 h-4" />更新
          </button>
        </div>
        {selectMode && (
          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-cream-200">
            <button onClick={selectAll} className="text-sm text-brand-600 hover:underline">表示中をすべて選択</button>
            <button onClick={clearSelection} className="text-sm text-stone-500 hover:underline">解除</button>
            <span className="text-sm text-stone-500">{selected.size}件選択中</span>
            <span className="text-xs text-stone-400">（検索やページを変えても選択は残ります）</span>
          </div>
        )}
      </div>

      {!loading && search && fuzzy && (recipes.length > 0 || hiddenMatches > 0) && (
        <p className="text-sm text-stone-500">「{search}」にそのまま一致するレシピがないため、近い名前のレシピを探しました。</p>
      )}
      {!loading && search && !showHidden && hiddenMatches > 0 && (
        <div className="alert-info">
          <EyeOff className="w-5 h-5 flex-shrink-0" />
          <div className="text-sm">
            「{search}」に合うレシピが、非表示の中に{hiddenMatches}件あります。
            {!selectMode && (
              <button onClick={() => { setShowHidden(true); setPage(1); clearSelection(); }} className="ml-1 underline font-medium">非表示のレシピを見る</button>
            )}
          </div>
        </div>
      )}

      {/* レシピカード一覧 */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{Array(6).fill(0).map((_,i)=><SkeletonCard key={i} />)}</div>
      ) : recipes.length === 0 ? (
        <div className="card text-center py-16">
          {!search && !category && !showHidden ? (
            /* 2026-09-30新設: レシピが1件も無い人（主に新規登録者）への案内。
               白紙から材料を入力するのは手間が大きく、登録だけして使われない原因になっていたため、
               まずサンプルを取り込んでラベルのプレビュー・印刷まで体験してもらう導線を最優先で見せる。 */
            <div className="max-w-md mx-auto px-4">
              <Sparkles className="w-12 h-12 text-brand-400 mx-auto mb-4" />
              <p className="text-stone-800 font-bold text-lg">まずはサンプルでラベルを作ってみましょう</p>
              <p className="text-stone-500 text-sm mt-2">
                クッキー・食パン・ショートケーキ・唐揚げなどのサンプルレシピを取り込むと、
                材料・栄養成分・アレルゲン入りのラベルがすぐに印刷できます。自分の商品に合わせて書き換えるだけで使えます。
              </p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center mt-5">
                <button onClick={() => setShowSamples(true)} className="btn-primary inline-flex items-center justify-center gap-2">
                  <Sparkles className="w-4 h-4" />サンプルレシピを選ぶ
                </button>
                <Link href="/dashboard/recipes/new" className="btn-secondary inline-flex items-center justify-center gap-2"><Plus className="w-4 h-4" />白紙から作成する</Link>
              </div>
            </div>
          ) : (
            <>
              <Package className="w-12 h-12 text-stone-300 mx-auto mb-4" />
              <p className="text-stone-500 font-medium">{showHidden && !search && !category ? '非表示レシピはありません' : 'レシピが見つかりません'}</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {recipes.map(recipe => (
              <div key={recipe.id} className={`card-hover group relative ${showHidden ? 'opacity-60' : ''} ${selected.has(recipe.id) ? 'ring-2 ring-brand-400' : ''}`}>
                {selectMode && (
                  <button onClick={() => toggleSelect(recipe.id)} className="absolute top-3 left-3 z-10">
                    {selected.has(recipe.id)
                      ? <CheckSquare className="w-5 h-5 text-brand-500" />
                      : <Square className="w-5 h-5 text-stone-300" />
                    }
                  </button>
                )}
                <Link href={showHidden ? '#' : `/dashboard/recipes/${recipe.id}`}
                  onClick={e => { if(selectMode){e.preventDefault();toggleSelect(recipe.id);} if(showHidden) e.preventDefault(); }}
                  className="block">
                  <div className={`flex items-start justify-between mb-2 ${selectMode ? 'pl-7' : ''}`}>
                    <div className="flex-1 min-w-0 pr-3">
                      {recipe.readOnly && <span className="text-xs bg-stone-200 text-stone-500 px-1.5 py-0.5 rounded font-medium mb-0.5 inline-block">読取専用</span>}
                      <h3 className="font-semibold text-stone-800 truncate group-hover:text-brand-700 transition-colors">{recipe.name}</h3>
                      {recipe.variationName && <p className="text-xs text-brand-600 truncate">{recipe.variationName}</p>}
                      {recipe.categoryName && <span className="text-xs text-stone-400">{recipe.categoryName}</span>}
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {recipe.hasUnconfirmedNutrition && <AlertTriangle className="w-4 h-4 text-yellow-500" />}
                      {!showHidden && <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-brand-400" />}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-stone-500 mb-3">
                    {recipe.energyKcal != null && <span className="flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-orange-400" />{Math.round(recipe.energyKcal/recipe.unitCount)}kcal/個</span>}
                    {recipe.totalWeightG != null && <span className="flex items-center gap-1 text-stone-500">全重量{recipe.totalWeightG}g</span>}
                    {recipe.shelfLifeDays != null && <span className="flex items-center gap-1"><Tag className="w-3.5 h-3.5 text-green-400" />{recipe.shelfLifeType==='BEST_BEFORE'?'賞味':'消費'}{recipe.shelfLifeDays}日</span>}
                    {recipe.costRate != null && <span className={`flex items-center gap-1 font-medium ${getCostColor(recipe.costRate)}`}><TrendingUp className="w-3.5 h-3.5" />原価率{(recipe.costRate*100).toFixed(0)}%</span>}
                  </div>
                  {recipe.allergens?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {recipe.allergens.slice(0,5).map(a=><AllergenBadge key={a} name={a} />)}
                      {recipe.allergens.length > 5 && <span className="badge badge-gray">+{recipe.allergens.length-5}</span>}
                    </div>
                  )}
                </Link>
                {/* 非表示/再表示ボタン */}
                <button onClick={() => handleToggleActive(recipe.id, recipe.isActive)}
                  className={`absolute bottom-3 right-3 p-1.5 hover:text-amber-500 transition-all ${recipe.isActive ? 'text-stone-300 opacity-0 group-hover:opacity-100' : 'text-stone-600 flex items-center gap-1 text-xs font-medium'}`}
                  title={recipe.isActive ? '非表示にする' : '再表示する'}>
                  {recipe.isActive ? <EyeOff className="w-4 h-4" /> : <><Eye className="w-4 h-4" />再表示する</>}
                </button>
              </div>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page===1} className="btn-secondary px-3 py-1.5 text-sm disabled:opacity-40">前へ</button>
              <span className="text-sm text-stone-500">{page} / {totalPages} ページ</span>
              <button onClick={()=>setPage(p=>Math.min(totalPages,p+1))} disabled={page===totalPages} className="btn-secondary px-3 py-1.5 text-sm disabled:opacity-40">次へ</button>
              <form onSubmit={e => {
                e.preventDefault();
                const input = e.currentTarget.elements.namedItem('jumpPage') as HTMLInputElement;
                const n = parseInt(input.value, 10);
                if (n >= 1 && n <= totalPages) { setPage(n); input.value = ''; }
              }} className="flex items-center gap-1.5 ml-2">
                <input name="jumpPage" type="number" min={1} max={totalPages} placeholder="ページ番号"
                  className="field-input w-24 py-1.5 text-sm" />
                <button type="submit" className="btn-secondary px-3 py-1.5 text-sm">移動</button>
              </form>
            </div>
          )}
        </>
      )}
      {showSamples && (
        <SampleRecipePicker onClose={() => setShowSamples(false)} onImported={() => { fetchRecipes(); loadCategories(); }} />
      )}
    </div>
  );
}
