/**
 * Listas de escolha da classe (Técnicas de Investida, Formas de Fúria, Artes
 * Divinas…) no selo de nível, contra o banco REAL, só em fichas temporárias
 * (slug `zz-cat-*`). Roda com `ALLOW_DB_TESTS=1 npm run test:catalogs:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';
import type { ILevelPlan, ISealChoices } from '../lib/levelUp';
import { featureKey } from '../db/l10n/classes';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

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

const OWNER = 987654322;
const staff = {
  username: 'staff-teste',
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

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: HpRoll } = await import('../db/playerProgress/hpRolls');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const svc = await import('../services/levelUp.service');
  const { getPlayerById, updatePlayerById } =
    await import('../services/player.service');
  const { pickWritablePlayerFields } =
    await import('../db/players/publicFields');

  const cleanup = async () => {
    const ps = await Player.find({ slug: /^zz-cat-/ })
      .select('_id')
      .lean();
    for (const p of ps) {
      await Event.deleteMany({ playerId: p._id });
      await HpRoll.deleteMany({ playerId: p._id });
      await Audit.deleteMany({ playerId: p._id });
    }
    await Player.deleteMany({ slug: /^zz-cat-/ });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  const stat = (v: number) => ({
    base: v,
    raceBonus: 0,
    classBonus: 0,
    total: v,
    modifier: Math.floor((v - 10) / 2),
  });
  const classOf = async (slug: string) =>
    (await Cls.findOne({ slug }).select('_id').lean<{ _id: unknown }>())!._id;
  const make = async (
    slug: string,
    level: number,
    extra: Record<string, unknown> = {}
  ) => {
    const p = await Player.create({
      slug: `zz-cat-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Temporário',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      classId: String(await classOf(slug)),
      level: level - 1,
      experience: { current: 100_000, nextLevel: 0 },
      proficiencyBonus: 2,
      combat: { hp: { value: 40, formula: '' } },
      playerStats: {
        str: stat(12),
        dex: stat(12),
        con: stat(14),
        int: stat(12),
        wis: stat(12),
        cha: stat(12),
      },
      ownerForumUserId: OWNER,
      ownerUsername: 'dono-teste',
      talents: [],
      archetype: { features: [] },
      ...extra,
    } as never);
    return String((p as unknown as { _id: unknown })._id);
  };
  const fresh = async (id: string) =>
    (await Player.findById(id).lean()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  /** Escolhas válidas para o plano, com `pick` itens de cada lista. */
  const auto = (
    plan: ILevelPlan,
    take: Record<string, number> = {},
    /** Habilidades de arquétipo que o teste vai mandar por fora do auto. */
    extraFeatures: string[] = []
  ): ISealChoices => {
    const arch = plan.archetype;
    const slug = arch?.pickSlug ? arch.archetypes[0]?.slug : arch?.currentSlug;
    const pool = (
      arch?.archetypes.find((a) => a.slug === slug)?.features ?? []
    ).filter((f) => !arch?.taken.includes(f.name));
    const classTalents = plan.talentOptions.filter(
      (t) => t.scope === 'class' && t.ok
    );
    const attr = (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).find(
      (k) => plan.attributes[k].total <= 18
    )!;
    // Vaga "habilidade de arquétipo ou talento": o ramo do arquétipo só abre
    // com um arquétipo escolhido; sem ele, vai pelo talento.
    const talentBranch = plan.talentOptions.find((t) => t.ok);
    const branch: ISealChoices['branch'] = !plan.branch
      ? undefined
      : plan.branch.archetype.ok && plan.branch.archetype.features[0]
        ? { use: 'archetype', feature: plan.branch.archetype.features[0].name }
        : talentBranch
          ? { use: 'talent', talentKey: talentBranch.key }
          : undefined;
    const pickedFeatures = [
      ...(arch
        ? pool
            .slice(0, Math.min(arch.featureSlots, pool.length))
            .map((f) => f.name)
        : []),
      ...(branch?.use === 'archetype' ? [branch.feature] : []),
      ...extraFeatures,
    ];
    const featuresNow = new Set(
      [...plan.archetypeFeaturesOwned, ...pickedFeatures].map(featureKey)
    );
    return {
      features: plan.featureChoices.map((g) => g.options[0].name),
      ...(branch ? { branch } : {}),
      ...(arch?.pickSlug && slug ? { archetypeSlug: slug } : {}),
      archetypeFeatures: arch
        ? pool
            .slice(0, Math.min(arch.featureSlots, pool.length))
            .map((f) => f.name)
        : [],
      classTalentKeys: classTalents.length
        ? classTalents.slice(0, plan.classTalentSlots).map((t) => t.key)
        : [],
      ...(plan.milestone
        ? { milestone: { use: 'attribute' as const, points: { [attr]: 2 } } }
        : {}),
      spellIds: plan.spells.options.slice(0, plan.spells.need).map((o) => o.id),
      cantripIds: plan.cantrips.options
        .slice(0, plan.cantrips.need)
        .map((o) => o.id),
      // Lista de arquétipo/habilidade só vale para quem os tem neste selo.
      catalogPicks: plan.catalogPicks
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
            .slice(0, take[c.slug] ?? c.need)
            .map((o) => ({ catalog: c.slug, item: o.name }))
        ),
      hp:
        plan.hp.mode === 'manual'
          ? { mode: 'manual', manual: 1 }
          : { mode: 'fixed' },
    };
  };
  const reject = (fn: () => Promise<unknown>, status: number, label: string) =>
    assert.rejects(fn, (e: { status?: number }) => e.status === status, label);

  try {
    await test('Espadachim 1→2 offers 1 Técnica de Investida and the seal requires it', async () => {
      const id = await make('espadachim', 2);
      const plan = await svc.getLevelPlan(id, owner);
      const cat = plan.catalogPicks.find(
        (c) => c.slug === 'tecnicas-de-investida'
      );
      assert.ok(cat, 'a lista aparece no plano');
      assert.equal(cat.need, 1);
      // 26 técnicas na lista; as de nível alto aparecem travadas.
      assert.equal(cat.options.length, 26);
      await reject(
        () =>
          svc.sealLevel(id, auto(plan, { 'tecnicas-de-investida': 0 }), owner),
        400,
        'sem a escolha'
      );
      await reject(
        () =>
          svc.sealLevel(id, auto(plan, { 'tecnicas-de-investida': 2 }), owner),
        400,
        'a mais'
      );
      const choices = auto(plan);
      await reject(
        () =>
          svc.sealLevel(
            id,
            {
              ...choices,
              catalogPicks: [
                { catalog: 'tecnicas-de-investida', item: 'Inventada' },
              ],
            },
            owner
          ),
        400,
        'item fora da lista'
      );
      await reject(
        () =>
          svc.sealLevel(
            id,
            {
              ...choices,
              catalogPicks: [
                ...choices.catalogPicks!,
                { catalog: 'poderes-de-furia', item: 'x' },
              ],
            },
            owner
          ),
        400,
        'lista que o nível não pede'
      );
      await svc.sealLevel(id, choices, owner);
      const sheet = await fresh(id);
      assert.equal(sheet.catalogPicks.length, 1);
      assert.equal(sheet.catalogPicks[0].level, 2);
      assert.match(
        sheet.levelLocks[0].summary,
        new RegExp(choices.catalogPicks![0].item)
      );
      // A leitura resolve a escolha em habilidade da classe, com a lista como origem.
      const read = await getPlayerById(id);
      const ability = read?.abilities?.find(
        (a) => a.name === choices.catalogPicks![0].item
      );
      assert.ok(ability);
      assert.equal(ability.source, 'class');
      assert.equal(ability.origin, 'Técnicas de Investida');
      assert.ok((ability.description ?? '').length > 0);
    });

    await test('level 3 asks nothing; level 4 asks again and hides what was picked', async () => {
      const id = await make('espadachim', 2);
      const first = await svc.getLevelPlan(id, owner);
      const picked = auto(first).catalogPicks![0].item;
      await svc.sealLevel(id, auto(first), owner);
      const three = await svc.getLevelPlan(id, owner);
      assert.equal(three.level, 3);
      // O nível 3 não pede Técnica de Investida (o passo do nível 3 é o dos
      // Transes do Mestre da Espada, uma lista de arquétipo).
      assert.ok(
        !three.catalogPicks.some((c) => c.slug === 'tecnicas-de-investida')
      );
      await svc.sealLevel(id, auto(three), owner);
      const four = await svc.getLevelPlan(id, owner);
      const cat = four.catalogPicks.find(
        (c) => c.slug === 'tecnicas-de-investida'
      )!;
      assert.equal(cat.need, 1);
      assert.equal(cat.options.length, 25);
      assert.ok(!cat.options.some((o) => o.name === picked));
      await reject(
        () =>
          svc.sealLevel(
            id,
            {
              ...auto(four),
              catalogPicks: [{ catalog: cat.slug, item: picked }],
            },
            owner
          ),
        400,
        'repetir'
      );
    });

    await test('Berserker level 2: 1 Forma de Fúria + 1 Poder de Fúria', async () => {
      const id = await make('berserker', 2);
      const plan = await svc.getLevelPlan(id, owner);
      assert.equal(
        plan.catalogPicks.find((c) => c.slug === 'formas-de-furia')?.need,
        1
      );
      assert.equal(
        plan.catalogPicks.find((c) => c.slug === 'poderes-de-furia')?.need,
        1
      );
      await reject(
        () => svc.sealLevel(id, auto(plan, { 'poderes-de-furia': 0 }), owner),
        400,
        'falta o poder'
      );
      await svc.sealLevel(id, auto(plan), owner);
      assert.equal((await fresh(id)).catalogPicks.length, 2);
    });

    await test('Berserker: o pré-requisito do poder trava até ser cumprido', async () => {
      const id = await make('berserker', 2);
      const plan = await svc.getLevelPlan(id, owner);
      const cat = plan.catalogPicks.find((c) => c.slug === 'poderes-de-furia')!;
      const find = (re: RegExp) => cat.options.find((o) => re.test(o.name))!;
      const crippling = find(/Golpe Aleijante/);
      const mighty = find(/Golpe Poderoso/);
      assert.equal(crippling.ok, false);
      assert.ok(crippling.missing.includes('Berserker 8'));
      assert.ok(
        crippling.missing.some((m) =>
          m.startsWith('poder de fúria Golpe Poderoso')
        )
      );
      assert.equal(mighty.ok, true);
      assert.ok(cat.need <= cat.options.filter((o) => o.ok).length);
      const base = auto(plan, { 'poderes-de-furia': 0 });
      const withItem = (item: string): ISealChoices => ({
        ...base,
        catalogPicks: [
          ...(auto(plan, { 'poderes-de-furia': 0 }).catalogPicks ?? []),
          { catalog: 'poderes-de-furia', item },
        ],
      });
      await reject(
        () => svc.sealLevel(id, withItem(crippling.name), owner),
        400,
        'item travado como dono'
      );
      // Selar o Golpe Poderoso no nível 2 e o travado só pelo nível libera no 8.
      await svc.sealLevel(id, withItem(mighty.name), owner);
      const sheet = await fresh(id);
      await Player.updateOne(
        { _id: id },
        { $set: { level: 7, experience: { current: 1_000_000, nextLevel: 0 } } }
      );
      assert.ok(sheet.catalogPicks.length >= 1);
      const eight = await svc.getLevelPlan(id, owner);
      assert.equal(eight.level, 8);
      const again = eight.catalogPicks.find(
        (c) => c.slug === 'poderes-de-furia'
      )!;
      assert.equal(
        again.options.find((o) => /Golpe Aleijante/.test(o.name))?.ok,
        true
      );
    });

    await test('Berserker: a staff sela o item travado', async () => {
      const id = await make('berserker', 2);
      const plan = await svc.getLevelPlan(id, staff);
      const cat = plan.catalogPicks.find((c) => c.slug === 'poderes-de-furia')!;
      const crippling = cat.options.find((o) =>
        /Golpe Aleijante/.test(o.name)
      )!;
      const base = auto(plan, { 'poderes-de-furia': 0 });
      await svc.sealLevel(
        id,
        {
          ...base,
          catalogPicks: [
            ...(base.catalogPicks ?? []),
            { catalog: 'poderes-de-furia', item: crippling.name },
          ],
        },
        staff
      );
      assert.ok(
        (await fresh(id)).catalogPicks.some(
          (p: { item: string }) => p.item === crippling.name
        )
      );
    });

    await test('Paladino level 7 asks for TWO Artes Divinas', async () => {
      const id = await make('paladino', 7);
      const plan = await svc.getLevelPlan(id, owner);
      const cat = plan.catalogPicks.find((c) => c.slug === 'artes-divinas');
      assert.equal(cat?.need, 2);
      await reject(
        () => svc.sealLevel(id, auto(plan, { 'artes-divinas': 1 }), owner),
        400,
        'só uma'
      );
      await svc.sealLevel(id, auto(plan), owner);
      assert.equal(
        (await fresh(id)).catalogPicks.filter(
          (p: { catalog: string }) => p.catalog === 'artes-divinas'
        ).length,
        2
      );
    });

    await test('Bardo level 6: Performances Versáteis Avançadas accept free text', async () => {
      const id = await make('bardo', 6);
      const plan = await svc.getLevelPlan(id, owner);
      const cat = plan.catalogPicks.find(
        (c) => c.slug === 'performances-versateis-avancadas'
      );
      assert.equal(cat?.need, 1);
      assert.equal(cat?.freeTextLabel, 'Outro tipo de Atuação');
      const base = auto(plan, { 'performances-versateis-avancadas': 0 });
      await reject(
        () =>
          svc.sealLevel(
            id,
            {
              ...base,
              catalogPicks: [
                { catalog: cat!.slug, item: 'Outro tipo de Atuação: ' },
              ],
            },
            owner
          ),
        400,
        'texto vazio'
      );
      await svc.sealLevel(
        id,
        {
          ...base,
          catalogPicks: [
            { catalog: cat!.slug, item: 'Outro tipo de Atuação: Dança' },
          ],
        },
        owner
      );
      assert.equal(
        (await fresh(id)).catalogPicks[0].item,
        'Outro tipo de Atuação: Dança'
      );
    });

    await test('free text is not repeated across levels (case and spaces ignored)', async () => {
      const id = await make('bardo', 10, {
        catalogPicks: [
          {
            catalog: 'performances-versateis-avancadas',
            item: 'Outro tipo de Atuação: Dança',
            level: 6,
          },
        ],
      });
      const plan = await svc.getLevelPlan(id, owner);
      const cat = plan.catalogPicks.find(
        (c) => c.slug === 'performances-versateis-avancadas'
      )!;
      assert.equal(cat.need, 1);
      assert.deepEqual(cat.taken, ['Outro tipo de Atuação: Dança']);
      const base = auto(plan, { 'performances-versateis-avancadas': 0 });
      for (const again of [' dança ', 'DANÇA', 'D a n ç a']) {
        await reject(
          () =>
            svc.sealLevel(
              id,
              {
                ...base,
                catalogPicks: [
                  {
                    catalog: cat.slug,
                    item: `Outro tipo de Atuação: ${again}`,
                  },
                ],
              },
              owner
            ),
          400,
          again
        );
      }
      await svc.sealLevel(
        id,
        {
          ...base,
          catalogPicks: [
            { catalog: cat.slug, item: 'Outro tipo de Atuação: Canto' },
          ],
        },
        owner
      );
      assert.equal((await fresh(id)).catalogPicks.length, 2);
    });

    await test('Monge: Habilidades de Fúria exige o monge selvagem; Blitz começa no 7', async () => {
      const wild = await make('monge', 5, {
        archetype: { slug: 'monge-selvagem', features: [] },
      });
      const planWild = await svc.getLevelPlan(wild, owner);
      const cat = planWild.catalogPicks.find(
        (c) => c.slug === 'habilidades-de-furia-berserker'
      );
      assert.equal(cat?.requiresArchetype, 'monge-selvagem');
      assert.equal(cat?.need, 1);
      await reject(
        () =>
          svc.sealLevel(
            wild,
            {
              ...auto(
                planWild,
                { 'habilidades-de-furia-berserker': 0, 'punhos-habilidade': 0 },
                ['Poderes de Fúria']
              ),
              // A lista só vale com a habilidade de arquétipo que a dá.
              archetypeFeatures: ['Poderes de Fúria'],
            },
            owner
          ),
        400,
        'selvagem precisa escolher'
      );
      await svc.sealLevel(
        wild,
        {
          ...auto(planWild, { 'punhos-habilidade': 0 }, ['Poderes de Fúria']),
          archetypeFeatures: ['Poderes de Fúria'],
        },
        owner
      );
      const iron = await make('monge', 5, {
        archetype: { slug: 'monge-pele-de-ferro', features: [] },
      });
      const planIron = await svc.getLevelPlan(iron, owner);
      const ok = auto(planIron, {
        'habilidades-de-furia-berserker': 0,
        'punhos-habilidade': 0,
      });
      await svc.sealLevel(iron, ok, owner);
      assert.equal(((await fresh(iron)).catalogPicks ?? []).length, 0);
      const iron2 = await make('monge', 5, {
        archetype: { slug: 'monge-pele-de-ferro', features: [] },
      });
      const p2 = await svc.getLevelPlan(iron2, owner);
      await reject(
        () =>
          svc.sealLevel(
            iron2,
            {
              ...auto(p2, {
                'habilidades-de-furia-berserker': 0,
                'punhos-habilidade': 0,
              }),
              catalogPicks: [
                {
                  catalog: 'habilidades-de-furia-berserker',
                  item: cat!.options[0].name,
                },
              ],
            },
            owner
          ),
        400,
        'outro arquétipo não escolhe'
      );
      const blitz = await svc.getLevelPlan(
        await make('monge', 7, {
          archetype: { slug: 'monge-pele-de-ferro', features: [] },
        }),
        owner
      );
      assert.equal(
        blitz.catalogPicks.find((c) => c.slug === 'tecnicas-blitz')?.need,
        1
      );
      const six = await svc.getLevelPlan(
        await make('monge', 6, {
          archetype: { slug: 'monge-pele-de-ferro', features: [] },
        }),
        owner
      );
      assert.equal(
        six.catalogPicks.find((c) => c.slug === 'tecnicas-blitz'),
        undefined
      );
    });

    await test('a sealed level without the pick can be fixed by a staff edit', async () => {
      const id = await make('espadachim', 2);
      const plan = await svc.getLevelPlan(id, owner);
      await svc.sealLevel(id, auto(plan), owner);
      // Selo de antes desta função: sem escolha de lista.
      await Player.updateOne(
        { _id: id },
        {
          $unset: { catalogPicks: '', 'levelLocks.0.choices.catalogPicks': '' },
        }
      );
      assert.equal(((await fresh(id)).catalogPicks ?? []).length, 0);
      const sealed = await svc.getSealedPlan(id, 2, staff);
      assert.equal(
        sealed.catalogPicks.find((c) => c.slug === 'tecnicas-de-investida')
          ?.need,
        1,
        'o plano do nível selado oferece a escolha que falta'
      );
      const choices = auto(sealed);
      await reject(
        () =>
          svc.editSealedLevel(
            id,
            2,
            { ...choices, catalogPicks: [] },
            'corrigir',
            staff
          ),
        400,
        'a edição também exige'
      );
      await svc.editSealedLevel(id, 2, choices, 'corrigir', staff);
      const after = await fresh(id);
      assert.equal(after.catalogPicks.length, 1);
      assert.equal(after.catalogPicks[0].level, 2);
      // Reabrir desfaz a escolha do nível.
      await svc.reopenLevel(id, 2, 'teste', staff);
      assert.equal(((await fresh(id)).catalogPicks ?? []).length, 0);
    });

    await test('level-up PB change shifts skills (expertise x2, legacy x1, bonuses kept); reopen undoes it; old docs read fine', async () => {
      const klass = (await Cls.findOne({ slug: 'espadachim' })
        .select('levels')
        .lean()) as unknown as {
        levels: { level: number; proficiencyBonus?: number }[];
      };
      const pbAt = (l: number) =>
        klass.levels.find((r) => r.level === l)!.proficiencyBonus!;
      const target = [3, 4, 5, 6, 7, 8, 9].find((l) => pbAt(l) > pbAt(l - 1))!;
      const from = pbAt(target - 1);
      const to = pbAt(target);
      const skills = [
        {
          name: 'Persuasão',
          proficient: true,
          proficiencySources: [
            { source: 'class' },
            { source: 'race', label: 'x' },
          ],
          value: 7,
          bonus: 1,
          bonuses: [{ value: 1, source: 'narrador' }],
        },
        { name: 'Atletismo', proficient: true, value: 4 },
        { name: 'Furtividade', value: 1 },
      ];
      const id = await make('espadachim', target, {
        proficiencyBonus: from,
        proficiencies: { skills },
      });
      // Documento antigo (só `proficient: true`) lê normalmente.
      const read = await getPlayerById(id);
      assert.equal(
        (read?.proficiencies?.skills as { name: string }[]).length,
        3
      );
      const plan = await svc.getLevelPlan(id, owner);
      await svc.sealLevel(id, auto(plan), owner);
      const after = (await fresh(id)).proficiencies.skills as {
        name: string;
        value: number;
        bonus?: number;
      }[];
      const by = (n: string) => after.find((k) => k.name === n)!;
      assert.equal((await fresh(id)).proficiencyBonus, to);
      assert.equal(by('Persuasão').value, 7 + 2 * (to - from));
      assert.equal(by('Persuasão').bonus, 1, 'o bônus fixo segue por fora');
      assert.equal(by('Atletismo').value, 4 + (to - from));
      assert.equal(by('Furtividade').value, 1);
      await svc.reopenLevel(id, target, 'teste', staff);
      const back = (await fresh(id)).proficiencies.skills as {
        name: string;
        value: number;
      }[];
      assert.equal(back.find((k) => k.name === 'Persuasão')!.value, 7);
      assert.equal(back.find((k) => k.name === 'Atletismo')!.value, 4);
    });

    await test('staff expertise survives a level-up with PB change (only the value moves)', async () => {
      const klass = (await Cls.findOne({ slug: 'espadachim' })
        .select('levels')
        .lean()) as unknown as {
        levels: { level: number; proficiencyBonus?: number }[];
      };
      const pbAt = (l: number) =>
        klass.levels.find((r) => r.level === l)!.proficiencyBonus!;
      const target = [3, 4, 5, 6, 7, 8, 9].find((l) => pbAt(l) > pbAt(l - 1))!;
      const from = pbAt(target - 1);
      const to = pbAt(target);
      const staffEntry = {
        name: 'Natureza',
        proficient: true,
        proficiencySources: [{ source: 'staff' }, { source: 'staff' }],
        staffOverride: true,
        value: 2 * from,
      };
      const zeroed = {
        name: 'Persuasão',
        proficient: false,
        proficiencySources: [],
        staffOverride: true,
        value: 0,
      };
      const id = await make('espadachim', target, {
        proficiencyBonus: from,
        proficiencies: { skills: [staffEntry, zeroed] },
      });
      await svc.sealLevel(id, auto(await svc.getLevelPlan(id, owner)), owner);
      const skills = (await fresh(id)).proficiencies.skills as {
        name: string;
        value: number;
        proficiencySources: unknown[];
        staffOverride?: boolean;
        proficient: boolean;
      }[];
      const nat = skills.find((k) => k.name === 'Natureza')!;
      assert.equal(nat.proficiencySources.length, 2, 'segue especialização');
      assert.equal(nat.value, 2 * to);
      assert.equal(nat.staffOverride, true);
      const per = skills.find((k) => k.name === 'Persuasão')!;
      assert.equal(per.proficient, false);
      assert.equal(per.value, 0, 'zerada segue zerada');
      await svc.reopenLevel(id, target, 'teste', staff);
      const back = (await fresh(id)).proficiencies.skills as {
        name: string;
        value: number;
        proficiencySources: unknown[];
      }[];
      assert.equal(back.find((k) => k.name === 'Natureza')!.value, 2 * from);
      assert.equal(
        back.find((k) => k.name === 'Natureza')!.proficiencySources.length,
        2
      );
    });

    await test('audit: xp, level-up, reopen and edit-level each leave an entry with the diff', async () => {
      const id = await make('espadachim', 2);
      await Player.updateOne(
        { _id: id },
        { $set: { 'experience.current': 0 } }
      );
      await svc.grantXp(
        id,
        { amount: 600, reason: 'Sessão', lines: [{ line: 'x', value: 600 }] },
        staff
      );
      const plan = await svc.getLevelPlan(id, owner);
      await svc.sealLevel(id, auto(plan), owner);
      await svc.editSealedLevel(
        id,
        2,
        auto(await svc.getSealedPlan(id, 2, staff)),
        'ajuste',
        staff
      );
      await svc.reopenLevel(id, 2, 'teste', staff);
      const list = (await Audit.find({ playerId: id })
        .sort({ at: 1 })
        .lean()) as unknown as {
        via: string;
        reason?: string;
        changes: { path: string; before?: unknown; after?: unknown }[];
        actor: { username: string; isOwner: boolean };
      }[];
      const vias = list.map((e) => e.via);
      for (const v of ['xp', 'level-up', 'edit-level', 'reopen'])
        assert.ok(vias.includes(v), `faltou ${v}: ${vias}`);
      const xp = list.find((e) => e.via === 'xp')!;
      assert.ok(xp.changes.some((c) => c.path.startsWith('experience')));
      assert.equal(xp.reason, 'Sessão');
      const up = list.find((e) => e.via === 'level-up')!;
      assert.equal(up.actor.isOwner, true);
      const lvl = up.changes.find((c) => c.path === 'level')!;
      assert.equal(lvl.before, 1);
      assert.equal(lvl.after, 2);
      assert.ok(up.changes.some((c) => c.path.startsWith('catalogPicks')));
      assert.ok(
        !up.changes.some((c) => c.path === 'levelLocks'),
        'selos internos não são campos'
      );
    });

    await test('generic writes cannot set catalogPicks', async () => {
      const id = await make('espadachim', 2);
      const plan = await svc.getLevelPlan(id, owner);
      await svc.sealLevel(id, auto(plan), owner);
      const before = (await fresh(id)).catalogPicks;
      const forged = [
        { catalog: 'tecnicas-de-investida', item: 'Forjada', level: 2 },
      ];
      assert.deepEqual(
        pickWritablePlayerFields({ catalogPicks: forged, subtitle: 'x' }),
        { subtitle: 'x' }
      );
      await updatePlayerById(id, { catalogPicks: forged, subtitle: 'ok' });
      const after = await fresh(id);
      assert.deepEqual(after.catalogPicks, before);
      assert.equal(after.subtitle, 'ok');
    });
  } finally {
    await cleanup();
  }
  console.log(`\n${passed} ok`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));
