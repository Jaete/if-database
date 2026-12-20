import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { asStaff, failure, ok, readBody } from '@/app/api/_item/handlers';
import {
  getAllCustomShops,
  createCustomShop,
} from '@/services/itemShop.service';

export async function GET() {
  try {
    await connectDB();
    const shops = await getAllCustomShops();
    return NextResponse.json(shops);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  return asStaff(async () => {
    const body = await readBody(request);
    const name = typeof body.name === 'string' ? body.name : '';
    const shop = await createCustomShop(name);
    return ok({ key: shop.key, name: shop.name, label: shop.label });
  });
}
