# Taverna: card game v1 (approved by the user on 2026-12-24)

Layout reference (approved): `mesa.html` in this folder (artifact LjPxnnEHd3vpyC9CeGypSn). Its toy engine and drawn SVG art are NOT the reference for rules or art: rules are below, card art comes from the bestiary. The "Momentos" bar is mock-only. Screens the mock lacks (mulligan, discard down to 7, draw result) follow the same diegetic language. Desktop only. UI in pt-BR, identifiers/comments in English. All rules and cards are placeholders: the user will bring the real ones, so they live in DATA.

## Rules (IRules)

- 20 life; 40-card deck, same list for both: 16 resources, 18 creatures, 6 spells.
- Opening hand 7, max 7; one free mulligan; who starts is drawn from the seed; starter doesn't draw on turn 1.
- Resource "Veio de Mana" (colourless), 1 per turn, payment automatic. Max 7 creatures per side (extra tokens don't enter).
- Turn: start (untap, draw, automatic) / main (resource, creatures, spells) / optional combat, once / second main / end (discard to 7, clear damage and temporary buffs).
- Combat: summoning sickness unless Ímpeto; attacking taps unless Vigília; attacks always target the player; max 1 blocker per attacker, untapped only; simultaneous damage.
- Keywords: Ímpeto, Voo (only Voo blocks Voo), Vigília, Atropelar (trample: excess damage goes to the player).
- Spells only on your own turn outside combat, resolve immediately (no stack/instants in v1).
- End: life <= 0, drawing from an empty deck (loses), or concede. Both at 0 = draw.
- Opponent: "o Encapuzado" (bot).

## Extension points (leave room, don't build)

Instants/stack: the effect `queue` becomes a stack + `awaiting: 'priority'`. Colours: `cost` is already a map. Multiple blockers: `blocks` stores a list per attacker. Equipment/enchantments: new `type` + modifier layer in `stats.ts`.

## Engine: `lib/cardGame/`

Pure TypeScript: no React/DOM/Date/Math.random; relative imports only.
Files: types.ts, rules.ts, rng.ts (mulberry32, state kept inside the match), cards/placeholder.ts (cards + deck), cards/validate.ts, effects.ts (one handler per effect kind), triggers.ts, stats.ts, combat.ts, engine.ts (createMatch, applyAction), legal.ts, view.ts, logText.ts (event -> pt-BR), bot.ts, controller.ts.

```ts
type TPlayerId = 'p1' | 'p2';
interface ICardDef {
  id: string; name: string; type: 'resource' | 'creature' | 'spell';
  cost: Partial<Record<TResource, number>>;   // v1: { generic: n }
  attack?: number; health?: number; keywords?: TKeyword[];
  onCast?: IEffect[];
  triggers?: { on: 'enter' | 'death' | 'attack'; effects: IEffect[] }[];
  flavor?: string;
  art?: { monsterSlug: string; variant: 'image' | 'icon' } | { glyph: string };
}
type IEffect =
  | { kind: 'damage' | 'heal'; amount: number; target: TTarget }
  | { kind: 'draw'; amount: number; target: TTarget }
  | { kind: 'destroy'; target: TTarget }
  | { kind: 'buff'; attack: number; health: number; keywords?: TKeyword[]; until: 'endOfTurn' | 'permanent'; target: TTarget }
  | { kind: 'summon'; cardId: string; amount: number };
type TTarget = 'chosenCreature' | 'chosenEnemyCreature' | 'chosenAny' | 'self' | 'you' | 'opponent';
type TAction = { player: TPlayerId } & (
  | { type: 'mulligan' } | { type: 'keepHand' }
  | { type: 'playResource'; iid: string }
  | { type: 'castCard'; iid: string; target?: TTargetRef }
  | { type: 'declareAttackers'; iids: string[] }
  | { type: 'declareBlockers'; blocks: Record<string, string[]> }
  | { type: 'endTurn' } | { type: 'discard'; iids: string[] } | { type: 'concede' });

applyAction(ctx: { cards; rules }, state, action)
  => { ok: true; state; frames: { event; state }[] } | { ok: false; reason: TReason }
```

- State is JSON-serialisable, holds only defId + instances, and `awaiting: { player, kind }` with kind `mulligan | main | blockers | discard | over`. Input state is never mutated.
- v1 targets: only onCast asks for a chosen target (at most 1). Triggers use self/you/opponent; validate.ts rejects others.
- Each event carries the state snapshot right after it (UI never recomputes rules); `recordFrames: false` disables snapshots in simulations.
- Events: matchStarted, turnStarted, cardDrawn, resourcePlayed, cardCast, creatureEntered, attackersDeclared, blockersDeclared, damageDealt, healed, buffed, creatureDied, cardDiscarded, turnEnded, matchEnded. Damage/heal carry source, target, before/after.
- legal.ts is the single source of what's allowed and why not (engine, bot and UI use it); gives possible attackers/blocks without enumerating combinations.
- view.ts: viewFor(state, player) hides the other hand and both deck orders.
- Effect queue has a length limit with a clear error (infinite chains).

## Bot (`chooseAction(view)`): sees only its view, one action at a time, deterministic

Keep hand with 2-5 resources else mulligan; play resource; if guaranteed damage wins, all-in; remove biggest threat and play the most expensive castable card; attack with those that survive or trade well, keeping defence if it could die next turn; block not to die, then favourable trades.

## Controller (`controller.ts`, no React, injected clock)

subscribe / getSnapshot / dispatch / skip / rematch / dispose. Plays frames over time, locks input while animating, triggers the bot exactly once. UI uses useSyncExternalStore (StrictMode-safe).

## Cards

Creatures (cost, atk/hp), slug for art (variant image unless noted):
2x: Esqueleto 1, 1/1, on death 1 damage to opponent (esqueleto); Caranguejo Cascalho 2, 1/4 (caranguejo-cascalho); Zangão Soldado 2, 2/1 Voo (zangao-soldado); Salamancer 2, 2/2 Ímpeto (salamancerFogo); Espírito Trapaceiro 3, 2/2 enter: draw 1 (espirito-trapaceiro); Goblin Carniceiro 3, 3/3 (goblinCarniceiro); Lobo-miragem 4, 4/3 Ímpeto (lobo-miragem).
1x: Draugr 4, 3/5 Vigília (draugr); Lorde Goblin 5, 4/4 enter: summon 2 Goblin 1/1 tokens (lordeGoblin; token art: goblin, variant icon); Colosso de Pedra 6, 6/6 Atropelar (colossoDePedra); Wyvern Executor 6, 5/4 Voo (wyvern-executor).
Spells (1x, glyph art): Centelha Rúnica 1, 2 damage any target; Gole de Hidromel 2, heal 4; Bravura de Taverna 2, +2/+2 and Atropelar until end of turn; Lança de Brasa 3, 4 damage to a creature; Boato de Balcão 3, draw 2; Exílio nas Brumas 4, destroy a creature.
Resource: Veio de Mana x16.

## Route and data

- `app/(app)/taverna/page.tsx`, server component, force-dynamic, metadata; login via AuthGate. No DB writes.
- New `getMonsterArt(slugs)` in services/monster.service.ts with `.select('slug image icon').lean()`, in try/catch (no DB: fallback art). Validate URLs with isImageUrl (lib/imageUrl.ts). next/image with card-sized `sizes` + onError fallback (check node_modules/next/dist/docs on images and remote hosts 2img.net, i.imgur.com).
- Nav: item "Taverna" in the existing "Mundo" group (lib/navEntries.ts); don't add a HomePlateKey/group.
- Seed is created on the "Jogar" click (crypto.getRandomValues), never during render. Reload loses the match (ok).

## Components (flat folders, CSS handles with unique prefixes)

- components/GameCard/ (molecule, gameCard\*): face, back, states.
- components/CardGame/ (organism, cardGame\*) with useCardGame.ts over the controller; subfolders Lobby, Mulligan, MatchEnd, Table, Seat, Hand, Battlefield, ResourceRow, TurnControls, CardPeek, MatchLog.
- styles/components/gameCard.scss and cardGame.scss. Do NOT add tokens in styles/config (breaks Turbopack cache): define scene material colours as local Sass variables / CSS custom properties in these files.
- Click card then target; drag as in the mock; Esc cancels (useEscapeLayer); buttons for everything; ConfirmModal for conceding; prefers-reduced-motion; sounds via lib/sheetSounds.ts (armSounds on "Jogar"). The nav button is fixed top-left (44px, z-index 500).

## Tests

`npm run test:cardgame` (plain `npx tsx __tests__/x.test.ts`, node:assert/strict, no DB): cardGameEngine (every rule, keyword, effect, refusal, end), cardGameCards (unique ids, deck 40, valid effects/targets), cardGameBot (never illegal; unaffected by hidden info), cardGameSim (500 bot matches all end, no card lost/duplicated, input not mutated, same seed => same result; aim 8-14 rounds, starter wins 40-60%), cardGameController (fake clock). Plus `npm run type-check` and `npm run lint`.

## Don't touch

.forum-frontend/, styles/config/, db/ schemas, the dev server, .next/, the user's untracked files.
