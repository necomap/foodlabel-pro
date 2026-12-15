-- ============================================================
-- 重複レシピ統合（8/13 半角インポート と 8/31 全角インポート の二重登録）
-- 作成: 2026-12-15  対象: 管理者アカウント（ユーザーID は下の SQL 内で 24a7157c… のレシピの持ち主として取得）
-- 内容:
--  1) 中身が同じ49組: 8/31側を残し、空欄を8/13側の値で補完、印刷履歴を付け替え、8/13側を非表示
--  2) 個別4組: シュトレンR・Small／レモンケーキ2組 は印刷履歴を付け替えて古い方を非表示（補完なし）
--  3) 残っている（表示中の）自分のレシピ名・バリエーション名の全角英数字・全角スペースを半角に統一
-- 削除は一切しない（isActive=false にするだけ）。戻すときは最後の「元に戻す」SQL を参照
-- ============================================================
begin;

create temp table merge_map (hide_id text primary key, keep_id text not null, fill boolean not null) on commit drop;

insert into merge_map (hide_id, keep_id, fill)
select h, k, true from (values
('918b86cf-5bc9-497e-bc72-9c4fa3b2d744','72f2b1e0-f4fb-4cbf-a204-12e0057fc200'),
('a1595047-f991-4959-ae17-23001ad70728','e662a12e-c820-4704-90de-bcb6fc4a6777'),
('2cb4277a-9f66-499a-abaf-fd956cf9961a','8c8846a1-ef1a-4125-9a07-00f89553f7ad'),
('f3b6f2dd-3bf4-4c86-b3b7-e5cac20c906c','88135e85-06c1-4e99-9863-8e2b7ae3f437'),
('e3a72df5-5084-45cb-ab66-21ecf113c170','f6bfb130-23ab-45d2-9677-f133d8246909'),
('968527e9-b7d6-43c3-82c9-b2afa2e08391','bfbcec28-93f1-4189-ae7e-c80785c10503'),
('8802d6eb-0097-42cc-94d4-a8d9f4b4fec8','2f6b5366-11e4-4145-87b1-0cc6c7bfed9c'),
('2291033c-97ff-43ca-9056-0d10d4e85eaf','2ca8ec56-80c8-4273-9251-67bdc01c9e47'),
('d2a16304-8ebe-46bc-b2cc-3e6a65bee255','b51afe43-938c-4853-81c8-cff42494d159'),
('74728a55-723c-4655-9025-8693ec2dcbb8','5bd666fb-151e-4dd4-8b11-f6f5aa9d9010'),
('12c18cd9-4f25-4300-bb0c-e41c66e709ba','e2598188-a62f-4b53-b98f-c0777fef9fda'),
('73207f0e-adc1-4c48-b2aa-98b54991b477','06a0e531-8de2-41c2-90f6-ae120536bde5'),
('99ac86e5-3fd0-4dce-a7ae-f8ad23e063d1','3b27b8a3-7f10-4cb6-986e-699476664d45'),
('cf34ef9d-c053-465e-b42f-eb2161c3d795','1e950792-7b23-4e19-a2f2-2c954e2cb1e4'),
('2f3738d8-3750-499f-a766-4ddb4f0e2074','23266258-16bd-4338-8488-b51c2d4280fc'),
('f94eccda-ca62-48ca-8d74-18f2fee567e5','3840cca6-6089-4ecf-b4b1-ed4d9f01f251'),
('c865a896-5d1f-461c-974e-2b3900222698','03f336ff-89e1-412a-8873-1643bfade7d1'),
('f507e865-5c8e-4afc-8bfe-9b6a7b3de8ac','1b6a9c62-22ca-43be-af95-62a608934ad4'),
('cb43cfdd-b673-499a-a288-0b5e0065431f','1bc5eee3-324c-49ab-9b7a-1aee87e5cc11'),
('af1c38c1-89e0-4095-aaad-d6d66d530cae','6b5ed4d1-617c-4406-b73e-42022ee675ed'),
('e11af6e9-e482-4801-a273-a225868cb112','1f00f33e-4b4b-43d9-a290-cf23419dea29'),
('809f8e6f-ff30-4eda-8c98-f810ece1af5a','9a1e6837-581f-4662-bc3a-41cf23ecc581'),
('6efe8b8e-c67f-4788-a06f-937a98114106','34160551-aa89-4ac6-9adc-0d9073aa4099'),
('02247381-58d5-4e72-bf37-f0b6f9f49523','4fac1cb1-efd1-491c-9146-5ec98bf227ba'),
('6fbb8d66-769e-4bc6-9935-a8bdcba99dc5','194f74d9-9daf-4f45-a1ca-466373850839'),
('29e567d5-84ea-4ac4-98db-90c1a6a2cc95','7048ea14-95f4-4937-8b9d-795cfdd52ab5'),
('2c56a699-ed87-4e37-a86b-f2b08d4bf700','77b8266b-53b6-4453-8c60-763a550e681d'),
('d78c4400-76dc-466b-8c3c-9d7e37ef91e7','33eb5328-012e-42d5-8c63-0d3656b8f5e1'),
('bf1a4d9f-66a3-4f80-a8dc-02cdbef7ed1f','ac0406fe-39d0-4068-b2cc-9e739e5e5887'),
('218d2f29-b0e5-438f-90f3-a93b65372815','ae3daba5-828a-43ee-a660-8c0c29d29a57'),
('3f481248-a119-4bc4-bc54-cd02fee17281','b29f836e-c6a0-4b29-89bd-9d6d50dee4f6'),
('db6eec84-706a-4c95-b447-efeebf786907','adc95309-e33b-4300-bf9d-855bfded3ddc'),
('36ba3d4e-5546-4abe-b1ca-7e5fe2c45d2b','a74dd9c1-adf0-47b2-b75e-0f870707e4b1'),
('deac7ef9-ff4a-42a9-bc05-71093e12340f','c049c5bd-c10e-41e8-ae5a-945427420287'),
('6e79163c-29df-4216-9fa8-c2f83ffe1c73','f6dbe823-2ee9-47a3-9621-10f52e9e4a41'),
('733d62c7-6064-4262-9055-6a29b7ad4331','fcaa5bbc-cf49-4294-bd64-7842d0a4edfc'),
('9ac1092f-d4ba-49fd-9f4f-1606d8ecf3e7','da717c77-c401-4ed8-8c30-63643a426cf7'),
('45ed1624-6515-4247-b51a-0b947f11f5ae','99d9115e-3953-4e9b-8274-8358ba2b03bd'),
('7f036ab3-7202-4afb-b410-de5b8a569d0a','e8081b6d-3f18-4eeb-bf23-a42dac452e89'),
('b67ad569-28ae-4092-a4be-7644567b142b','3f10c7e4-628e-4805-9ab6-ce203a3469b7'),
('92b8d720-0f21-4850-a82a-0f3287647ec3','41dd9e7e-9d47-458c-bbca-fc3b1af92dc5'),
('e9521193-4397-4401-8d24-02b53791878a','e5ccd201-d6f1-4685-bd1b-ab662c5f7674'),
('20b6666e-5a86-4240-b729-f82a6d17efbe','b227790b-4dd4-41bd-8dc5-f4df4c2ac987'),
('34ec6438-8abe-4648-a53f-f7076171eb50','1d2100ed-41c2-4b00-a525-1dd7b8673099'),
('51d029f9-1aa3-463a-90f8-62d78e5d7aa0','25ab09a8-5afa-4020-a9df-5a7d13514115'),
('73ed5a2c-89f5-4e2f-bfa5-9649b375ddc7','fd6a0846-491b-4934-b731-f9543e15d288'),
('a462c294-bc04-49a9-807a-818bb2dd96f4','c4efe6ad-5867-4b8e-a14e-330fe7dcd2aa'),
('0975906b-6b3a-4205-8f32-a926d4b93430','096449a9-c0d9-46be-8f8e-a6b4dbc8d463'),
('31274f58-eb83-49db-b346-e09519ec7007','cb8f59ac-0d19-44e2-87ef-0d9c24784a8b')
) v(h, k);

