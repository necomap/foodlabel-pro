-- ============================================================
-- 保存パターン（焼きたて／冷蔵発送／冷凍発送など）用の項目追加（2026-12-16）
-- prisma/schema.prisma の User.storagePresets / Recipe.storageVariants に対応
-- 既存データは変更しない（空の項目を2つ足すだけ）。何度実行しても同じ結果（IF NOT EXISTS）
-- ============================================================
ALTER TABLE "users"   ADD COLUMN IF NOT EXISTS "storagePresets"  jsonb;
ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "storageVariants" jsonb;

-- 元に戻す場合（保存パターンの登録内容も消えます）
-- ALTER TABLE "users"   DROP COLUMN IF EXISTS "storagePresets";
-- ALTER TABLE "recipes" DROP COLUMN IF EXISTS "storageVariants";
