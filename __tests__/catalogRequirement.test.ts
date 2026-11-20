/**
 * Pré-requisito nos itens das listas da classe: `npm run test:catalogs`.
 * Puro, sem banco. Os textos são os reais do berserker, do monge e do dançarino.
 */
import assert from 'node:assert/strict';
import {
  cleanTreeName,
  splitCatalogItem as split,
  type ICatalogItemLike,
} from '../lib/requirementHeader';

const splitCatalogItem = (item: ICatalogItemLike, names?: string[]) =>
  split<ICatalogItemLike>(item, names);

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

console.log('\nRequisito dos itens de lista');

test('cabeçalho "Pré-requisitos:" vira requirement e sai da descrição', () => {
  const r = splitCatalogItem({
    name: 'Golpe Aleijante',
    description:
      'Pré-requisitos: Berserker 8, poder de fúria Golpe Poderoso\nO golpe aleija.',
  });
  assert.equal(
    r.item.requirement,
    'Berserker 8, poder de fúria Golpe Poderoso'
  );
  assert.equal(r.item.description, 'O golpe aleija.');
  assert.equal(r.change?.headerRemoved, true);
});

test('travessão = sem requisito: cabeçalho sai, requirement fica vazio', () => {
  const r = splitCatalogItem({
    name: 'Atleta',
    description: 'Pré-requisitos: —\nBônus em Acrobacia.',
  });
  assert.equal(r.item.requirement, undefined);
  assert.equal(r.item.description, 'Bônus em Acrobacia.');
  assert.ok(r.change);
});

test('valor vazio não muda nada e vai para "fora do padrão"', () => {
  const item = { name: 'Passo', description: 'Pré-requisito:\nTexto.' };
  const r = splitCatalogItem(item);
  assert.equal(r.change, undefined);
  assert.equal(r.item, item);
  assert.ok(r.leftover);
});

test('requisito no fim do texto (atirador) fica fora do padrão', () => {
  const r = splitCatalogItem({
    name: 'Freio de Boca',
    description: 'Reduz recuo.\nPré-requisito: 9º nível.',
  });
  assert.equal(r.change, undefined);
  assert.ok(r.leftover);
});

test('requirement já gravado e diferente é pulado', () => {
  const item = {
    name: 'X',
    requirement: 'Berserker 2',
    description: 'Pré-requisito: Berserker 8\nTexto.',
  };
  const r = splitCatalogItem(item);
  assert.ok(r.skipped);
  assert.equal(r.change, undefined);
  assert.equal(r.item.description, item.description);
});

test('requirement igual ao gravado: só tira o cabeçalho', () => {
  const r = splitCatalogItem({
    name: 'X',
    requirement: 'Berserker 8',
    description: 'Pré-requisito: Berserker 8\nTexto.',
  });
  assert.equal(r.skipped, undefined);
  assert.equal(r.item.description, 'Texto.');
});

test('idempotente: a segunda passada não casa nada', () => {
  const first = splitCatalogItem({
    name: '└– Precisão Letal',
    description: 'Pré-requisito: Berserker 8\nTexto.',
  });
  const second = splitCatalogItem(first.item);
  assert.equal(second.change, undefined);
  assert.equal(second.leftover, undefined);
  assert.deepEqual(second.item, first.item);
});

test('limpa o prefixo de árvore e não toca nome que começa com "-"', () => {
  assert.equal(cleanTreeName('└- Mordida Sangrenta'), 'Mordida Sangrenta');
  assert.equal(cleanTreeName('└-- Mordida Devoradora'), 'Mordida Devoradora');
  assert.equal(cleanTreeName('└– Totem da Fera'), 'Totem da Fera');
  assert.equal(cleanTreeName('└–– Precisão Mortal'), 'Precisão Mortal');
  assert.equal(cleanTreeName('- Nome Estranho'), '- Nome Estranho');
  assert.equal(cleanTreeName('Mordida Animal'), 'Mordida Animal');
  const r = splitCatalogItem({
    name: '└–– Precisão Mortal',
    description: 'Texto.',
  });
  assert.equal(r.item.name, 'Precisão Mortal');
  assert.equal(r.change?.cleanedName, true);
  assert.equal(r.change?.headerRemoved, false);
});

test('técnicas blitz: "– Requisito: X – texto"', () => {
  const r = splitCatalogItem({
    name: 'Rajada',
    description: '– Requisito: Monge 6 – Avance em um borrão fantasmagórico.',
  });
  assert.equal(r.item.requirement, 'Monge 6');
  assert.equal(r.item.description, 'Avance em um borrão fantasmagórico.');
  const quoted = splitCatalogItem({
    name: 'Y',
    description:
      '– Requisito: característica “Relâmpago Engraxado” – Amplifique seus instintos.',
  });
  assert.equal(quoted.item.requirement, 'característica “Relâmpago Engraxado”');
});

test('fúria do monge: "— X — texto" com número ou nome conhecido', () => {
  const names = ['Postura Precisa', 'Postura Serena'];
  const a = splitCatalogItem(
    {
      name: 'Precisão Afiada',
      description:
        '— Berserker 8, Postura Precisa — Enquanto estiver na postura.',
    },
    names
  );
  assert.equal(a.item.requirement, 'Berserker 8, Postura Precisa');
  assert.equal(a.item.description, 'Enquanto estiver na postura.');
  const b = splitCatalogItem(
    {
      name: 'Calma',
      description: '— Postura Serena — Enquanto estiver na postura.',
    },
    names
  );
  assert.equal(b.item.requirement, 'Postura Serena');
});

test('"— frase —" sem número nem nome conhecido não é requisito', () => {
  const item = {
    name: 'Z',
    description: '— e então, sem aviso — o golpe acerta.',
  };
  const r = splitCatalogItem(item, ['Postura Precisa']);
  assert.equal(r.change, undefined);
  assert.equal(r.item, item);
});

test('prosa sobre pré-requisitos (bardo, espadachim) não vira requisito', () => {
  for (const description of [
    'Ele deve atender aos pré-requisitos do talento escolhido.',
    'O espadachim ignora os pré-requisitos de nível ao usar esta técnica.',
  ]) {
    const item = { name: 'Prosa', description };
    const r = splitCatalogItem(item);
    assert.equal(r.change, undefined);
    assert.equal(r.leftover, undefined);
  }
});

test('requirement gravado diferente: pula o item mas ainda limpa o prefixo do nome', () => {
  const item = {
    name: '└- Golpe',
    description: 'Pré-requisitos: Berserker 8\nTexto.',
    requirement: 'Berserker 4',
  };
  const r = splitCatalogItem(item);
  assert.ok(r.skipped);
  assert.equal(r.item.name, 'Golpe');
  assert.equal(r.item.requirement, 'Berserker 4');
  assert.equal(r.item.description, item.description);
  assert.equal(r.change?.headerRemoved, false);
  // Sem prefixo no nome: nada muda.
  const same = splitCatalogItem({ ...item, name: 'Golpe' });
  assert.ok(same.skipped);
  assert.equal(same.change, undefined);
});

console.log(`\n${passed} passou`);
