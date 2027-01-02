/**
 * The batched write of texts against the real service, one edit at a time, over
 * a class kept in memory (no database): `npx tsx __tests__/classKitBatch.test.ts`.
 */
import assert from 'node:assert/strict';
import CharacterClassModel from '../db/classes/classes';
import { batchKitEdits, type IBatchStored } from '../lib/classKitEdits/batch';
import { classFields, publishedKit } from '../lib/classPublish';
import { saveClassKitEdit } from '../services/classKitEdits.service';
import { bordado } from './helpers/testKit';

type TDoc = IBatchStored & Record<string, unknown>;

/** `$set` and `$unset` as the database applies them, dotted paths included. */
function write(
  doc: TDoc,
  set: Record<string, unknown>,
  unset: Record<string, ''>
) {
  const walk = (path: string) => {
    const keys = path.split('.');
    const last = keys.pop()!;
    let node: Record<string, unknown> = doc;
    for (const key of keys) {
      node[key] ??= {};
      node = node[key] as Record<string, unknown>;
    }
    return { node, last };
  };
  for (const [path, value] of Object.entries(set)) {
    const { node, last } = walk(path);
    node[last] = structuredClone(value);
  }
  for (const path of Object.keys(unset)) {
    const { node, last } = walk(path);
    delete node[last];
  }
}

const timeless = (doc: TDoc) => ({
  ...doc,
  kitEdits: doc.kitEdits?.map((e) => ({ ...e, at: null })),
});

async function main() {
  const kit = publishedKit(bordado('bordadeiro', 'Bordadeiro'));
  const initial = {
    _id: 'x',
    slug: 'bordadeiro',
    edition: 2,
    ...structuredClone(classFields(kit)),
    kit,
  } as unknown as TDoc;
  const requests = [
    { target: 'class', field: 'presentation', value: 'Um.\n\n\n**Dois**.' },
    { target: 'class', field: 'identity', value: 'outra coisa. E mais.' },
    { target: 'class', field: 'rules', value: '## R\n\n- um\n- dois' },
    { target: 'power:ponto', field: 'summary', value: 'Curto.' },
    { target: 'power:ponto', field: 'description', value: 'Novo.' },
    // Says what already stands: saves nothing.
    { target: 'power:ponto', field: 'summary', value: 'Curto.' },
    // Back to the document: drops the edit.
    { target: 'class', field: 'presentation', value: 'Apresentação.\n\nMais.' },
    { target: 'archetype:tecelao', field: 'description', value: 'A.\n\nB.' },
    { target: 'class', field: 'shortDescription', value: 'Resumo.' },
    { target: 'class', field: 'shortDescription', value: '' },
  ];

  const serial = structuredClone(initial);
  const model = CharacterClassModel as unknown as Record<string, unknown>;
  model.findOne = () => ({
    select() {
      return this;
    },
    lean: async () => structuredClone(serial),
  });
  model.updateOne = async (
    _filter: unknown,
    update: { $set: Record<string, unknown>; $unset?: Record<string, ''> }
  ) => {
    write(serial, update.$set, update.$unset ?? {});
    return { matchedCount: 1 };
  };
  for (const { value, ...key } of requests) {
    await saveClassKitEdit(
      'bordadeiro',
      { action: 'set', ...key, value },
      'teste'
    );
  }

  const batched = structuredClone(initial);
  const result = batchKitEdits(initial, requests, 'teste');
  assert.deepEqual(result.failed, []);
  assert.equal(result.saved.length, requests.length - 1);
  write(batched, result.write!.set, result.write!.unset);
  assert.deepEqual(timeless(batched), timeless(serial));
  assert.equal(batched.kitRev, requests.length - 1);

  // A second run over the result writes nothing.
  const again = batchKitEdits(batched, requests.slice(1, 6), 'teste');
  assert.equal(again.write, null);

  // What is not a text stays on the screen.
  const refused = batchKitEdits(
    initial,
    [{ target: 'class', field: 'name', value: 'Outro' }],
    'teste'
  );
  assert.equal(refused.write, null);
  assert.equal(refused.failed.length, 1);
  console.log('ok  batched write matches the service');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
