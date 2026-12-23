import { NextRequest } from 'next/server';
import { getSheetHeritage } from '@/services/sheetHeritage.service';
import { creationRoute } from '../_creation';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

// GET ?origins=a,b&granted=c → o que só a dona e a staff veem da mestiçagem, em
//       qualquer status. A staff recebe também as linhas da matriz e o
//       deslocamento que definiu (`granted`: raças de uma concessão ainda
//       não salva), e o deslocamento em ficha de qualquer raça; a dona, só
//       pontos e avisos.
export async function GET(request: NextRequest, { params }: Ctx) {
  const list = (name: string) =>
    request.nextUrl.searchParams.get(name)?.split(',').filter(Boolean);
  return creationRoute(request, params, { write: false }, (id, actor) =>
    getSheetHeritage(id, actor, list('origins'), list('granted'))
  );
}
