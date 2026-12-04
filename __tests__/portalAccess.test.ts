/**
 * Quem edita o portal. Puro: `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import {
  canEditPortal,
  canEditPortalWith,
  isPortalOwner,
  portalOwnerNames,
} from '../lib/portalAccess';

let failed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  const saved = process.env.PORTAL_OWNERS;
  try {
    delete process.env.PORTAL_OWNERS;
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  } finally {
    if (saved === undefined) delete process.env.PORTAL_OWNERS;
    else process.env.PORTAL_OWNERS = saved;
  }
};

async function main() {
  await test('jaete e Nocturne admin são donos', () => {
    assert.equal(isPortalOwner({ username: 'jaete', role: 'admin' }), true);
    assert.equal(isPortalOwner({ username: 'Nocturne', role: 'admin' }), true);
  });

  await test('outro admin não é dono', () => {
    assert.equal(isPortalOwner({ username: 'outro', role: 'admin' }), false);
  });

  await test('nome com outra caixa nega', () => {
    assert.equal(isPortalOwner({ username: 'nocturne', role: 'admin' }), false);
  });

  await test('dono sem papel de staff nega', () => {
    assert.equal(isPortalOwner({ username: 'jaete', role: 'viewer' }), false);
  });

  await test('sem sessão nega', async () => {
    assert.equal(isPortalOwner(null), false);
    assert.equal(canEditPortalWith(undefined, ['x']), false);
    assert.equal(await canEditPortal(null), false);
  });

  await test('variável vazia nega todos', () => {
    process.env.PORTAL_OWNERS = '';
    assert.deepEqual(portalOwnerNames(), []);
    assert.equal(isPortalOwner({ username: 'jaete', role: 'admin' }), false);
  });

  await test('variável customizada vale no lugar do padrão', () => {
    process.env.PORTAL_OWNERS = ' ana , bia ';
    assert.equal(isPortalOwner({ username: 'ana', role: 'editor' }), true);
    assert.equal(isPortalOwner({ username: 'jaete', role: 'admin' }), false);
  });

  await test('editor adicional edita, mas não é dono', () => {
    const session = { username: 'ana', role: 'viewer' };
    assert.equal(canEditPortalWith(session, []), false);
    assert.equal(canEditPortalWith(session, ['ana']), true);
    assert.equal(isPortalOwner(session), false);
    assert.equal(canEditPortalWith(session, ['Ana']), false);
  });

  await test('dono edita sem estar na lista', () => {
    assert.equal(
      canEditPortalWith({ username: 'jaete', role: 'admin' }, []),
      true
    );
  });

  if (failed > 0) {
    console.error(`\n${failed} falha(s)`);
    process.exit(1);
  }
}

main();
