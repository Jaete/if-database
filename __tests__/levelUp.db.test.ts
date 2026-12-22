/**
 * Subida de nível contra o banco REAL, só em fichas temporárias (slug
 * `zz-test-*`). Roda com `ALLOW_DB_TESTS=1 npm run test:levelup:db`: sem a
 * variável, recusa. As fichas são apagadas antes e depois, e também em
 * SIGINT/SIGTERM. Usa classes que ninguém tem (`playerCount` 0), e nunca toca
 * nas fichas de verdade.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import type { Types } from 'mongoose';
import type { ITalent } from '../db/classes/class.d';
import { connectDB } from '../lib/db';
import type { ILevelPlan, ISealChoices } from '../lib/levelUp';
import { featureKey } from '../db/l10n/classes';
import { earnedLevel } from '../lib/xp';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

type Doc = Record<string, unknown> & {
  level: number;
  proficiencyBonus?: number;
  experience: { current: number };
  combat: { hp: { value: number } };
  featureChoices?: { level: number; name: string }[];
  playerSpellcasting?: { spellRefs?: { spellId: string }[] };
  levelLocks?: { level: number; status: string }[];
};

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const OWNER = 987654321;
const admin = {
  username: 'admin-teste',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};
const owner = {
  username: 'dono-teste',
  forumUserId: OWNER,
  isStaff: false,
  isOwner: true,
};
const stranger = {
  username: 'outro',
  forumUserId: 2,
  isStaff: false,
  isOwner: false,
};

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Roll } = await import('../db/playerProgress/hpRolls');
  const svc = await import('../services/levelUp.service');
  const { parseHitDie } = await import('../lib/levelUp');

  const cleanup = async () => {
    const ps = await Player.find({ slug: /^zz-test-/ })
      .select('_id')
      .lean();
    for (const p of ps) {
      await Event.deleteMany({ playerId: p._id });
      await Roll.deleteMany({ playerId: p._id });
    }
    await Player.deleteMany({ slug: /^zz-test-/ });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => {
      void cleanup().finally(() => process.exit(130));
    });
  }
  await cleanup();

  const stats = (v: number) => ({
    base: v,
    raceBonus: 0,
    classBonus: 0,
    total: v,
    modifier: Math.floor((v - 10) / 2),
  });
  const create = async (
    classId: unknown,
    level: number,
    extra: Record<string, unknown> = {}
  ) => {
    const p = (await Player.create({
      slug: `zz-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Temporário',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      classId: String(classId),
      level,
      experience: { current: 0, nextLevel: 0 },
      proficiencyBonus: 2,
      combat: { hp: { value: 40, formula: '' }, ac: { value: 15 } },
      playerStats: {
        str: stats(12),
        dex: stats(12),
        con: stats(14),
        int: stats(12),
        wis: stats(12),
        cha: stats(12),
      },
      ownerForumUserId: OWNER,
      ownerUsername: 'dono-teste',
      talents: [],
      archetype: { features: [] },
      ...extra,
    })) as unknown as { _id: Types.ObjectId };
    return String(p._id);
  };
  const fresh = (id: string) =>
    Player.findById(id)
      .lean<Doc>()
      .then((d) => d!);
  const reject = (fn: () => Promise<unknown>, status: number, label: string) =>
    assert.rejects(fn, (e: { status?: number }) => e.status === status, label);

  /** Escolhas válidas para um plano, sem ligar para o que significam. */
  /**
   * `full` também responde o ramo "arquétipo ou talento" e as listas da
   * classe; sem ele, os testes que provam a recusa dessas escolhas as omitem.
   */
  const auto = (
    plan: ILevelPlan,
    hp?: ISealChoices['hp'],
    full = false
  ): ISealChoices => {
    const arch = plan.archetype;
    const slug = arch?.pickSlug ? arch.archetypes[0]?.slug : arch?.currentSlug;
    const pool = (
      arch?.archetypes.find((a) => a.slug === slug)?.features ?? []
    ).filter((f) => !arch?.taken.includes(f.name));
    const classTalents = plan.talentOptions.filter(
      (t) => t.scope === 'class' && t.ok
    );
    const spellIds = plan.spells.options
      .slice(0, plan.spells.need)
      .map((o) => o.id);
    const attr = (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).find(
      (k) => plan.attributes[k].total <= 18
    )!;
    const archetypeFeatures = arch
      ? pool
          .slice(0, Math.min(arch.featureSlots, pool.length))
          .map((f) => f.name)
      : [];
    // Vaga "habilidade de arquétipo ou talento": sem arquétipo, vai pelo talento.
    const talentBranch = plan.talentOptions.find((t) => t.ok);
    const branch: ISealChoices['branch'] = !plan.branch
      ? undefined
      : plan.branch.archetype.ok && plan.branch.archetype.features[0]
        ? { use: 'archetype', feature: plan.branch.archetype.features[0].name }
        : talentBranch
          ? { use: 'talent', talentKey: talentBranch.key }
          : undefined;
    const featuresNow = new Set(
      [
        ...plan.archetypeFeaturesOwned,
        ...archetypeFeatures,
        ...(branch?.use === 'archetype' ? [branch.feature] : []),
      ].map(featureKey)
    );
    return {
      features: plan.featureChoices.map((g) => g.options[0].name),
      ...(full && branch ? { branch } : {}),
      ...(arch?.pickSlug && slug ? { archetypeSlug: slug } : {}),
      archetypeFeatures,
      // Listas da classe: `need` itens de cada uma que este selo libera.
      catalogPicks: (full ? plan.catalogPicks : [])
        .filter(
          (c) =>
            (!c.requiresArchetype ||
              c.requiresArchetype === (slug ?? plan.archetypeSlug)) &&
            (!c.requiresFeature ||
              featuresNow.has(featureKey(c.requiresFeature)))
        )
        .flatMap((c) =>
          c.options
            .filter((o) => o.ok)
            .slice(0, c.need)
            .map((o) => ({ catalog: c.slug, item: o.name }))
        ),
      classTalentKeys: classTalents.length
        ? classTalents.slice(0, plan.classTalentSlots).map((t) => t.key)
        : [],
      ...(plan.milestone
        ? { milestone: { use: 'attribute' as const, points: { [attr]: 2 } } }
        : {}),
      spellIds,
      cantripIds: plan.cantrips.options
        .slice(0, plan.cantrips.need)
        .map((o) => o.id),
      hp:
        hp ??
        (plan.hp.mode === 'manual'
          ? { mode: 'manual', manual: 1 }
          : plan.hp.roll
            ? { mode: 'roll' }
            : { mode: 'fixed' }),
    };
  };
  const give = async (id: string, amount: number) =>
    svc.grantXp(id, { amount, reason: 'teste' }, admin);

  // Classes que ninguém tem.
  const free = await Cls.find({
    $or: [{ playerCount: 0 }, { playerCount: { $exists: false } }],
  })
    .select('name levels hpPerLevel hitDie')
    .lean<
      {
        _id: Types.ObjectId;
        name: string;
        hpPerLevel?: string;
        hitDie?: string;
        levels?: {
          level: number;
          proficiencyBonus?: number;
          cantripsKnown?: number;
        }[];
      }[]
    >();
  const row = (c: (typeof free)[number], l: number) =>
    c.levels?.find((r) => r.level === l);
  console.log(`classes sem jogador: ${free.map((c) => c.name).join(', ')}`);

  // Um nível a ser selado, do zero: o personagem fica em `level - 1` com XP de sobra.
  const seed = async (classId: unknown, level: number) => {
    const id = await create(classId, level - 1);
    await give(id, 100_000);
    return id;
  };
  const sealAuto = async (id: string, actor = owner) => {
    const plan = await svc.getLevelPlan(id, actor);
    return svc.sealLevel(id, auto(plan, undefined, true), actor);
  };

  try {
    // ── 1. característica injetada ──
    await test('o selo recusa característica injetada e campo ausente (400, nunca 500)', async () => {
      const c = free.find((k) => row(k, 3))!;
      const id = await seed(c._id, 3);
      const plan = await svc.getLevelPlan(id, owner);
      const ok = auto(plan);
      await reject(
        () =>
          svc.sealLevel(
            id,
            { ...ok, features: [...ok.features, 'Poder Supremo'] },
            owner
          ),
        400,
        'extra'
      );
      await reject(
        () => svc.sealLevel(id, { ...ok, hp: { mode: 'nope' } }, owner),
        400,
        'vida inválida'
      );
      await reject(() => svc.sealLevel(id, null, owner), 400, 'nulo');
      assert.equal((await fresh(id)).level, 2, 'nada foi gravado');
    });

    // ── 2. vida manual ──
    const noDie = free.find(
      (k) => !parseHitDie(k.hpPerLevel, k.hitDie) && row(k, 2)
    );
    if (noDie) {
      await test(`vida manual (${noDie.name}): o dono só informa o ganho, limitado; o admin não`, async () => {
        const id = await seed(noDie._id, 2);
        const plan = await svc.getLevelPlan(id, owner);
        assert.equal(plan.hp.mode, 'manual');
        const withHp = (manual: number) => ({
          ...auto(plan),
          hp: { mode: 'manual' as const, manual },
        });
        await reject(
          () => svc.sealLevel(id, withHp(plan.hp.manualMax + 1), owner),
          400,
          'acima do teto'
        );
        await reject(() => svc.sealLevel(id, withHp(0), owner), 400, 'zero');
        await svc.sealLevel(id, withHp(plan.hp.manualMax), owner);
        assert.equal((await fresh(id)).combat.hp.value, 40 + plan.hp.manualMax);
        const events = await svc.getHistory(id);
        assert.ok(
          events.some((e) => e.kind === 'seal' && /informada/.test(e.reason))
        );
        const id2 = await seed(noDie._id, 2);
        await svc.sealLevel(id2, withHp(500), admin);
        assert.equal((await fresh(id2)).combat.hp.value, 540);
      });
    } else
      console.log(
        '  --  sem classe livre sem dado de vida: vida manual testada só no teste puro'
      );

    // ── 3. editar um nível mais baixo com um mais alto selado ──
    const edit = free.find((k) => {
      for (let l = 2; l < 20; l += 1) {
        const a = row(k, l),
          b = row(k, l + 1);
        if (
          a &&
          b &&
          a.proficiencyBonus !== undefined &&
          a.proficiencyBonus !== b.proficiencyBonus
        )
          return true;
      }
      return false;
    });
    await test(`editar o nível mais baixo mantém a proficiência do nível atual (${edit?.name})`, async () => {
      assert.ok(
        edit,
        'precisa de uma classe livre cuja proficiência mude entre dois níveis'
      );
      let lower = 2;
      for (let l = 2; l < 20; l += 1) {
        const a = row(edit, l),
          b = row(edit, l + 1);
        if (a && b && a.proficiencyBonus !== b.proficiencyBonus) {
          lower = l;
          break;
        }
      }
      const id = await seed(edit._id, lower);
      await sealAuto(id);
      await sealAuto(id);
      const before = await fresh(id);
      assert.equal(before.level, lower + 1);
      assert.equal(
        before.proficiencyBonus,
        row(edit, lower + 1)!.proficiencyBonus
      );
      const plan = await svc.getSealedPlan(id, lower, admin);
      await svc.editSealedLevel(
        id,
        lower,
        auto(plan, undefined, true),
        'teste de edição',
        admin
      );
      const after = await fresh(id);
      assert.equal(after.level, lower + 1, 'o nível selado não muda');
      assert.equal(
        after.proficiencyBonus,
        row(edit, lower + 1)!.proficiencyBonus,
        'proficiência do nível atual'
      );
      assert.equal(
        after.experience.current,
        before.experience.current,
        'XP intacta'
      );
    });

    // ── 4. corrida de selos ──
    await test('dois selos ao mesmo tempo: um passa, o outro é recusado', async () => {
      const c = free.find((k) => row(k, 2))!;
      const id = await seed(c._id, 2);
      const plan = await svc.getLevelPlan(id, owner);
      const choices = auto(plan);
      const out = await Promise.allSettled([
        svc.sealLevel(id, choices, owner),
        svc.sealLevel(id, choices, owner),
      ]);
      assert.equal(
        out.filter((o) => o.status === 'fulfilled').length,
        1,
        JSON.stringify(out.map((o) => o.status))
      );
      const lost = out.find(
        (o) => o.status === 'rejected'
      ) as PromiseRejectedResult;
      assert.ok(
        [409, 400].includes((lost.reason as { status?: number }).status ?? 0)
      );
      assert.equal((await fresh(id)).level, 2);
      assert.equal(
        (await fresh(id)).levelLocks!.filter((l) => l.level === 2).length,
        1
      );
    });

    await test('selo com ficha alterada no meio (updatedAt) devolve 409 e não deixa evento', async () => {
      const c = free.find((k) => row(k, 2))!;
      const id = await seed(c._id, 2);
      const plan = await svc.getLevelPlan(id, owner);
      const choices = auto(plan);
      // Uma concessão chega entre a leitura e a gravação do selo.
      const original = Player.findOneAndUpdate.bind(Player);
      let hit = false;
      (Player as unknown as { findOneAndUpdate: unknown }).findOneAndUpdate = (
        ...args: Parameters<typeof original>
      ) => ({
        lean: async () => {
          if (!hit) {
            hit = true;
            await Player.updateOne(
              { _id: id },
              { $inc: { 'experience.current': 1 } }
            );
          }
          return original(...args).lean();
        },
      });
      try {
        await reject(
          () => svc.sealLevel(id, choices, owner),
          409,
          'ficha mudou'
        );
      } finally {
        (Player as unknown as { findOneAndUpdate: unknown }).findOneAndUpdate =
          original;
      }
      assert.equal((await fresh(id)).level, 1);
      assert.ok(
        !(await svc.getHistory(id)).some((e) => e.kind === 'seal'),
        'sem evento órfão'
      );
    });

    // ── 5. truques ──
    const cantripClass = free.find((k) => {
      for (let l = 2; l <= 20; l += 1) {
        if (
          (row(k, l)?.cantripsKnown ?? 0) > (row(k, l - 1)?.cantripsKnown ?? 0)
        )
          return true;
      }
      return false;
    });
    await test(`o passo de truques aparece quando cantripsKnown cresce (${cantripClass?.name})`, async () => {
      assert.ok(
        cantripClass,
        'precisa de uma classe livre com ganho de truque'
      );
      let at = 2;
      for (let l = 2; l <= 20; l += 1) {
        if (
          (row(cantripClass, l)?.cantripsKnown ?? 0) >
          (row(cantripClass, l - 1)?.cantripsKnown ?? 0)
        ) {
          at = l;
          break;
        }
      }
      const id = await seed(cantripClass._id, at);
      const plan = await svc.getLevelPlan(id, owner);
      assert.ok(plan.cantrips.need > 0, 'need > 0');
      assert.ok(plan.cantrips.options.every((o) => o.circle === 0));
      const ok = auto(plan);
      await reject(
        () => svc.sealLevel(id, { ...ok, cantripIds: [] }, owner),
        400,
        'sem truque'
      );
      await reject(
        () => svc.sealLevel(id, { ...ok, cantripIds: ['0'.repeat(24)] }, owner),
        400,
        'truque inexistente'
      );
      await svc.sealLevel(id, ok, owner);
      const refs = (await fresh(id)).playerSpellcasting?.spellRefs ?? [];
      for (const c of ok.cantripIds ?? [])
        assert.ok(refs.some((r) => String(r.spellId) === c));
    });

    // ── 6. um nível sem aumento de truques não mostra o passo ──
    await test('sem aumento de truques, o plano não pede truque', async () => {
      const c = free.find(
        (k) =>
          row(k, 2) &&
          (row(k, 2)?.cantripsKnown ?? 0) === (row(k, 1)?.cantripsKnown ?? 0)
      )!;
      const id = await seed(c._id, 2);
      assert.equal((await svc.getLevelPlan(id, owner)).cantrips.need, 0);
    });

    // ── 6b. talento de classe com nível de classe exigido ──
    await test('Atirador 1 → 2 mostra as opções de Atirador 4 e 8, travadas, com o motivo', async () => {
      const shooter = await Cls.findOne({ slug: 'atirador' }).lean<Doc>();
      assert.ok(shooter, 'classe Atirador no banco');
      const { talentRequiredLevel } = await import('../lib/talentRequirement');
      const all = (shooter.talents ?? []) as ITalent[];
      const gated = all.filter(
        (t) => talentRequiredLevel(t, shooter.name as string) > 2
      );
      assert.ok(gated.length > 0, 'há talentos de Atirador 4+ no catálogo');
      // O Atirador só tem vaga de talento nos níveis pares: 3 não oferece nenhum.
      const id = await seed(shooter._id, 2);
      const plan = await svc.getLevelPlan(id, owner);
      assert.equal(plan.level, 2);
      assert.ok(plan.classTalentSlots > 0, 'o nível 2 oferece talento');
      for (const t of gated) {
        const need = talentRequiredLevel(t, shooter.name as string);
        const option = plan.talentOptions.find((o) => o.name === t.name);
        assert.ok(option, `"${t.name}" devia aparecer`);
        assert.equal(option.ok, false, `"${t.name}" devia estar travado`);
        assert.ok(
          option.missing.includes(`${shooter.name} ${need}`),
          `"${t.name}": ${option.missing.join(' | ')}`
        );
      }
      // Travado não se escolhe: nem a jogadora (400); a staff passa.
      const locked = plan.talentOptions.find(
        (o) =>
          o.scope === 'class' && !o.ok && !o.missing.includes('já escolhido')
      );
      if (plan.classTalentSlots > 0 && locked) {
        await reject(
          () =>
            svc.sealLevel(
              id,
              { ...auto(plan), classTalentKeys: [locked.key] },
              owner
            ),
          400,
          'jogadora não escolhe talento travado'
        );
      }
    });

    await test('talento que exige outro fica travado sem ele e livre com ele', async () => {
      const shooter = await Cls.findOne({ slug: 'atirador' }).lean<Doc>();
      assert.ok(shooter);
      const all = (shooter.talents ?? []) as ITalent[];
      const quick = all.find((t) => t.name === 'Pontaria: Saque Rápido');
      const needs = all.find((t) => t.name === 'Disparo Reflexivo');
      assert.ok(quick && needs, 'Saque Rápido e Disparo Reflexivo no catálogo');
      const { classTalentOptions } = await import('../services/talentCatalog');
      const quickKey = classTalentOptions(
        shooter as unknown as Parameters<typeof classTalentOptions>[0]
      ).find((o) => o.name === quick.name)!.key;

      const without = await create(shooter._id, 1);
      await give(without, 100_000);
      const planA = await svc.getLevelPlan(without, owner);
      const a = planA.talentOptions.find((o) => o.name === needs.name);
      assert.ok(a, 'Disparo Reflexivo aparece');
      assert.equal(a.ok, false);
      // "Saque Rápido" também existe como talento geral: o pré-requisito cita
      // esse nome, e o "Pontaria: Saque Rápido" (que o concede) o satisfaz.
      assert.ok(
        a.missing.includes('talento Saque Rápido') ||
          a.missing.includes(`talento ${quick.name}`),
        a.missing.join('|')
      );

      const withIt = await create(shooter._id, 1, {
        talents: [{ key: quickKey, level: 1, name: quick.name }],
      });
      await give(withIt, 100_000);
      const planB = await svc.getLevelPlan(withIt, owner);
      const b = planB.talentOptions.find((o) => o.name === needs.name);
      assert.ok(b);
      assert.equal(b.ok, true, b.missing.join('|'));
    });

    await test('a gravação da jogadora recusa talento travado; a staff passa', async () => {
      const shooter = await Cls.findOne({ slug: 'atirador' }).lean<Doc>();
      assert.ok(shooter);
      const { classTalentOptions } = await import('../services/talentCatalog');
      const { prepareSheetLinksWrite } =
        await import('../services/playerSheetLinks.service');
      const options = classTalentOptions(
        shooter as unknown as Parameters<typeof classTalentOptions>[0]
      );
      const reflex = options.find((o) => o.name === 'Disparo Reflexivo')!;
      const quick = options.find((o) => o.name === 'Pontaria: Saque Rápido')!;
      const stored = {
        classId: shooter._id,
        level: 4,
        talents: [],
      };
      const write = (talents: unknown[], isStaff = false) =>
        prepareSheetLinksWrite(
          stored as never,
          { classId: String(shooter._id), level: 4, talents },
          { isStaff }
        );
      const entry = (o: { key: string; name: string }) => ({
        key: o.key,
        level: 4,
        name: o.name,
      });
      await assert.rejects(
        () => write([entry(reflex)]),
        /travado.*Saque Rápido/,
        'sem Saque Rápido'
      );
      await write([entry(reflex)], true);
      await write([entry(quick), entry(reflex)]);
      const high = options.find(
        (o) =>
          (o.requiredLevel ?? 0) > 4 && !o.prerequisites?.includes('alento')
      );
      if (high) {
        await assert.rejects(
          () => write([entry(high)]),
          /travado/,
          'nível acima'
        );
      }
    });

    // ── 7. permissões ──
    await test('estranho não vê plano nem sela', async () => {
      const c = free.find((k) => row(k, 2))!;
      const id = await seed(c._id, 2);
      await reject(() => svc.getLevelPlan(id, stranger), 403, 'plano');
      await reject(() => svc.sealLevel(id, {}, stranger), 403, 'selo');
    });

    await test('permissões, rolagem sem rerrolar e reabertura mantêm a rolagem e a XP', async () => {
      const c = free.find(
        (k) => row(k, 2) && parseHitDie(k.hpPerLevel, k.hitDie)
      )!;
      const id = await create(c._id, 1);
      await reject(
        () => svc.grantXp(id, { amount: 100, reason: 'x' }, owner),
        403,
        'dono não concede'
      );
      await reject(
        () => svc.grantXp(id, { amount: 100, reason: 'x' }, stranger),
        403,
        'estranho não concede'
      );
      await give(id, 600);
      assert.equal((await fresh(id)).experience.current, 600);
      const a = await svc.rollHp(id, owner);
      const b = await svc.rollHp(id, owner);
      assert.equal(a.rollId, b.rollId);
      assert.equal(a.result, b.result);
      await reject(() => svc.rollHp(id, stranger), 403, 'estranho não rola');
      const plan = await svc.getLevelPlan(id, owner);
      await reject(
        () =>
          svc.sealLevel(id, { ...auto(plan), hp: { mode: 'fixed' } }, owner),
        400,
        'fixo depois de rolar'
      );
      await svc.sealLevel(id, { ...auto(plan), hp: { mode: 'roll' } }, owner);
      const sealed = await fresh(id);
      assert.equal(sealed.level, 2);
      assert.equal(
        sealed.experience.current,
        100,
        '600 - 500: a sobra passa adiante'
      );
      await reject(
        () => svc.reopenLevel(id, 2, 'x', owner),
        403,
        'dono não reabre'
      );
      await svc.reopenLevel(id, 2, 'teste', admin);
      const reopened = await fresh(id);
      assert.equal(reopened.level, 1);
      assert.equal(reopened.experience.current, 600);
      assert.equal(reopened.combat.hp.value, 40);
      assert.equal(
        (await svc.getLevelPlan(id, owner)).hp.roll?.rollId,
        a.rollId
      );
    });

    await test('preparadas: o limite é o TOTAL de espaços, de qualquer círculo (assertSpellLimits)', async () => {
      const { updatePlayerById } = await import('../services/player.service');
      const { default: Spell } = await import('../db/spells/spells');
      const { getClassCasting } =
        await import('../services/classSpells.service');
      let found: { c: (typeof free)[number]; level: number } | undefined;
      for (const c of free) {
        for (const level of [3, 5]) {
          if (row(c, level)) {
            const casting = await getClassCasting(String(c._id), level);
            const n = casting
              ? await Spell.countDocuments({ classIds: c._id, circle: 1 })
              : 0;
            if (casting && n > casting.preparedLimit) {
              found = { c, level };
              break;
            }
          }
        }
        if (found) break;
      }
      assert.ok(
        found,
        'precisa de uma classe com mais magias de 1º círculo que espaços'
      );
      const id = await create(found.c._id, found.level);
      const casting = (await getClassCasting(
        String(found.c._id),
        found.level
      ))!;
      const docs = await Spell.find({ classIds: found.c._id, circle: 1 })
        .limit(casting.preparedLimit + 1)
        .select('_id')
        .lean<{ _id: Types.ObjectId }[]>();
      const refs = (n: number) => ({
        playerSpellcasting: {
          spellRefs: docs
            .slice(0, n)
            .map((d) => ({ spellId: String(d._id), prepared: true })),
        },
      });
      // Todas do 1º círculo, até o total: vale (o limite não é por círculo).
      await updatePlayerById(id, refs(casting.preparedLimit));
      // Um acima do total: recusado.
      await assert.rejects(
        () => updatePlayerById(id, refs(casting.preparedLimit + 1)),
        /preparadas demais/
      );
    });

    await test('o histórico lê o estorno de páginas antigas e pagina por cursor', async () => {
      const c = free.find((k) => row(k, 2))!;
      const id = await create(c._id, 1);
      await give(id, 10);
      const first = (await svc.getHistory(id))[0];
      await svc.grantXp(
        id,
        { amount: -10, reason: 'estorno', reversalOf: first.id },
        admin
      );
      for (let i = 0; i < 3; i += 1) await give(id, 1);
      const page = await svc.getHistory(id, 2);
      assert.equal(page.length, 2);
      const older = await svc.getHistory(id, 10, page[1].at);
      assert.ok(
        older.find((e) => e.id === first.id)?.reversed,
        'estornada mesmo fora da 1ª página'
      );
      assert.equal(earnedLevel(1, (await fresh(id)).experience.current), 1);
    });

    await test('valor livre exige motivo escrito; fontes sozinhas não', async () => {
      const c = free.find((k) => row(k, 2))!;
      const id = await create(c._id, 1);
      const bare = [{ line: 'Valor livre', value: 5 }];
      await reject(
        () => svc.grantXp(id, { amount: 5, reason: 'x', lines: bare }, admin),
        400,
        'linha de valor livre sem motivo'
      );
      for (const reason of ['', '   ', 'a'.repeat(121)]) {
        await reject(
          () =>
            svc.grantXp(
              id,
              { amount: 5, reason: 'x', freeValues: [{ xp: 5, reason }] },
              admin
            ),
          400,
          `motivo inválido "${reason.slice(0, 5)}"`
        );
      }
      await reject(
        () =>
          svc.grantXp(
            id,
            { amount: -5, reason: 'x', freeValues: [{ xp: -5 }] },
            admin
          ),
        400,
        'correção sem motivo'
      );
      assert.equal((await fresh(id)).experience.current, 0);

      await svc.grantXp(
        id,
        {
          amount: 8,
          reason: 'Missão + Bônus de interpretação',
          lines: [
            { line: 'Missão', value: 3 },
            { line: 'Valor livre: Bônus de interpretação', value: 5 },
          ],
          freeValues: [{ xp: 5, reason: '  Bônus de interpretação ' }],
        },
        admin
      );
      await svc.grantXp(
        id,
        { amount: 3, reason: 'Missão', lines: [{ line: 'Missão', value: 3 }] },
        admin
      );
      assert.equal((await fresh(id)).experience.current, 11);
      const log = JSON.stringify(await svc.getHistory(id));
      assert.ok(log.includes('Bônus de interpretação'), 'motivo no diário');
    });

    await test('ramo arquétipo ou talento (Guerreiros, nível 5): os dois ramos selam, leem e reabrem', async () => {
      const klass = await Cls.findOne({ slug: 'guerreiros' })
        .select('_id archetypes')
        .lean<{ _id: Types.ObjectId; archetypes: { slug: string }[] }>();
      assert.ok(klass, 'classe Guerreiros');
      const { resolveArchetype } =
        await import('../services/classArchetypes.service');
      const slotsOf = async (id: string) => {
        const d = await fresh(id);
        const out = await resolveArchetype(
          String(klass._id),
          d.level,
          d.archetype as never,
          undefined,
          d.archetypeOrTalent as never
        );
        return out.archetype?.featureSlots ?? 0;
      };
      const arch = klass.archetypes[0].slug;
      const start = async () => {
        const id = await create(klass._id, 4, {
          archetype: { slug: arch, features: [] },
        });
        await give(id, 100_000);
        return id;
      };
      const withBranch = (
        plan: ILevelPlan,
        branch: NonNullable<ISealChoices['branch']>
      ): ISealChoices => ({ ...auto(plan), branch });

      // Ramo arquétipo.
      let id = await start();
      let plan = await svc.getLevelPlan(id, owner);
      assert.ok(plan.branch, 'o nível 5 tem o ramo');
      assert.equal(plan.branch.archetype.ok, true);
      const feature = plan.branch.archetype.features[0].name;
      await reject(() => svc.sealLevel(id, auto(plan), owner), 400, 'sem ramo');
      const before = await slotsOf(id);
      await svc.sealLevel(
        id,
        withBranch(plan, { use: 'archetype', feature }),
        owner
      );
      let doc = await fresh(id);
      assert.deepEqual(doc.archetypeOrTalent, [{ level: 5, use: 'archetype' }]);
      assert.ok(
        (doc.archetype as { features: string[] }).features.includes(feature)
      );
      assert.equal(await slotsOf(id), before + 1, 'featureSlots +1');

      // Edição do nível selado passa pelo mesmo caminho.
      const sealedPlan = await svc.getSealedPlan(id, 5, admin);
      assert.ok(sealedPlan.branch);
      await svc.editSealedLevel(
        id,
        5,
        withBranch(sealedPlan, { use: 'archetype', feature }),
        'teste de edição',
        admin
      );
      doc = await fresh(id);
      assert.equal(
        (doc.archetype as { features: string[] }).features.filter(
          (f) => f === feature
        ).length,
        1,
        'sem duplicar na edição'
      );

      await svc.reopenLevel(id, 5, 'teste', admin);
      doc = await fresh(id);
      assert.deepEqual(doc.archetypeOrTalent ?? [], []);
      assert.deepEqual((doc.archetype as { features: string[] }).features, []);
      assert.equal(await slotsOf(id), before, 'featureSlots volta');

      // Ramo talento.
      id = await start();
      plan = await svc.getLevelPlan(id, owner);
      const pick = plan.talentOptions.find((t) => t.ok);
      assert.ok(pick, 'um talento disponível');
      await svc.sealLevel(
        id,
        withBranch(plan, { use: 'talent', talentKey: pick.key }),
        owner
      );
      doc = await fresh(id);
      assert.deepEqual(doc.archetypeOrTalent, [{ level: 5, use: 'talent' }]);
      assert.ok(
        (doc.talents as { key: string; level: number }[]).some(
          (t) => t.key === pick.key && t.level === 5
        )
      );
      assert.deepEqual((doc.archetype as { features: string[] }).features, []);
      await svc.reopenLevel(id, 5, 'teste', admin);
      doc = await fresh(id);
      assert.deepEqual(doc.archetypeOrTalent ?? [], []);
      assert.equal((doc.talents as unknown[]).length, 0);
    });

    await test('ramo sem arquétipo escolhido: o ramo arquétipo vem travado com o motivo', async () => {
      const klass = await Cls.findOne({ slug: 'guerreiros' })
        .select('_id')
        .lean<{ _id: Types.ObjectId }>();
      const id = await create(klass!._id, 4);
      await give(id, 100_000);
      const plan = await svc.getLevelPlan(id, owner);
      assert.ok(plan.branch);
      assert.equal(plan.branch.archetype.ok, false);
      assert.match(plan.branch.archetype.reason ?? '', /Escolha o arquétipo/);
      const base = auto(plan);
      await reject(
        () =>
          svc.sealLevel(
            id,
            { ...base, branch: { use: 'archetype', feature: 'x' } },
            owner
          ),
        400,
        'ramo travado'
      );
    });

    await test('lista com orTalent (Cavaleiro de Plutão, nível 10): sela com arcana e com talento, edita e reabre', async () => {
      const klass = await Cls.findOne({ slug: 'cavaleiro' })
        .select('_id')
        .lean<{ _id: Types.ObjectId }>();
      assert.ok(klass, 'classe Cavaleiro');
      const slug = 'arcanas-cavalheirescas';
      const start = async () => {
        const id = await create(klass._id, 9, {
          archetype: {
            slug: 'cavaleiro-de-plutao',
            features: ['Arcana Cavalheiresca'],
          },
        });
        await give(id, 1_000_000);
        return id;
      };
      const catOf = (plan: ILevelPlan) =>
        plan.catalogPicks.find((c) => c.slug === slug)!;
      const picks = (doc: Doc) =>
        (doc.catalogPicks as { catalog: string; item: string }[]) ?? [];
      const keys = (doc: Doc) =>
        (doc.talents as { key: string }[]).map((t) => t.key);

      // Com arcana.
      let id = await start();
      let plan = await svc.getLevelPlan(id, owner);
      let cat = catOf(plan);
      assert.equal(cat.orTalent, 'class');
      assert.equal(cat.need, 1);
      const item = cat.options.find((o) => o.ok)!.name;
      const base = auto(plan);
      await reject(
        () => svc.sealLevel(id, base, owner),
        400,
        'sem escolha na lista'
      );
      await svc.sealLevel(
        id,
        { ...base, catalogPicks: [{ catalog: slug, item }] },
        owner
      );
      let doc = await fresh(id);
      assert.deepEqual(
        picks(doc).map((p) => p.item),
        [item]
      );
      await svc.reopenLevel(id, 10, 'teste', admin);

      // Com talento da classe: entra em `talents`, não em `catalogPicks`.
      id = await start();
      plan = await svc.getLevelPlan(id, owner);
      cat = catOf(plan);
      const pick = plan.talentOptions.find(
        (t) =>
          t.scope === 'class' &&
          t.ok &&
          !auto(plan).classTalentKeys.includes(t.key)
      );
      assert.ok(pick, 'um talento de cavaleiro livre');
      const withTalent = {
        ...auto(plan),
        catalogTalents: [{ catalog: slug, talentKey: pick.key }],
      };
      await svc.sealLevel(id, withTalent, owner);
      doc = await fresh(id);
      assert.deepEqual(picks(doc), []);
      assert.equal(
        (doc.talents as { key: string; level: number }[]).filter(
          (t) => t.key === pick.key && t.level === 10
        ).length,
        1
      );

      assert.equal(
        (doc.talents as { key: string; source?: string }[]).find(
          (t) => t.key === pick.key
        )?.source,
        'list',
        'talento de lista leva a marca de origem'
      );

      // Edição do nível selado: sem duplicar o talento.
      await svc.editSealedLevel(id, 10, withTalent, 'teste de edição', admin);
      const lock = (
        (await fresh(id)).levelLocks as unknown as {
          level: number;
          choices: ISealChoices;
        }[]
      ).find((l) => l.level === 10);
      assert.deepEqual(lock?.choices.catalogTalents, [
        { catalog: slug, talentKey: pick.key },
      ]);
      doc = await fresh(id);
      assert.equal(keys(doc).filter((k) => k === pick.key).length, 1);
      assert.equal(
        (doc.talents as { key: string; source?: string }[]).find(
          (t) => t.key === pick.key
        )?.source,
        'list',
        'a marca sobrevive à edição do nível'
      );

      // Reabrir desfaz.
      await svc.reopenLevel(id, 10, 'teste', admin);
      doc = await fresh(id);
      assert.equal(keys(doc).includes(pick.key), false);
      assert.deepEqual(picks(doc), []);
    });
  } finally {
    await cleanup();
  }
}

main()
  .then(() => {
    console.log(`${passed} testes`);
    process.exit(process.exitCode ?? 0);
  })
  .catch(async (error) => {
    console.error(error);
    process.exit(1);
  });
