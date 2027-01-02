import type {
  IClassKit,
  IKitClassification,
  IKitPower,
  IKitRequirement,
} from '../../db/classes/classKit.d';
import { SKILL_ATTR, skillSpelledIn } from '../creation';
import { fold, slugify } from '../raceDoc/text';
import type { AttributeKey } from '../stats';
import { classificationProblems, isText } from './activation';
import { readLimits } from './limits';
import type { IClassDocIssue, IClassOverlay } from './types';

const ATTRIBUTE_ABBR: Record<AttributeKey, string> = {
  str: 'FOR',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};

/** Everything the document says inside one power. */
const textOfPower = (power: IKitPower) =>
  [
    power.name,
    ...power.tags,
    // Fields the document gives in their own column or labelled line.
    power.type ?? '',
    power.trigger ?? '',
    power.duration ?? '',
    power.range ?? '',
    power.limitNote ?? '',
    ...power.costs.map((c) => c.text),
    ...(power.requires ?? []).flatMap((r) => (r.kind === 'text' ? r.text : [])),
    power.summary ?? '',
    power.description,
    ...(power.tables ?? []).flatMap((t) => [t.head, ...t.rows].flat()),
  ].join('\n');

const loosely = (text: string) => fold(text.replace(/\s+/g, ' '));

const tableOf = (power: IKitPower, heading: RegExp) =>
  power.tables?.find((t) => t.head.some((h) => heading.test(h)))?.rows ?? [];

/** "3–6 | 0 e 1º" → from level 3, up to the 1st circle. */
const castingCircles = (power: IKitPower) =>
  tableOf(power, /círculos disponíveis/i).flatMap((row) => {
    const fromLevel = Number(/\d+/.exec(row[0] ?? '')?.[0]);
    const open = [...(row[1] ?? '').matchAll(/(\d)º/g)].map((m) => +m[1]);
    return fromLevel && open.length
      ? [{ fromLevel, maxCircle: Math.max(...open) }]
      : [];
  });

/** Reference costs, indexed by circle. */
const castingCosts = (power: IKitPower) =>
  tableOf(power, /custo de refer[êe]ncia/i).map(
    (row) => Number(/\d+/.exec(row[1] ?? '')?.[0]) || 0
  );

const CLASSIFICATION = [
  'activations',
  'activationMode',
  'activationVariesBy',
  'feature',
] as const;

type TPowerEntry = NonNullable<IClassOverlay['powers']>[number];

/** A record, so a field added to the type cannot be left out. */
const POWER_FIELDS: Record<keyof TPowerEntry, true> = {
  ref: true,
  quote: true,
  limits: true,
  activations: true,
  activationMode: true,
  activationVariesBy: true,
  feature: true,
  trigger: true,
  duration: true,
  range: true,
  limitNote: true,
  improves: true,
  repeatable: true,
  costsExplained: true,
  generalPicks: true,
  retrainByLevel: true,
};

/** Replaces the label's reading as a whole, and only when it is all valid. */
function applyClassification(
  power: IKitPower,
  entry: IKitClassification,
  fail: (message: string) => void
) {
  const declared = CLASSIFICATION.filter((field) => entry[field] !== undefined);
  if (!declared.length) return;
  const problems = classificationProblems(entry);
  if (problems.length) return problems.forEach(fail);
  for (const field of CLASSIFICATION) delete power[field];
  Object.assign(
    power,
    Object.fromEntries(declared.map((field) => [field, entry[field]]))
  );
}

/**
 * Takes a remark to whoever registers the class out of the texts the player
 * reads (class info, rules and archetype text, never an ability) into the
 * notes.
 */
function moveToStaff(kit: IClassKit, quote: string) {
  let found = false;
  const cut = (section: string, texts: string[]) =>
    texts.flatMap((text) => {
      if (!text.includes(quote)) return [text];
      found = true;
      kit.notes.push({ section, text: quote });
      const rest = text
        .split(quote)
        .join('')
        .replace(/ {2,}/g, ' ')
        .replace(/ +$/gm, '')
        .trim()
        // A label whose whole text was cut goes with it.
        .replace(/(^|\. )\p{Lu}[\p{L} ]{0,30}:$/u, '$1')
        .trim();
      return rest && rest !== '-' ? [rest] : [];
    });
  kit.sharedRules = cut('regras', kit.sharedRules);
  for (const row of kit.info) {
    row.value = cut('info', [row.value])[0] ?? '';
  }
  for (const a of kit.archetypes) {
    a.description = cut(`archetype:${a.id}`, a.description);
  }
  return found;
}

