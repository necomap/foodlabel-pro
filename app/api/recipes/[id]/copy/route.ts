// app/api/recipes/[id]/copy/route.ts - レシピコピーAPI
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getPlanLimits } from '@/lib/plan-limits';

export async function POST(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  // プラン制限チェック（レシピ数）。POST /api/recipes と同じ上限を、コピーでも回避できないように適用する
  // （以前はここに上限チェックが無く、複製を繰り返すことでフリー・プレミアムいずれの上限も
  //   すり抜けられてしまっていた）
  const limits = getPlanLimits((session.user as any).plan ?? 'free');
  if (limits.maxRecipes !== Infinity) {
    const recipeCount = await prisma.recipe.count({ where: { userId: session.user.id, isActive: true } });
    if (recipeCount >= limits.maxRecipes) {
      return NextResponse.json({
        success: false,
        error: `レシピ上限（${limits.maxRecipes}件）に達しているため、これ以上コピーできません。`,
        upgradeRequired: true,
      }, { status: 403 });
    }
  }

  const original = await prisma.recipe.findFirst({
    where: { id: params.id, userId: session.user.id },
    include: {
      ingredients: true,
      steps: { orderBy: { stepNumber: 'asc' } },
    },
  });

  if (!original) return NextResponse.json({ success: false, error: 'レシピが見つかりません' }, { status: 404 });

  // 品名に「（コピー）」を追加
  const newName = `${original.name}（コピー）`;

  const copied = await prisma.recipe.create({
    data: {
      userId:          original.userId,
      categoryId:      original.categoryId,
      name:            newName,
      nameKana:        original.nameKana ? `${original.nameKana}（コピー）` : null,
      unitCount:       original.unitCount,
      wasteRatio:      original.wasteRatio,
      salePrice:       original.salePrice,
      shelfLifeDays:   original.shelfLifeDays,
      shelfLifeType:   original.shelfLifeType,
      contentAmount:   original.contentAmount,
      storageMethod:   original.storageMethod,
      nameEn:          original.nameEn,
      storageMethodEn: original.storageMethodEn,
      storageVariants: (original as any).storageVariants ?? undefined,  // 2026-12-16: 保存パターンの上書きもコピー
      popPoint:        original.popPoint,
      notes:           original.notes,
      printComment:    original.printComment,
      qualityControl:  original.qualityControl,
      bakingConditions: original.bakingConditions,
      totalCost:       original.totalCost,
      unitCost:        original.unitCost,
      costRate:        original.costRate,
      totalWeightG:    original.totalWeightG,
      energyKcal:      original.energyKcal,
      protein:         original.protein,
      fat:             original.fat,
      carbohydrate:    original.carbohydrate,
      sodium:          original.sodium,
      saltEquivalent:  original.saltEquivalent,
      dietaryFiber:    original.dietaryFiber,
      sugar:           original.sugar,
      cholesterol:     original.cholesterol,
      ingredients: {
        create: original.ingredients.map(ing => ({
          ingredientId:           ing.ingredientId,
          ingredientNameOverride: ing.ingredientNameOverride,
          amount:                 ing.amount,
          unit:                   ing.unit,
          displayOrder:           ing.displayOrder,
          sortByWeight:           ing.sortByWeight,
          originCountry:          ing.originCountry,
          isPrimaryIngredient:    ing.isPrimaryIngredient,
          costPrice:              ing.costPrice,
          costTotal:              ing.costTotal,
          allergenOverride:       ing.allergenOverride,
          nutritionUnconfirmed:   ing.nutritionUnconfirmed,
          energyKcal:             ing.energyKcal,
          protein:                ing.protein,
          fat:                    ing.fat,
          carbohydrate:           ing.carbohydrate,
          sodium:                 ing.sodium,
          saltEquivalent:         ing.saltEquivalent,
          dietaryFiber:           ing.dietaryFiber,
          sugar:                  ing.sugar,
          cholesterol:            ing.cholesterol,
        })),
      },
      steps: {
        create: original.steps.map(s => ({
          stepNumber:  s.stepNumber,
          instruction: s.instruction,
        })),
      },
    },
  });

  return NextResponse.json({ success: true, data: { id: copied.id, name: copied.name } });
}