insert into merge_map (hide_id, keep_id, fill) values
('a0bfbd6d-f852-4c82-a567-bf0c510e7fec','24a7157c-fe83-4f47-9007-1933fd06819b', false), -- シュトレンR: 12/15編集版(8/13)を残す
('dccd4061-0ffc-47c9-8da9-2e73d94dfb9a','c09b0f0b-9ede-4a9d-8429-534cccedfab0', false), -- シュトレンSmall: 12/15編集版(8/31)を残す
('c0d98a39-3d40-4b81-bb23-bdfbd69115ac','7a146b9b-355e-4f03-9b23-39e8e2dafa2a', false), -- レモンケーキ → チョココーティング
('40269333-11dd-4974-bb76-f1695104184d','f0ef7a6c-1cfc-4ee4-954d-0baf03e2af81', false); -- レモンケーキ → アイシング

-- 安全確認: 全レシピが同じユーザーの表示中レシピであること（違えばエラーで中止）
do $$
declare n int;
begin
  select count(*) into n from merge_map m
   where not exists (select 1 from recipes r where r.id = m.hide_id and r."isActive" and r."userId" = (select "userId" from recipes where id = '24a7157c-fe83-4f47-9007-1933fd06819b'))
      or not exists (select 1 from recipes r where r.id = m.keep_id and r."isActive" and r."userId" = (select "userId" from recipes where id = '24a7157c-fe83-4f47-9007-1933fd06819b'));
  if n > 0 then raise exception '対象外のレシピが % 件含まれています。中止します', n; end if;
  if (select count(*) from merge_map) <> 53 then raise exception '組数が53ではありません'; end if;
end $$;

