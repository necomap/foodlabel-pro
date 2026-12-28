// ============================================================
// app/api/recipes/route.ts - レシピ一覧取得・新規作成API
// ============================================================

import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getPlanLimits } from '@/lib/plan-limits';
import { getReadOnlyRecipeIds } from '@/lib/plan-limits-server';
import { findDisallowedIngredientIds, DISALLOWED_INGREDIENT_MESSAGE } from '@/lib/ingredient-access';
import { collectRecipeAllergens } from '@/lib/allergen';
import { getCompositeOverrides, resolveComposite } from '@/lib/generic-name-overrides';
import { recipeSchema, createRecipeRecord } from '@/lib/recipe-create';
import { searchRecipes } from '@/lib/recipe-search';

// ============================================================
// GET /api/recipes - レシピ一覧
// ============================================================
export async function GET(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const page       = parseInt(searchParams.get('page')     ?? '1');
  const perPage    = parseInt(searchParams.get('perPage')  ?? '20');
  const search     = searchParams.get('search')  ?? '';
  const categoryId = searchParams.get('category') ?? '';
  const activeOnly = searchParams.get('active') !== 'false';

  const hiddenOnly = searchParams.get('hiddenOnly') === 'true';
  const where = {
    userId:   session.user.id,
    isActive: hiddenOnly ? false : (activeOnly ? true : undefined),
    ...(categoryId && { categoryId }),
  };

  // 2026-12-01（速度改善）: 読み取り専用判定は一覧の結果を使わないので、件数・一覧の取得と同時に走らせる
  // （以前は 件数＋一覧 → 複合原材料の上書き → 読み取り専用判定 と3回順番に待っていた）
  const readOnlyIdsPromise = getReadOnlyRecipeIds(session.user.id, (session.user as any).plan ?? 'free');
  readOnlyIdsPromise.catch(() => {}); // 先に下の問い合わせが失敗した場合の「未処理のエラー」警告を防ぐ（結果は下で await する）

  // 2026-12-28: スペース区切りのAND検索・あいまい検索（lib/recipe-search.ts）。DBの部分一致では
  // かな・全角半角の違いを吸収できないため、名前だけを先に取り出して判定し、該当ページの分だけ詳しく取得する。
  // 非表示のレシピも含めて判定し、「非表示の中に何件あるか」を画面で知らせる（非表示にしたのを忘れて探し回るのを防ぐ）
  let matchedIds: string[] | null = null;
  let hiddenMatches = 0;
  let fuzzy = false;
  if (search.trim()) {
    const names = await prisma.recipe.findMany({
      where:   { userId: session.user.id, ...(categoryId && { categoryId }) },
      orderBy: { updatedAt: 'desc' },
      select:  { id: true, name: true, nameKana: true, variationName: true, isActive: true },
    });
    const result = searchRecipes(names, search);
    fuzzy = result.fuzzy;
    matchedIds = result.items.filter(r => where.isActive === undefined || r.isActive === where.isActive).map(r => r.id);
    if (where.isActive === true) hiddenMatches = result.items.filter(r => !r.isActive).length;
  }
  const pageIds = matchedIds?.slice((page - 1) * perPage, page * perPage) ?? null;

  const [total, foundRecipes] = await Promise.all([
    matchedIds ? matchedIds.length : prisma.recipe.count({ where }),
    prisma.recipe.findMany({
      where:   pageIds ? { userId: session.user.id, id: { in: pageIds } } : where,
      skip:    pageIds ? 0 : (page - 1) * perPage,
      take:    perPage,
      orderBy: { updatedAt: 'desc' },
      include: {
        category:    { select: { name: true } },
        ingredients: { select: { ingredientId: true, allergenOverride: true, ingredientNameOverride: true, ingredient: { select: { allergens: true, name: true, compositeIngredients: true, compositeAdditives: true } }, nutritionUnconfirmed: true } },
      },
    }),
  ]);

  // 検索時は、判定した順（品名での一致が先）に並べ直す
  const recipes = pageIds
    ? [...foundRecipes].sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id))
    : foundRecipes;

  // 複合原材料の内訳の「自分専用」上書き（詳細画面・ラベル印刷と同じく内訳からもアレルゲンを拾う）
  const compositeOverrides = await getCompositeOverrides(
    session.user.id,
    recipes.flatMap(r => r.ingredients.map(i => i.ingredientId)),
  );

  const items = recipes.map(r => {
    // アレルゲン集約（2026-10-28: 詳細画面〔app/api/recipes/[id]/route.ts〕と同じ collectRecipeAllergens に統一）。
    // 以前はレシピ側に残った古いスナップショット（allergenOverride）を優先していたため、
    // 「牛乳」を「牛肉」と誤判定していた頃の値が一覧にだけ残っていた。
    // 食材マスタに紐づく材料はマスタのアレルゲンのみを使う。
    const allergenInfo = collectRecipeAllergens(
      r.ingredients.map(ing => {
        const comp = resolveComposite(compositeOverrides, ing.ingredientId, ing.ingredient as any);
        return {
          allergens:         ing.ingredient?.allergens ?? [],
          allergenOverride:  ing.allergenOverride,
          ingredientName:    ing.ingredient?.name || ing.ingredientNameOverride || '',
          hasIngredientLink: !!ing.ingredientId,
          compositeText:     [comp.compositeIngredients, comp.compositeAdditives].filter(Boolean).join('、'),
        };
      })
    );

    return {
      id:             r.id,
      name:           r.name,
      nameKana:       r.nameKana,
      variationName:  (r as any).variationName ?? null,
      categoryName:   r.category?.name ?? null,
      unitCount:      r.unitCount,
      shelfLifeDays:  r.shelfLifeDays,
      shelfLifeType:  r.shelfLifeType,
      salePrice:      r.salePrice ? Number(r.salePrice) : null,
      unitCost:       r.unitCost  ? Number(r.unitCost)  : null,
      costRate:       r.costRate  ? Number(r.costRate)  : null,
      energyKcal:     r.energyKcal     ? Number(r.energyKcal)     : null,
      totalWeightG:   r.totalWeightG   ? Number(r.totalWeightG)   : null,
      saltEquivalent: r.saltEquivalent ? Number(r.saltEquivalent) : null,
      allergens:      allergenInfo.all,
      hasUnconfirmedNutrition: r.ingredients.some(i => i.nutritionUnconfirmed),
      isActive:       r.isActive,
      createdAt:      r.createdAt,
      updatedAt:      r.updatedAt,
    };
  });

  // プラン上限を超えている場合、作成日が古い順に上限超え分をreadOnlyにする。
  // 表示中のページ内だけで判定すると結果がぶれるため、そのユーザーの全アクティブレシピを
  // 対象に判定するgetReadOnlyRecipeIds（lib/plan-limits.ts）を使う（2026-08 修正）。
  const readOnlyIds = await readOnlyIdsPromise;
  if (readOnlyIds.size > 0) {
    items.forEach((r: any) => { r.readOnly = readOnlyIds.has(r.id); });
  }

  return NextResponse.json({
    success: true,
    data:    { items, total, page, perPage, hasMore: page * perPage < total, hiddenMatches, fuzzy },
  });
}

