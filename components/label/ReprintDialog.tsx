// components/label/ReprintDialog.tsx - 「刷り直しか、新しい印刷か」を選んでもらう確認（2026-12-29新設）
// 使い方: const { askReprint, reprintDialog } = useReprintDialog(); で、askReprint() の結果を待つ。
// 判定のルールは lib/reprint.ts を参照。
'use client';
import { useEffect, useState } from 'react';

/** サーバーが返す情報。free=数えずに刷り直せる枚数、total=今回印刷する枚数 */
export interface ReprintChoice { free: number; total: number; }
type Answer = 'yes' | 'no' | null;   // null=印刷をやめる

export function useReprintDialog() {
  const [state, setState] = useState<{ info: ReprintChoice; resolve: (a: Answer) => void } | null>(null);
  const askReprint = (info: ReprintChoice) => new Promise<Answer>(resolve => setState({ info, resolve }));
  const answer = (a: Answer) => { state?.resolve(a); setState(null); };

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { state.resolve(null); setState(null); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state]);

  const reprintDialog = state && (
    <div className="fixed inset-0 !m-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="reprint-title">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4">
        <h2 id="reprint-title" className="text-lg font-bold text-stone-800">前回の刷り直しですか？</h2>
        <div className="text-sm text-stone-600 space-y-1">
          <p>30分以内に同じ内容のラベルを印刷しています。</p>
          <p>
            紙づまりなどの刷り直しなら、{state.info.total > state.info.free
              ? <>今回の{state.info.total}枚のうち<strong>{state.info.free}枚</strong>は印刷枚数・在庫に数えません（残り{state.info.total - state.info.free}枚は数えます）。</>
              : <>今回の<strong>{state.info.total}枚</strong>は印刷枚数・在庫に数えません。</>}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" autoFocus onClick={() => answer('yes')} className="btn-primary w-full">刷り直し</button>
          <button type="button" onClick={() => answer('no')} className="btn-secondary w-full">新しく印刷する（{state.info.total}枚を数える）</button>
          <button type="button" onClick={() => answer(null)} className="text-sm text-stone-500 hover:underline py-1">印刷をやめる</button>
        </div>
      </div>
    </div>
  );
  return { askReprint, reprintDialog };
}