-- 1) 空欄の補完（49組のみ）
update recipes r set
  "nameKana" = coalesce(nullif(r."nameKana", ''), h."nameKana"),
  "nameEn" = coalesce(nullif(r."nameEn", ''), h."nameEn"),
  "storageMethodEn" = coalesce(nullif(r."storageMethodEn", ''), h."storageMethodEn"),
  "popPoint" = coalesce(nullif(r."popPoint", ''), h."popPoint"),
  "moldType" = coalesce(nullif(r."moldType", ''), h."moldType"),
  "contentAmount" = coalesce(nullif(r."contentAmount", ''), h."contentAmount"),
  "barcode" = coalesce(nullif(r."barcode", ''), h."barcode"),
  "notes" = coalesce(nullif(r."notes", ''), h."notes"),
  "printComment" = coalesce(nullif(r."printComment", ''), h."printComment"),
  "qualityControl" = coalesce(nullif(r."qualityControl", ''), h."qualityControl"),
  "categoryId" = coalesce(nullif(r."categoryId", ''), h."categoryId"),
  "wasteAmountG" = coalesce(r."wasteAmountG", h."wasteAmountG"),
  "salePrice" = coalesce(r."salePrice", h."salePrice"),
  "shelfLifeDays" = coalesce(r."shelfLifeDays", h."shelfLifeDays"),
  "bakingConditions" = coalesce(r."bakingConditions", h."bakingConditions"),
  "totalWeightG" = coalesce(r."totalWeightG", h."totalWeightG"),
  "costRate" = coalesce(r."costRate", h."costRate"),
  "energyKcal" = coalesce(nullif(r."energyKcal", 0), h."energyKcal"),
  "protein" = coalesce(nullif(r."protein", 0), h."protein"),
  "fat" = coalesce(nullif(r."fat", 0), h."fat"),
  "carbohydrate" = coalesce(nullif(r."carbohydrate", 0), h."carbohydrate"),
  "sodium" = coalesce(nullif(r."sodium", 0), h."sodium"),
  "saltEquivalent" = coalesce(nullif(r."saltEquivalent", 0), h."saltEquivalent"),
  "dietaryFiber" = coalesce(nullif(r."dietaryFiber", 0), h."dietaryFiber"),
  "sugar" = coalesce(nullif(r."sugar", 0), h."sugar"),
  "cholesterol" = coalesce(nullif(r."cholesterol", 0), h."cholesterol")
from merge_map m join recipes h on h.id = m.hide_id
where r.id = m.keep_id and m.fill;

-- 2) 印刷履歴の付け替え
update labels l set "recipeId" = m.keep_id from merge_map m where l."recipeId" = m.hide_id;
update label_print_logs p set "recipeId" = m.keep_id from merge_map m where p."recipeId" = m.hide_id;
update ingredients i set "sourceRecipeId" = m.keep_id from merge_map m where i."sourceRecipeId" = m.hide_id;
-- 保存したセット(items JSON)の付け替え（現時点では該当0件）
update label_print_sets s set items = (
  select jsonb_agg(case when e ? 'recipeId' and m2.keep_id is not null then jsonb_set(e, '{recipeId}', to_jsonb(m2.keep_id)) else e end)
  from jsonb_array_elements(s.items::jsonb) e left join merge_map m2 on m2.hide_id = e->>'recipeId')
where s."userId" = (select "userId" from recipes where id = '24a7157c-fe83-4f47-9007-1933fd06819b')
  and exists (select 1 from merge_map m where s.items::text like '%' || m.hide_id || '%');

-- 3) 統合元を非表示
update recipes r set "isActive" = false from merge_map m where r.id = m.hide_id;

-- 4) 表示中の自分のレシピ名・バリエーション名を半角に統一（全角英数字・全角スペース→半角、連続スペースは1つに）
update recipes set
  name = btrim(regexp_replace(normalize(name, NFKC), ' {2,}', ' ', 'g')),
  "variationName" = nullif(btrim(regexp_replace(normalize("variationName", NFKC), ' {2,}', ' ', 'g')), '')
where "userId" = (select "userId" from recipes where id = '24a7157c-fe83-4f47-9007-1933fd06819b') and "isActive"
  and (name <> btrim(regexp_replace(normalize(name, NFKC), ' {2,}', ' ', 'g'))
    or "variationName" is distinct from nullif(btrim(regexp_replace(normalize("variationName", NFKC), ' {2,}', ' ', 'g')), ''));

-- 確認用
select
  (select count(*) from recipes where "userId" = (select "userId" from recipes where id = '24a7157c-fe83-4f47-9007-1933fd06819b') and "isActive") as active_recipes,
  (select count(*) from labels l join merge_map m on l."recipeId" = m.hide_id) as labels_left_on_hidden,
  (select count(*) from label_print_logs p join merge_map m on p."recipeId" = m.hide_id) as logs_left_on_hidden;

commit;

-- ============================================================
-- 元に戻す場合（非表示にした53件を再表示するだけ。補完した値・名前の半角化・履歴の付け替えは戻らない）
-- update recipes set "isActive" = true where id in (<上の merge_map の hide_id 一覧>);
-- ============================================================
