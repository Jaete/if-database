/** Derivation of the sheet alerts of the forum's bell. No database. */
import assert from 'node:assert/strict';
import {
  APPROVED_ALERT_MS,
  deriveSheetAlerts,
  type IAlertedSheet,
} from '../services/sheetAlerts.service';

const OWNER = 7;
const NOW = Date.parse('2027-01-10T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const sheet = (over: Partial<IAlertedSheet>): IAlertedSheet => ({
  _id: 'a1',
  ownerForumUserId: OWNER,
  name: 'zz-nome',
  status: 'approved',
  review: [],
  ...over,
});
const derive = (...sheets: IAlertedSheet[]) =>
  deriveSheetAlerts(sheets, OWNER, NOW);

let failed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL - ${name}`, error);
  }
}

test('recent approval warns, without notes or reviewer', () => {
  const at = ago(1000);
  const entry = { kind: 'approve', at, by: 'zz-narrador', notes: 'segredo' };
  assert.deepEqual(derive(sheet({ review: [entry] })), {
    live: true,
    alerts: [
      {
        id: `sheet:a1:sheetApproved:${at}`,
        kind: 'sheetApproved',
        title: 'zz-nome',
        sheetPath: '/embed/jogador/a1',
      },
    ],
  });
});

test('old approval and sheet without review entry say nothing', () => {
  const old = sheet({
    review: [{ kind: 'approve', at: ago(APPROVED_ALERT_MS + 1) }],
  });
  for (const s of [old, sheet({ review: undefined })]) {
    assert.deepEqual(derive(s), { live: false, alerts: [] });
  }
});

test('returned warns however old; a second return is a new alert', () => {
  const first = { kind: 'return', at: ago(APPROVED_ALERT_MS * 3) };
  const one = derive(sheet({ status: 'returned', review: [first] }));
  assert.equal(one.live, true);
  assert.equal(one.alerts[0].kind, 'sheetReturned');
  const again = derive(
    sheet({
      status: 'returned',
      review: [
        first,
        { kind: 'submit', at: ago(2000) },
        { kind: 'return', at: ago(1000) },
      ],
    })
  );
  assert.equal(again.alerts.length, 1);
  assert.notEqual(again.alerts[0].id, one.alerts[0].id);
});

test('resubmitted is live but silent; a draft is neither', () => {
  const review = [{ kind: 'return', at: ago(1000) }];
  assert.deepEqual(derive(sheet({ status: 'submitted', review })), {
    live: true,
    alerts: [],
  });
  assert.deepEqual(derive(sheet({ status: 'draft', review })), {
    live: false,
    alerts: [],
  });
});

test('a sheet without owner, or of another user, is ignored', () => {
  for (const ownerForumUserId of [null, undefined, OWNER + 1]) {
    assert.deepEqual(derive(sheet({ ownerForumUserId, status: 'returned' })), {
      live: false,
      alerts: [],
    });
  }
});

test('nameless sheet gets a fallback title', () => {
  const state = derive(sheet({ status: 'returned', name: '' }));
  assert.equal(state.alerts[0].title, 'Personagem sem nome');
});

if (failed) process.exit(1);
