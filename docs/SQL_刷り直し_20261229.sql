-- 刷り直し機能（2026-12-29）。本番DBには 2026-12-29 に適用済み（再実行しても害はない）
-- reprintedCount: その印刷のうち、数えずに刷り直した枚数 ／ contentKey: 同じ内容かを見分けるハッシュ
ALTER TABLE public.label_print_logs
  ADD COLUMN IF NOT EXISTS "reprintedCount" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "contentKey" varchar(64);
