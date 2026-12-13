// app/api/shops/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getPlanLimits } from '@/lib/plan-limits';

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  // Prismaのカラム名はキャメルケース（shopName, isDefault等）
  const shops = await prisma.$queryRaw`
    SELECT
      id::text,
      "shopName",
      "companyName",
      "representative",
      "postalCode",
      address,
      phone,
      email,
      "showPhone",
      "showRepresentative",
      "isDefault",
      "qrUrl",
      "logoUrl",
      "logoHeightMm",
      "qrSizeMm",
      "shopNameEn",
      "addressEn"
    FROM shops
    WHERE "userId" = ${session.user.id} AND "isActive" = true
    ORDER BY "isDefault" DESC, "createdAt" ASC
  ` as Array<Record<string, unknown>>;

  return NextResponse.json({ success: true, data: shops });
}

const shopSchema = z.object({
  shopName:           z.string().min(1).max(200),
  companyName:        z.string().max(200).optional(),
  representative:     z.string().max(100).optional(),
  postalCode:         z.string().max(8).optional(),
  address:            z.string().optional(),
  phone:              z.string().max(20).optional(),
  email:              z.string().email().optional().or(z.literal('')),
  showPhone:          z.boolean().default(true),
  showRepresentative: z.boolean().default(false),
  qrUrl:              z.string().optional().nullable(),
  logoUrl:            z.string().optional().nullable(),
  logoHeightMm:       z.number().int().min(4).max(20).default(8),
  qrSizeMm:           z.number().int().min(4).max(20).default(6),
  // 英語の補助ラベル用の店名・住所（任意。2026-12-13）
  shopNameEn:         z.string().max(200).optional(),
  addressEn:          z.string().optional(),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  // プラン制限チェック（店舗数）
  const limits = getPlanLimits((session.user as any).plan ?? 'free');
  if (limits.maxShops !== Infinity) {
    const shopCount = await prisma.shop.count({ where: { userId: session.user.id, isActive: true } });
    if (shopCount >= limits.maxShops) {
      return NextResponse.json({
        success: false,
        error: `店舗数の上限（${limits.maxShops}件）に達しました。`,
        upgradeRequired: true,
      }, { status: 403 });
    }
  }

  const body   = await request.json();
  const result = shopSchema.safeParse(body);
  if (!result.success) return NextResponse.json({ success: false, error: result.error.errors[0].message }, { status: 400 });

  const d = result.data;
  try {
    const rows = await prisma.$queryRaw`
      INSERT INTO shops (
        id, "userId", "shopName", "companyName", representative,
        "postalCode", address, phone, email,
        "showPhone", "showRepresentative", "qrUrl", "logoUrl", "logoHeightMm", "qrSizeMm",
        "shopNameEn", "addressEn",
        "isDefault", "isActive", "createdAt", "updatedAt"
      ) VALUES (
        gen_random_uuid(), ${session.user.id}, ${d.shopName}, ${d.companyName ?? null}, ${d.representative ?? null},
        ${d.postalCode ?? null}, ${d.address ?? null}, ${d.phone ?? null}, ${d.email || null},
        ${d.showPhone}, ${d.showRepresentative}, ${d.qrUrl ?? null}, ${d.logoUrl ?? null}, ${d.logoHeightMm ?? 8}, ${d.qrSizeMm ?? 6},
        ${d.shopNameEn?.trim() || null}, ${d.addressEn?.trim() || null},
        false, true, NOW(), NOW()
      )
      RETURNING id::text
    ` as Array<{id: string}>;
    return NextResponse.json({ success: true, data: { id: rows[0].id } });
  } catch (err) {
    console.error('shop create error:', err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