/**
 * Applies the overlay; every entry must quote text the document really has, and
 * an entry about one power must quote that power's own text.
 */
export function applyOverlay(
  kit: IClassKit,
  overlay: IClassOverlay,
  source: string,
  issues: IClassDocIssue[]
) {
  const fail = (where: string, message: string) =>
    issues.push({ level: 'error', where, message });
  const quoted = (where: string, quote: string, power?: IKitPower) => {
    if (typeof quote !== 'string' || !quote.trim() || !source.includes(quote)) {
      fail(where, `Trecho citado não existe no documento: "${quote}"`);
      return false;
    }
    if (power && !loosely(textOfPower(power)).includes(loosely(quote))) {
      fail(where, `Trecho citado não está em "${power.name}": "${quote}"`);
      return false;
    }
    return true;
  };
  // "P95", or "power:<id>" for a power the document did not number.
  const byRef = (ref: string) =>
    kit.powers.find((p) => p.ref === ref || `power:${p.id}` === ref);
  const archetypeOf = (id: string) => kit.archetypes.find((a) => a.id === id);
  const pieceOf = (target: string) => {
    if (target.startsWith('archetype:')) return archetypeOf(target.slice(10));
    if (target.startsWith('stance:')) {
      return kit.stances.find((s) => s.id === target.slice(7));
    }
    if (target.startsWith('nivel:')) {
      return kit.progression.find((l) => l.level === Number(target.slice(6)));
    }
    return byRef(target);
  };

  if (overlay.archetypeLevel) {
    const { level, quote } = overlay.archetypeLevel;
    if (quoted('archetypeLevel', quote)) kit.archetypeLevel = level;
  }
  if (overlay.stanceSwitch && kit.stanceSwitch) {
    const { type, quote } = overlay.stanceSwitch;
    if (quoted('stanceSwitch', quote)) kit.stanceSwitch.type = type;
  }

  if (overlay.creation) {
    const { savingThrows, skills, equipment, gil } = overlay.creation;
    const quotes = [
      savingThrows.quote,
      skills.quote,
      ...equipment.quotes,
      gil.quote,
    ];
    const found = quotes.map((quote) => quoted('creation', quote));
    for (const name of skills.list) {
      if (!skillSpelledIn(name, skills.quote)) {
        fail('creation', `Perícia "${name}" não está no trecho citado.`);
      }
    }
    if (!gil.quote.includes(String(gil.amount))) {
      fail('creation', 'O gil não está no trecho citado.');
    }
    const written = loosely(equipment.quotes.join(' '));
    for (const choice of equipment.extraChoices ?? []) {
      if (choice.options.length < 2) {
        fail('creation', `"${choice.label}" precisa de duas opções ou mais.`);
      }
      for (const option of choice.options) {
        if (!written.includes(loosely(option))) {
          fail('creation', `Opção "${option}" não está no trecho citado.`);
        }
      }
    }
    for (const option of equipment.grants.flatMap((g) => g.byName ?? [])) {
      if (!written.includes(loosely(option))) {
        fail('creation', `Opção "${option}" não está no trecho citado.`);
      }
    }
    if (found.every(Boolean)) {
      kit.creation = {
        savingThrows: {
          fixed: savingThrows.fixed,
          choose: savingThrows.choose,
        },
        skills: { count: skills.count, list: skills.list },
        equipment: {
          grants: equipment.grants,
          extras: equipment.extras,
          ...(equipment.extraChoices
            ? { extraChoices: equipment.extraChoices }
            : {}),
        },
        gil: gil.amount,
      };
    }
  }

  for (const entry of overlay.requirements ?? []) {
    if (!quoted(entry.target, entry.quote, byRef(entry.target))) continue;
    const piece = pieceOf(entry.target);
    if (!piece || !('requires' in piece || byRef(entry.target))) {
      fail(entry.target, 'Alvo do requisito não existe.');
      continue;
    }
    const holder = piece as { requires?: IKitRequirement[] };
    holder.requires = [...(holder.requires ?? []), entry.requirement];
  }

  for (const { id, dc, quote } of overlay.archetypeDc ?? []) {
    const where = `archetype:${id}`;
    if (!quoted(where, quote)) continue;
    const archetype = archetypeOf(id);
    if (!archetype) fail(where, 'Alvo da CD não existe.');
    else if (archetype.dc) fail(where, 'O documento já traz a linha de CD.');
    else if (
      (dc.match(/\b(FOR|DES|CON|INT|SAB|CAR)\b/g) ?? []).some(
        (abbr) => !quote.includes(abbr)
      )
    ) {
      fail(where, `Atributo da CD não está no trecho citado: "${dc}"`);
    } else archetype.dc = dc;
  }

  for (const { id, quote, ...rule } of overlay.archetypeEnergy ?? []) {
    const where = `archetype:${id}`;
    if (!quoted(where, quote)) continue;
    const archetype = archetypeOf(id);
    if (!archetype) {
      fail(where, 'Alvo do dado de energia não existe.');
      continue;
    }
    // Its presentation and its own pieces (the rule may be a numbered one).
    const own = [
      ...archetype.description,
      ...archetype.notes,
      ...kit.powers.filter((p) => p.archetypeId === id).map(textOfPower),
    ].join('\n');
    if (!loosely(own).includes(loosely(quote))) {
      fail(where, `Trecho citado não está em "${archetype.name}": "${quote}"`);
    } else if (
      !new RegExp(`\\b${rule.die}\\b`).test(quote) ||
      !new RegExp(`\\b(?:nível |N)${rule.fromLevel}\\b`).test(quote) ||
      !quote.includes(ATTRIBUTE_ABBR[rule.attribute])
    ) {
      fail(where, 'Dado, nível ou atributo fora do trecho citado.');
    } else archetype.energy = [...(archetype.energy ?? []), rule];
  }

  for (const { id, die, quote } of overlay.archetypeHitDie ?? []) {
    const where = `archetype:${id}`;
    if (!quoted(where, quote)) continue;
    const archetype = archetypeOf(id);
    if (!archetype) fail(where, 'Alvo do Dado de Vida não existe.');
    else if (
      !new RegExp(`\\b${die}\\b`).test(quote) ||
      !loosely(quote).includes(loosely(archetype.name))
    ) {
      fail(where, 'Dado de Vida ou arquétipo fora do trecho citado.');
    } else archetype.hitDie = die;
  }

  for (const { id, ref, quote, ...grant } of overlay.archetypeProficiencies ??
    []) {
    const where = `archetype:${id}`;
    const power = byRef(ref);
    const archetype = archetypeOf(id);
    // The archetype's own text may state what `ref` only dates.
    const stated = archetype?.description.some((t) =>
      loosely(t).includes(loosely(quote))
    );
    if (!quoted(where, quote, stated ? undefined : power)) continue;
    if (!archetype || power?.archetypeId !== id) {
      fail(where, 'Alvo da proficiência não existe.');
    } else if (!!grant.skill === !!grant.list) {
      fail(where, `${ref}: informe a perícia OU a linha da lista.`);
    } else if (grant.skill && !SKILL_ATTR[grant.skill]) {
      fail(where, `"${grant.skill}" não é uma das perícias.`);
    } else if (
      !/proficiên|proficiente/i.test(quote) ||
      (grant.skill && !skillSpelledIn(grant.skill, quote))
    ) {
      fail(where, `Proficiência fora do trecho citado: "${quote}"`);
    } else {
      archetype.proficiencies = [
        ...(archetype.proficiencies ?? []),
        { powerId: power.id, ...grant },
      ];
    }
  }

  if (overlay.classEnergy) {
    const { quote, ...rule } = overlay.classEnergy;
    if (quoted('classEnergy', quote)) {
      if (
        !new RegExp(`(?<![a-z])${rule.die}\\b`).test(quote) ||
        !quote.includes(ATTRIBUTE_ABBR[rule.attribute])
      ) {
        fail('classEnergy', 'Dado ou atributo fora do trecho citado.');
      } else kit.energy = [rule];
    }
  }

  if (overlay.faith) {
    const { quote, bonuses, ...rule } = overlay.faith;
    if (quoted('faith', quote)) {
      if (
        !quote.includes(ATTRIBUTE_ABBR[rule.attribute]) ||
        !quote.includes(String(rule.base))
      ) {
        fail('faith', 'Base ou atributo fora do trecho citado.');
      } else {
        const found = (bonuses ?? []).flatMap((bonus) => {
          const power = byRef(bonus.ref);
          if (!power) fail(bonus.ref, 'Habilidade não existe.');
          else if (
            quoted(bonus.ref, bonus.quote, power) &&
            bonus.quote.includes(String(bonus.amount))
          ) {
            return [{ powerId: power.id, amount: bonus.amount }];
          } else fail(bonus.ref, 'Bônus de Fé fora do trecho citado.');
          return [];
        });
        kit.faith = { ...rule, ...(found.length ? { bonuses: found } : {}) };
      }
    }
  }

  if (overlay.classCasting) {
    const { quote, circlesQuote, knownQuote, ...rule } = overlay.classCasting;
    const where = 'classCasting';
    if ([quote, circlesQuote, knownQuote].every((q) => quoted(where, q))) {
      if (!quote.includes(ATTRIBUTE_ABBR[rule.attribute])) {
        fail(where, 'Atributo de conjuração fora do trecho citado.');
      } else kit.casting = { ...rule, list: 'class' };
    }
  }

  for (const entry of overlay.archetypeCasting ?? []) {
    const where = `archetype:${entry.id}`;
    const power = byRef(entry.ref);
    if (!quoted(where, entry.quote, power)) continue;
    const archetype = archetypeOf(entry.id);
    if (!archetype || power?.archetypeId !== entry.id) {
      fail(where, 'Alvo da conjuração não existe.');
      continue;
    }
    if (!entry.quote.includes(ATTRIBUTE_ABBR[entry.attribute])) {
      fail(where, 'Atributo de conjuração fora do trecho citado.');
      continue;
    }
    if (
      entry.only &&
      !(
        entry.onlyQuote?.includes('Proteção') &&
        quoted(where, entry.onlyQuote, power)
      )
    ) {
      fail(where, 'Classificação de magia sem trecho citado.');
      continue;
    }
    const circles = castingCircles(power);
    if (!circles.length) {
      fail(where, `${entry.ref} não tem tabela de círculos.`);
      continue;
    }
    const referenceCosts = castingCosts(power);
    archetype.casting = {
      attribute: entry.attribute,
      circles,
      ...(entry.only ? { only: entry.only } : {}),
      ...(referenceCosts.length ? { referenceCosts } : {}),
    };
  }

  for (const { id, ref, circles, quote } of overlay.archetypeCircles ?? []) {
    const where = `archetype:${id}`;
    const power = byRef(ref);
    if (!quoted(where, quote, power)) continue;
    const archetype = archetypeOf(id);
    const own = kit.casting;
    if (!archetype || power?.archetypeId !== id || !own) {
      fail(where, 'Alvo da progressão de círculos não existe.');
      continue;
    }
    const unstated = circles.filter(
      (c) =>
        !own.circles.some(
          (o) => o.fromLevel === c.fromLevel && o.maxCircle === c.maxCircle
        ) &&
        !(
          quote.includes(`nível ${c.fromLevel}`) &&
          quote.includes(`${c.maxCircle}º`)
        )
    );
    if (unstated.length) {
      fail(where, 'Nível ou círculo fora do trecho citado.');
    } else archetype.casting = { ...own, circles };
  }

  for (const entry of overlay.powers ?? []) {
    for (const field of Object.keys(entry)) {
      if (!Object.hasOwn(POWER_FIELDS, field)) {
        fail(entry.ref, `Campo desconhecido em "powers": "${field}".`);
      }
    }
    const power = byRef(entry.ref);
    if (!quoted(entry.ref, entry.quote, power)) continue;
    if (!power) {
      fail(entry.ref, 'Habilidade não existe.');
      continue;
    }
    if (entry.limits !== undefined) {
      const limits = readLimits(entry.limits, {
        power,
        byRef,
        quoted: (quote, owner) => quoted(entry.ref, quote, owner),
        fail: (message) => fail(entry.ref, message),
      });
      if (limits?.length) power.limits = limits;
      else if (limits) delete power.limits;
    }
    applyClassification(power, entry, (message) => fail(entry.ref, message));
    for (const field of [
      'trigger',
      'duration',
      'range',
      'limitNote',
    ] as const) {
      if (entry[field] !== undefined && !isText(entry[field])) {
        fail(entry.ref, `"${field}" precisa ser um texto.`);
      }
    }
    if (isText(entry.trigger)) power.trigger = entry.trigger;
    if (isText(entry.duration)) power.duration = entry.duration;
    if (isText(entry.range)) power.range = entry.range;
    if (entry.limitNote !== undefined && isText(entry.limitNote)) {
      if (!loosely(entry.quote).includes(loosely(entry.limitNote))) {
        fail(entry.ref, 'O limite não está no trecho citado.');
      } else power.limitNote = entry.limitNote;
    }
    if (entry.retrainByLevel) {
      if (power.level === undefined) fail(entry.ref, 'Sem nível mínimo.');
      else power.retrainByLevel = true;
    }
    if (entry.repeatable) power.repeatable = entry.repeatable;
    if (entry.generalPicks) {
      const { level } = power;
      if (level === undefined || !/\bgerais\b/i.test(entry.quote)) {
        fail(entry.ref, 'Vagas extras sem nível ou fora do trecho citado.');
      } else if (
        kit.progression.some((l) => l.level === level && l.techniquePicks > 0)
      ) {
        fail(entry.ref, `A tabela já dá vaga de técnica no nível ${level}.`);
      } else power.generalPicks = entry.generalPicks;
    }
    if (entry.costsExplained) {
      power.pending = power.pending.filter(
        (p) => !p.startsWith('Custo com anotação')
      );
    }
    for (const ref of entry.improves ?? []) {
      const other = byRef(ref);
      if (!other) fail(entry.ref, `Aprimora ${ref}, que não existe.`);
      else power.improves = [...new Set([...(power.improves ?? []), other.id])];
    }
  }

  if (overlay.retrainAtCurrentLevel) {
    const { quote } = overlay.retrainAtCurrentLevel;
    if (quoted('retrainAtCurrentLevel', quote)) {
      for (const power of kit.powers) {
        if (
          (power.origin === 'general' || power.origin === 'exclusive') &&
          power.level !== undefined
        ) {
          power.retrainByLevel = true;
        }
      }
    }
  }

  if (overlay.usesDc) {
    for (const power of kit.powers) {
      if (power.archetypeId) power.usesDc = false;
    }
    for (const { ref, quote } of overlay.usesDc) {
      const power = byRef(ref);
      if (!quoted(ref, quote, power)) continue;
      if (!power?.archetypeId) {
        fail(ref, 'A CD é só de habilidade de arquétipo.');
      } else power.usesDc = true;
    }
  }

  for (const entry of overlay.choiceSets ?? []) {
    const owner = entry.powerRef ? byRef(entry.powerRef) : undefined;
    if (!quoted(entry.id, entry.quote, owner)) continue;
    let names = entry.options ?? [];
    for (const name of names) {
      // A granted skill takes the sheet's name, which the document may not use.
      const spelled =
        fold(source).includes(fold(name)) ||
        (entry.grantsSkill && skillSpelledIn(name, source));
      if (!spelled) {
        fail(entry.id, `Opção "${name}" não aparece no documento.`);
      }
    }
    if (entry.optionsFromTable) {
      const { ref, column } = entry.optionsFromTable;
      const table = byRef(ref)?.tables?.[0];
      if (!table) {
        fail(entry.id, `${ref} não tem tabela de opções.`);
        continue;
      }
      names = table.rows.map((row) => row[column]);
    }
    if (entry.powerRef && !owner) {
      fail(entry.id, `${entry.powerRef} não existe.`);
    }
    if (entry.archetypeId && !archetypeOf(entry.archetypeId)) {
      fail(entry.id, `Arquétipo "${entry.archetypeId}" não existe.`);
    }
    if (
      entry.replaces &&
      (!entry.archetypeId ||
        !kit.choiceSets.some((c) => c.id === entry.replaces && !c.archetypeId))
    ) {
      fail(
        entry.id,
        `Só um conjunto de arquétipo substitui um da classe declarado antes: "${entry.replaces}".`
      );
    }
    const pending = entry.pending ?? [];
    if (
      entry.grantsSkill &&
      !(
        (owner?.origin === 'general' || owner?.origin === 'exclusive') &&
        names.every((name) => SKILL_ATTR[name])
      )
    ) {
      fail(entry.id, 'Só a opção de uma técnica concede perícia.');
    }
    let learnsAllAt: number | undefined;
    if (entry.learnsAll) {
      const { ref, quote } = entry.learnsAll;
      const teacher = byRef(ref);
      if (quoted(entry.id, quote, teacher)) {
        if (
          !entry.archetypeId ||
          teacher?.archetypeId !== entry.archetypeId ||
          !teacher.level
        ) {
          fail(entry.id, 'Só uma habilidade do arquétipo ensina as opções.');
        } else learnsAllAt = teacher.level;
      }
    }
    if (
      entry.masteredIn &&
      !kit.choiceSets.some((c) => c.id === entry.masteredIn)
    ) {
      fail(entry.id, `Conjunto "${entry.masteredIn}" não existe antes deste.`);
    }
    for (const parent of [entry.within, entry.distinctFrom]) {
      if (parent && !kit.choiceSets.some((c) => c.id === parent)) {
        fail(entry.id, `Conjunto "${parent}" não existe antes deste.`);
      }
    }
    kit.choiceSets.push({
      ...(entry.optionsFrom ? { optionsFrom: entry.optionsFrom } : {}),
      ...(entry.within ? { within: entry.within } : {}),
      ...(entry.distinctFrom ? { distinctFrom: entry.distinctFrom } : {}),
      ...(learnsAllAt ? { learnsAllAt } : {}),
      ...(entry.masteredIn ? { masteredIn: entry.masteredIn } : {}),
      ...(entry.grantsSkill ? { grantsSkill: true } : {}),
      id: entry.id,
      name: entry.name,
      ...(entry.archetypeId ? { archetypeId: entry.archetypeId } : {}),
      ...(owner ? { powerId: owner.id } : {}),
      ...(entry.picks ? { picks: entry.picks } : {}),
      ...(entry.picksFormula ? { picksFormula: entry.picksFormula } : {}),
      ...(entry.freeText ? { freeText: true } : {}),
      ...(entry.replaces ? { replaces: entry.replaces } : {}),
      options: names.map((name) => ({ id: slugify(name), name })),
      status: pending.length ? 'pending' : 'draft',
      pending,
    });
  }

  for (const { quote, pending = [], ...resource } of overlay.resources ?? []) {
    if (!quoted(resource.id, quote)) continue;
    if (resource.archetypeId && !archetypeOf(resource.archetypeId)) {
      fail(resource.id, `Arquétipo "${resource.archetypeId}" não existe.`);
    }
    kit.resources.push({
      ...resource,
      status: pending.length ? 'pending' : 'draft',
      pending,
    });
  }

  const { unarmored, martialArts, restrictedWeapons, weaponProficiency } =
    overlay.combat ?? {};
  if (weaponProficiency) {
    const { clauses, quote } = weaponProficiency;
    const where = 'combat.weaponProficiency';
    const spelled = (name: string) =>
      new RegExp(
        fold(name) === 'marcial'
          ? '\\bmarcia(l|is)\\b'
          : `\\b${fold(name)}(s|es)?\\b`
      ).test(fold(quote));
    if (!quoted(where, quote)) {
      // already reported
    } else if (
      !clauses?.length ||
      clauses.some(
        (c) =>
          !c.training && !c.categories && !c.properties && !c.oneHandedMelee
      )
    ) {
      fail(where, 'Cláusula vazia.');
    } else if (
      clauses.some((c) => c.oneHandedMelee) &&
      !fold(quote).includes('corpo a corpo de uma mao')
    ) {
      fail(where, 'Armas de uma mão fora do trecho citado.');
    } else if (
      clauses.some((c) =>
        [...(c.training ?? []), ...(c.properties ?? [])].some(
          (name) => !spelled(name)
        )
      )
    ) {
      fail(where, 'Treino ou propriedade fora do trecho citado.');
    } else {
      kit.combat = { ...kit.combat, weaponProficiency: { clauses } };
    }
  }
  if (restrictedWeapons) {
    const { quote, ...restriction } = restrictedWeapons;
    const where = 'combat.restrictedWeapons';
    if (!quoted(where, quote)) {
      // already reported
    } else if (restriction.properties.some((p) => !quote.includes(p))) {
      fail(where, 'Propriedade fora do trecho citado.');
    } else {
      kit.combat = { ...kit.combat, restrictedWeapons: restriction };
    }
  }
  if (unarmored) {
    const { ref, setId, integrated, quote } = unarmored;
    const power = byRef(ref);
    const set = kit.choiceSets.find((c) => c.id === setId);
    const extra = integrated ? byRef(integrated.ref) : undefined;
    if (!quoted('combat.unarmored', quote, power)) {
      // already reported
    } else if (!power || !set) {
      fail('combat.unarmored', 'Poder ou escolha da defesa não existe.');
    } else if (
      integrated &&
      (!quoted('combat.unarmored', integrated.quote, extra) ||
        integrated.attributes.some(
          (k) => !integrated.quote.includes(ATTRIBUTE_ABBR[k])
        ))
    ) {
      fail('combat.unarmored', 'Fórmula integrada fora do trecho citado.');
    } else {
      kit.combat = {
        ...kit.combat,
        unarmored: {
          powerId: power.id,
          setId,
          ...(integrated && extra
            ? {
                integrated: {
                  powerId: extra.id,
                  attributes: integrated.attributes,
                },
              }
            : {}),
        },
      };
    }
  }
  if (martialArts) {
    const { ref, quote, ...weapons } = martialArts;
    const power = byRef(ref);
    const dice = power
      ? tableOf(power, /n[íi]ve(?:l|is)/i).flatMap(([levels, die]) => {
          const fromLevel = Number(/\d+/.exec(levels ?? '')?.[0]);
          return fromLevel && /^\d*d\d+$/.test(die ?? '')
            ? [{ fromLevel, dice: die }]
            : [];
        })
      : [];
    const names = [...weapons.bodyWeapons, ...weapons.weapons];
    if (!quoted('combat.martialArts', quote)) {
      // already reported
    } else if (!power || !dice.length) {
      fail('combat.martialArts', 'Tabela de dados desarmados não encontrada.');
    } else if (names.some((n) => !loosely(quote).includes(loosely(n)))) {
      fail('combat.martialArts', 'Arma fora do trecho citado.');
    } else {
      kit.combat = {
        ...kit.combat,
        martialArts: { powerId: power.id, dice, ...weapons },
      };
    }
  }

  for (const { quote } of overlay.staffOnly ?? []) {
    if (!quoted('staffOnly', quote)) continue;
    if (!moveToStaff(kit, quote)) {
      fail('staffOnly', `Trecho fora das regras e dos arquétipos: "${quote}"`);
    }
  }

  /** Pendings with no piece to hang on are only reported by the import. */
  const loose: { target: string; text: string }[] = [];
  for (const { target, text, quote } of overlay.pendings ?? []) {
    if (!quoted(target, quote, byRef(target))) continue;
    const piece = pieceOf(target);
    if (piece) piece.pending.push(text);
    else loose.push({ target, text });
  }

  // Last, so no quote above is judged against added text.
  if (overlay.roles) kit.roles = [...overlay.roles];
  for (const { ref, text } of overlay.addenda ?? []) {
    const power = byRef(ref);
    if (!power) fail(ref, 'Alvo do esclarecimento não existe.');
    else power.description = `${power.description}\n\n${text}`;
  }
  for (const rewrite of overlay.rewrites ?? []) {
    if ('info' in rewrite) {
      const row = kit.info.find((i) => i.label === rewrite.info);
      if (!row) fail(rewrite.info, 'Campo a reescrever não existe.');
      else row.value = rewrite.value;
    } else {
      const power = byRef(rewrite.limitOf);
      if (!power) fail(rewrite.limitOf, 'Alvo da reescrita não existe.');
      else power.limitNote = rewrite.value;
    }
  }
  return loose;
}
