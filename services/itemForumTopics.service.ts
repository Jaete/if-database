import ItemTopicLinkModel from '../db/itemTopicLinks/itemTopicLinks';
import type { IItemTopicLinkDoc } from '../db/itemTopicLinks/itemTopicLink.d';
import { fetchTopicHtml } from './forumSheet.service';
import { getAllCustomShops } from './itemShop.service';
import { FORUM_ORIGIN, SHOPS, type IShopDef } from './itemImport.service';
import { ItemInputError } from '../lib/itemCatalog';

/** O fórum Mercado, onde ficam os tópicos das lojas. */
export const MERCADO_PATH = 'f8-mercado';

export interface IMercadoTopic {
  /** "t442". */
  id: string;
  /** "t442-loja-arcana": o que vem depois da barra no endereço. */
  slug: string;
  title: string;
}

const decodeEntities = (text: string): string =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Os tópicos listados na página do Mercado. Pura: HTML entra, tópicos saem.
 * Lê só os links de título da lista (`class="topictitle…"`), não o bloco
 * "Últimos assuntos" nem o "última mensagem" (`#mensagem`), e junta os
 * repetidos pelo número.
 */
export function parseMercadoTopics(html: string): IMercadoTopic[] {
  const found = new Map<string, IMercadoTopic>();
  for (const m of html.matchAll(/<a\s([^>]*)>([^<]+)<\/a>/gi)) {
    const attrs = m[1];
    if (!/class="[^"]*\btopictitle/.test(attrs)) continue;
    const href = attrs.match(/href="\/(t(\d+)[^"#?]*)"/);
    const title = decodeEntities(m[2]);
    if (!href || !title) continue;
    const id = `t${href[2]}`;
    if (found.has(id)) continue;
    // `t316p75-aventura` é a página 76 do tópico: o endereço é `t316-aventura`.
    found.set(id, { id, slug: href[1].replace(/^(t\d+)p\d+/, '$1'), title });
  }
  return [...found.values()];
}

export async function fetchMercadoTopics(): Promise<IMercadoTopic[]> {
  return parseMercadoTopics(
    await fetchTopicHtml(`${FORUM_ORIGIN}/${MERCADO_PATH}`)
  );
}

/** Aceita só o que parece o fim do endereço de um tópico. */
export const isTopicSlug = (value: string): boolean =>
  /^t\d+(-[a-z0-9-]*)?$/.test(value);

/**
 * As seções que a importação lê: as fixas e as criadas pela staff que têm
 * tópico ligado, cada uma com o link que vale hoje (o ligado, ou o padrão).
 */
export async function getImportShops(): Promise<IShopDef[]> {
  const [links, custom] = await Promise.all([
    ItemTopicLinkModel.find().lean<IItemTopicLinkDoc[]>(),
    getAllCustomShops(),
  ]);
  const linked = new Map(links.map((l) => [l.shop, l.slug]));
  const fixed = SHOPS.map((s) => ({ ...s, slug: linked.get(s.id) ?? s.slug }));
  const extra = custom
    .filter((c) => linked.has(c.key))
    .map((c): IShopDef => ({
      id: c.key,
      slug: linked.get(c.key) as string,
      title: c.label,
      format: 'v2',
    }));
  return [...fixed, ...extra];
}

/** Aponta uma seção para o tópico de hoje. */
export async function linkShopTopic(shop: string, slug: string): Promise<void> {
  if (!isTopicSlug(slug)) {
    throw new ItemInputError('Esse não é o endereço de um tópico do fórum.');
  }
  const known =
    SHOPS.some((s) => s.id === shop) ||
    (await getAllCustomShops()).some((c) => c.key === shop);
  if (!known) throw new ItemInputError('Seção desconhecida.');
  await ItemTopicLinkModel.updateOne(
    { shop },
    { $set: { slug } },
    { upsert: true }
  );
}
