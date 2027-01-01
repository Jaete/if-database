/**
 * Parser of the divine domain catalog.
 *
 * Run with: npx tsx __tests__/domainCatalogDoc.test.ts
 *
 * The fixture is made up: the narrator's text does not go into the repository.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parseDomainCatalog } from '../services/domainCatalogDoc.service';

let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(error instanceof Error ? error.message : error);
  }
}

const source = readFileSync(
  path.join(__dirname, 'fixtures/domains/catalog.md'),
  'utf8'
);
const catalog = parseDomainCatalog(source);
const [ar, sombra] = catalog.domains;

test('reads a domain with its powers and spells', () => {
  assert.equal(ar.domain.slug, 'ar');
  assert.equal(ar.domain.group, 'Elementais');
  assert.equal(ar.domain.description, 'Descrição inventada do ar.');
  assert.deepEqual(
    ar.domain.powers?.map((p) => [p.level, p.name]),
    [
      [1, 'Primeiro Poder'],
      [9, 'Segundo Poder'],
    ]
  );
  assert.equal(
    ar.domain.powers?.[1].text,
    'Gaste 2 pontos de Fé. Texto inventado.'
  );
  assert.deepEqual(ar.domain.grantedSpells?.[1], {
    name: 'Magia Dois, Maior',
    level: 2,
  });
  assert.deepEqual(ar.warnings, []);
});

test('resolves an alias and reports what is missing', () => {
  assert.equal(sombra.writtenName, 'Sombra');
  assert.equal(sombra.domain.name, 'Sombras');
  assert.equal(sombra.warnings.length, 1);
  assert.match(sombra.warnings[0], /nível 9.*círculo/);
});

test('nothing from the private appendix is read', () => {
  assert.equal(catalog.domains.length, 2);
  assert.deepEqual(catalog.unknown, []);
  assert.doesNotMatch(JSON.stringify(catalog), /Nota interna|Terra/);
});

test('a document without the appendix marker is refused', () => {
  assert.throws(() => parseDomainCatalog(source.split('# Apêndice')[0]));
});

if (failed) process.exit(1);