// ============================================================
// POST /api/recipes - レシピ新規作成
// ============================================================

export async function POST(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  // プラン制限チェック
  const currentPlan = session.user.plan ?? 'free';
  const limits = getPlanLimits(currentPlan);
  if (limits.maxRecipes !== Infinity) {
    const recipeCount = await prisma.recipe.count({ where: { userId: session.user.id, isActive: true } });
    if (recipeCount >= limits.maxRecipes) {
      // 2026-08 プロプラン新設: プレミアムユーザーが100件の上限に達した場合は「プロ」への
      // アップグレードを案内する（フリープランのまま案内すると、既にプレミアムの人には
      // 意味が通らないため、現在のプランに応じて文言を出し分ける）。
      const planLabel  = currentPlan === 'premium' ? 'スタンダードプラン' : 'フリープラン';
      const nextPlanLabel = currentPlan === 'premium' ? 'プロプラン' : 'スタンダードプラン';
      return NextResponse.json({
        success: false,
        error: `${planLabel}のレシピ上限（${limits.maxRecipes}件）に達しました。${nextPlanLabel}にアップグレードしてください。`,
        upgradeRequired: true,
      }, { status: 403 });
    }
  }

  try {
    const body   = await request.json();
    const result = recipeSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error.errors[0].message },
        { status: 400 }
      );
    }
    const data = result.data;

    // 他ユーザーの非共有食材を紐づけられないようにする（lib/ingredient-access.ts 参照）
    const disallowed = await findDisallowedIngredientIds(session.user.id, data.ingredients.map(i => i.ingredientId));
    if (disallowed.length > 0) {
      return NextResponse.json({ success: false, error: DISALLOWED_INGREDIENT_MESSAGE }, { status: 400 });
    }

    const { recipe, perUnitNutrition } = await createRecipeRecord(session.user.id, data);

    return NextResponse.json({ success: true, data: { id: recipe.id, perUnitNutrition } });

  } catch (err) {
    console.error('Recipe create error:', err);
    return NextResponse.json({ success: false, error: 'レシピ保存中にエラーが発生しました' }, { status: 500 });
  }
}
