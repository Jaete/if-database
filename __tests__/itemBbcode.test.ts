/**
 * Testes do parser de BBCode (`lib/itemBbcode.ts`) e da integração com
 * `buildCsvPlan`. Roda com `npm run test:item-bbcode`.
 */
import assert from 'node:assert/strict';
import {
  bbcodeTableToCsv,
  bbcodeTableToGrid,
  parseBbcode,
  stripBbcodeTags,
} from '../lib/itemBbcode';
import { buildCsvPlan } from '../services/itemCsvImport.service';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const EXAMPLE = `[center][size=22][b]EQUIPAMENTOS DE EXPLORAÇÃO[/b][/size]

[img]LINK_DA_CAPA[/img][/center]

Equipamentos destinados a auxiliar aventureiros na exploração de ruínas, cavernas, florestas e outras regiões de difícil acesso.

[table border="1"]
[tr][td][b]Imagem[/b][/td][td][b]Nome[/b][/td][td][b]Peso[/b][/td][td][b]Utilidade[/b][/td][td][b]Valor[/b][/td][td][b]Disponibilidade[/b][/td][/tr]
[tr][td][img(80px,80px)]LINK_01[/img][/td][td]Corda de Cânhamo (15 m)[/td][td]2 kg[/td][td]Escalada, amarração e travessias.[/td][td]15 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_02[/img][/td][td]Gancho de Escalada[/td][td]1 kg[/td][td]Fixação de cordas em superfícies adequadas.[/td][td]20 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_03[/img][/td][td]Kit de Escalada[/td][td]2,5 kg[/td][td]Cintos, presilhas e estacas de segurança. Não inclui corda.[/td][td]60 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_04[/img][/td][td]Tocha[/td][td]0,5 kg[/td][td]Iluminação por até 1 hora.[/td][td]3 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_05[/img][/td][td]Lanterna a Óleo[/td][td]1 kg[/td][td]Iluminação por até 6 horas por abastecimento.[/td][td]25 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_06[/img][/td][td]Óleo para Lanterna (250 ml)[/td][td]0,3 kg[/td][td]Um abastecimento de lanterna.[/td][td]5 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_07[/img][/td][td]Pederneira[/td][td]0,1 kg[/td][td]Auxilia na produção de fogo.[/td][td]5 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_08[/img][/td][td]Bússola[/td][td]0,1 kg[/td][td]Auxilia na orientação geográfica.[/td][td]40 Gil[/td][td]Incomum[/td][/tr]
[tr][td][img(80px,80px)]LINK_09[/img][/td][td]Mapa Regional[/td][td]0,05 kg[/td][td]Consulta de informações geográficas conhecidas.[/td][td]10 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]LINK_10[/img][/td][td]Luneta[/td][td]0,5 kg[/td][td]Observação de elementos distantes.[/td][td]100 Gil[/td][td]Incomum[/td][/tr]
[/table]

[b]Regras de utilização:[/b]

[list]
[]A utilização adequada de equipamentos pode permitir ações que seriam inviáveis sem os recursos necessários.
[]Equipamentos não garantem sucesso automático em testes de perícia.
[]O narrador poderá considerar sua utilidade conforme as circunstâncias da ação.
[]Fontes de iluminação dependem de suas condições de funcionamento e das regras de visibilidade.
[]Mapas não revelam automaticamente locais secretos, criaturas ou perigos desconhecidos.
[]Bússolas e lunetas não substituem os testes necessários de orientação, exploração ou percepção.
[/list]`;

test('exemplo completo: título, descrição, tabela e regras', () => {
  const res = parseBbcode(EXAMPLE);
  assert.equal(res.error, undefined);
  assert.equal(res.title, 'EQUIPAMENTOS DE EXPLORAÇÃO');
  assert.equal(res.banner, null);
  assert.equal(
    res.description,
    'Equipamentos destinados a auxiliar aventureiros na exploração de ruínas, cavernas, florestas e outras regiões de difícil acesso.'
  );
  assert.equal(res.tables.length, 1);
  const t = res.tables[0];
  assert.deepEqual(t.headers, [
    'Imagem',
    'Nome',
    'Peso',
    'Utilidade',
    'Valor',
    'Disponibilidade',
  ]);
  assert.equal(t.rows.length, 10);
  assert.equal(t.rows[0][1].text, 'Corda de Cânhamo (15 m)');
  assert.equal(t.rows[0][2].text, '2 kg');
  assert.equal(t.rows[0][4].text, '15 Gil');
  assert.equal(t.rows[7][5].text, 'Incomum');
  assert.equal(t.rows[9][1].text, 'Luneta');

  assert.equal(res.notes.length, 6);
  assert.equal(
    res.notes[0],
    'A utilização adequada de equipamentos pode permitir ações que seriam inviáveis sem os recursos necessários.'
  );
  assert.equal(
    res.notes[5],
    'Bússolas e lunetas não substituem os testes necessários de orientação, exploração ou percepção.'
  );

  // Placeholders LINK_DA_CAPA e LINK_01..LINK_10 viram avisos (11).
  assert.equal(res.warnings.length, 11);
});

