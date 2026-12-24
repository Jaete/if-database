/**
 * Card deck persistence against the REAL database, only for two made-up account
 * ids whose decks are deleted before and after. Run with
 * `npm run test:cardgame:db`; without ALLOW_DB_TESTS=1 it refuses.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import CardDeckModel from '../db/cardDecks/cardDecks';
import { DECK } from '../lib/cardGame/cards/placeholder';
import { connectDB } from '../lib/db';
import { getAccountDeck, saveAccountDeck } from '../services/cardDeck.service';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  console.log(`ok - ${name}`);
};

const mine = new Types.ObjectId();
const theirs = new Types.ObjectId();
const cleanup = () =>
  CardDeckModel.deleteMany({ userId: { $in: [mine, theirs] } });

const main = async () => {
  await connectDB();
  await CardDeckModel.init();
  await cleanup();
  try {
    await test('the house deck is the default', async () => {
      const result = await getAccountDeck(mine);
      assert.equal(result.saved, false);
      assert.deepEqual(result.deck, DECK);
    });

    await test('a draft is stored once per account', async () => {
      const draft = [{ cardId: 'draugr', count: 2 }];
      assert.ok((await saveAccountDeck(mine, draft, String(mine))).ok);
      assert.ok((await saveAccountDeck(mine, draft, String(mine))).ok);
      assert.equal(await CardDeckModel.countDocuments({ userId: mine }), 1);
      const result = await getAccountDeck(mine);
      assert.equal(result.saved, true);
      assert.deepEqual(result.deck, draft);
      assert.equal((await getAccountDeck(theirs)).saved, false);
    });

    await test('an illegal deck writes nothing', async () => {
      const result = await saveAccountDeck(
        mine,
        [{ cardId: 'draugr', count: 5 }],
        String(mine)
      );
      assert.equal(result.ok, false);
      assert.deepEqual((await getAccountDeck(mine)).deck, [
        { cardId: 'draugr', count: 2 },
      ]);
    });
    await test('a deck loaded by another account is refused', async () => {
      for (const owner of [String(mine), undefined]) {
        const result = await saveAccountDeck(theirs, [], owner);
        assert.equal(result.ok, false);
        assert.equal(!result.ok && result.issues[0].code, 'otherAccount');
      }
      assert.equal(await CardDeckModel.countDocuments({ userId: theirs }), 0);
      assert.equal((await getAccountDeck(theirs)).owner, String(theirs));
    });

    await test('cards gone from the catalogue are counted', async () => {
      await CardDeckModel.updateOne(
        { userId: mine },
        {
          $set: {
            cards: [
              { cardId: 'draugr', count: 2 },
              { cardId: 'carta-que-saiu', count: 3 },
            ],
          },
        }
      );
      const result = await getAccountDeck(mine);
      assert.equal(result.dropped, 3);
      assert.deepEqual(result.deck, [{ cardId: 'draugr', count: 2 }]);
    });
  } finally {
    await cleanup();
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
