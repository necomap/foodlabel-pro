-- カヌレputit 系5件を保存パターンへ移行（2026-12-22 本番DBで実行済み・5件更新）
-- 対象：表示中（isActive=true）の カヌレputit／カヌレputit 2個／カヌレputit 4個入り／カヌレputit 10個／カヌレ缶
-- 標準（店頭）の保存方法・印字コメントから冷凍の文言を消す。冷凍で発送するときは、ラベル印刷で保存パターン「冷凍発送」を選ぶ
-- （共通パターンの値：要冷凍（-18℃以下）で保存してください。／解凍後はお早めにお召し上がりください。／製造日から30日）
-- 期限の種類（賞味期限）・日数（2日）・英語の保存方法・storageVariants は変更しない

-- ▼ 元に戻すとき（変更前の値）
-- update recipes set "storageMethod"='冷暗所or冷凍(-18℃)保存。', "printComment"='冷凍保存の場合販売日冷凍で賞味期限+10日を目安にお召し上がりください' where id='bfbcec28-93f1-4189-ae7e-c80785c10503';
-- update recipes set "storageMethod"='冷暗所or冷凍(-18℃)保存。', "printComment"='冷凍保存の場合販売日冷凍で賞味期限+2週間を目安にお召し上がりください' where id in ('2ca8ec56-80c8-4273-9251-67bdc01c9e47','2f6b5366-11e4-4145-87b1-0cc6c7bfed9c','77663115-1e83-4e32-80c8-8a14629fb418');
-- update recipes set "storageMethod"='冷凍(-18℃以下)保存', "printComment"='冷凍保存の場合販売日冷凍で賞味期限+2週間を目安にお召し上がりください' where id='b51afe43-938c-4853-81c8-cff42494d159';

update recipes
set "storageMethod" = '冷暗所保存。',
    "printComment"  = 'なるべく早めにお召し上がりください',
    "updatedAt"     = now()
where id in (
  'bfbcec28-93f1-4189-ae7e-c80785c10503',  -- カヌレputit
  '2ca8ec56-80c8-4273-9251-67bdc01c9e47',  -- カヌレputit 2個
  'b51afe43-938c-4853-81c8-cff42494d159',  -- カヌレputit 4個入り
  '2f6b5366-11e4-4145-87b1-0cc6c7bfed9c',  -- カヌレputit 10個
  '77663115-1e83-4e32-80c8-8a14629fb418'   -- カヌレ缶
) and "isActive" = true
returning id, name, "storageMethod", "printComment", "shelfLifeDays";