test('URLs válidas em capa e células [img(80px,80px)] são preservadas', () => {
  const raw = `[center][size=22][b]Itens Mágicos[/b][/size]
[img]https://cdn.example.com/capa.png[/img][/center]
Descrição simples.
[table]
[tr][th]Imagem[/th][th]Nome[/th][th]Valor[/th][/tr]
[tr][td][img(80px,80px)]https://cdn.example.com/a.png[/img][/td][td][b]Poção[/b] [url=https://example.com]Rara[/url][/td][td]50 Gil[/td][/tr]
[/table]
[list]
[*]Item um
[*]Item dois
[/list]`;
  const res = parseBbcode(raw);
  assert.equal(res.error, undefined);
  assert.equal(res.title, 'Itens Mágicos');
  assert.equal(res.banner, 'https://cdn.example.com/capa.png');
  assert.equal(res.description, 'Descrição simples.');
  assert.equal(res.tables[0].rows[0][0].img, 'https://cdn.example.com/a.png');
  assert.equal(res.tables[0].rows[0][0].text, '');
  assert.equal(res.tables[0].rows[0][1].text, 'Poção Rara');
  assert.deepEqual(res.notes, ['Item um', 'Item dois']);
  assert.equal(res.warnings.length, 0);

  const grid = bbcodeTableToGrid(res.tables[0]);
  assert.equal(grid[1][0], 'https://cdn.example.com/a.png');
});

test('bloqueia URLs perigosas como javascript: e data:', () => {
  const raw = `[center][img]javascript:alert(1)[/img][/center]
[table]
[tr][td]Imagem[/td][td]Nome[/td][/tr]
[tr][td][img]data:image/png;base64,abc[/img][/td][td]Teste[/td][/tr]
[/table]`;
  const res = parseBbcode(raw);
  assert.equal(res.error, undefined);
  assert.equal(res.banner, null);
  assert.equal(res.tables[0].rows[0][0].img, undefined);
  assert.equal(res.warnings.length, 2);
});

test('múltiplas tabelas e linhas irregulares', () => {
  const raw = `[table]
[tr][td]Nome[/td][td]Peso[/td][/tr]
[tr][td]A[/td][/tr]
[/table]
[table]
[tr][td]Nome[/td][td]Valor[/td][/tr]
[tr][td]B[/td][td]10 Gil[/td][/tr]
[/table]`;
  const res = parseBbcode(raw);
  assert.equal(res.error, undefined);
  assert.equal(res.tables.length, 2);
  assert.equal(res.tables[0].rows[0][1].text, '');
  assert.equal(res.tables[1].rows[0][1].text, '10 Gil');
  assert.equal(res.warnings.length, 1);
});

test('erros claros: vazio, sem tabela, só cabeçalho', () => {
  assert.ok(parseBbcode('').error);
  assert.ok(parseBbcode('sem tabela nenhuma').error);
  assert.ok(parseBbcode('[table][tr][td]Nome[/td][/tr][/table]').error);
});

test('stripBbcodeTags preserva texto interno', () => {
  assert.equal(
    stripBbcodeTags('[color=#fff][i]Texto[/i] [b]forte[/b][/color]'),
    'Texto forte'
  );
});

test('integração: bbcodeTableToCsv + buildCsvPlan cria categoria nova com banner, descrição e notas', () => {
  const raw = `[center][size=22][b]EQUIPAMENTOS DE EXPLORAÇÃO[/b][/size]
[img]https://cdn.example.com/capa.png[/img][/center]
Equipamentos para ruínas.
[table border="1"]
[tr][td][b]Imagem[/b][/td][td][b]Nome[/b][/td][td][b]Peso[/b][/td][td][b]Utilidade[/b][/td][td][b]Valor[/b][/td][td][b]Disponibilidade[/b][/td][/tr]
[tr][td][img(80px,80px)]https://cdn.example.com/corda.png[/img][/td][td]Corda de Cânhamo (15 m)[/td][td]2 kg[/td][td]Escalada; amarração.[/td][td]15 Gil[/td][td]Comum[/td][/tr]
[tr][td][img(80px,80px)]https://cdn.example.com/bussola.png[/img][/td][td]Bússola[/td][td]0,1 kg[/td][td]Orientação.[/td][td]40 Gil[/td][td]Incomum[/td][/tr]
[/table]
[b]Regras de utilização:[/b]
[list]
[]Não garante sucesso automático.
[]O narrador decide conforme a cena.
[/list]`;

  const parsed = parseBbcode(raw);
  assert.equal(parsed.error, undefined);
  const csv = bbcodeTableToCsv(parsed.tables[0]);
  const plan = buildCsvPlan(
    {
      csv,
      mode: 'many',
      existing: 'update',
      noCategoryColumn: true,
      newCategoryName: parsed.title,
      newCategoryShop: 't17',
      categoryMeta: {
        banner: parsed.banner,
        description: parsed.description,
        notes: parsed.notes,
      },
      extraWarnings: parsed.warnings,
    },
    { categories: [], items: [] }
  );

  assert.equal(plan.report.canApply, true);
  assert.equal(plan.report.totals.newCategories, 1);
  assert.equal(plan.report.totals.created, 2);
  assert.equal(plan.categoryDocs.length, 1);
  const cat = plan.categoryDocs[0];
  assert.equal(cat.name, 'EQUIPAMENTOS DE EXPLORAÇÃO');
  assert.equal(cat.shop, 't17');
  assert.equal(cat.banner, 'https://cdn.example.com/capa.png');
  assert.equal(cat.description, 'Equipamentos para ruínas.');
  assert.deepEqual(cat.notes, [
    'Não garante sucesso automático.',
    'O narrador decide conforme a cena.',
  ]);
});

console.log(`\n${passed} testes passaram.`);
