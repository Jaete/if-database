// Espelha db/citizens/schema.ts, com os campos de vínculo e procedência no fim.
// Jogadores e cidadãos são coleções separadas de propósito: nenhuma consulta de
// uma precisa filtrar a outra.
import {
  Schema,
  type MongooseDefaultQueryMiddleware,
  type Types,
  type Query,
} from 'mongoose';
import IPlayer from './player';
import { LOCATION_MAX } from '../../lib/sheetLocation';
import PlayerEvent from '../playerProgress/playerEvents';
import HpRoll from '../playerProgress/hpRolls';
import EnergyRoll from '../playerProgress/energyRolls';
import ManaRoll from '../playerProgress/manaRolls';
import CreationRoll from '../playerProgress/creationRolls';
import {
  classIdFromUpdate,
  recountClassPlayersSafely,
} from './classPlayerCount';

// Nome, raça, gênero e classe são obrigatórios na ficha pronta; numa ficha em
// criação (`blank`, `draft`, `submitted`, `returned`) a dona os preenche aos
// poucos e a conferência passa para o envio (lib/creation.ts). Documento sem
// `status` é ficha antiga e continua exigindo tudo. Em update por query o `this`
// não é o documento: sem `status` visível, vale o caso rigoroso.
function requiredWhenApproved(this: { status?: string } | undefined) {
  return !this?.status || this.status === 'approved';
}

const PlayerSchema = new Schema<IPlayer>(
  {
    // ── Identidade ──
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: requiredWhenApproved },
    race: { type: String, required: requiredWhenApproved },
    gender: { type: String, required: requiredWhenApproved },
    sex: { type: String, enum: ['M', 'F'] },
    class: { type: String, required: requiredWhenApproved },
    age: { type: String },
    height: { type: String },
    family: { type: String },
    kingdom: { type: String },
    clan: { type: String },
    deity: { type: String },
    divinePick: {
      type: { deity: { type: String }, skill: { type: String } },
      _id: false,
    },

    // ── Geral (herdado de ICreature) ──
    size: { type: String },
    type: { type: String },
    alignment: { type: String },
    rarity: { type: String },
    icon: { type: String },
    image: { type: String },
    subtitle: { type: String },
    description: { type: String },

    // ── Combate (simplificado para cidadãos) ──
    combat: {
      ac: { type: Schema.Types.Mixed },
      hp: { type: Schema.Types.Mixed },
      speed: { type: Schema.Types.Mixed },
      // A conta da CA da ficha de jogador (lib/combatMath.ts). Sem estas
      // declarações o Mongoose descarta o campo na escrita, em silêncio.
      acAdjustments: { type: Schema.Types.Mixed },
      acOverride: { type: Schema.Types.Mixed },
      acLegacyAck: { type: Boolean },
    },

    // ── Atributos (valor único, sem breakdown — compatibilidade) ──
    stats: {
      str: { type: String },
      dex: { type: String },
      con: { type: String },
      int: { type: String },
      wis: { type: String },
      cha: { type: String },
    },

    // ── Atributos com breakdown (Valor / +Raça / +Classe / Total / Mod) ──
    playerStats: { type: Schema.Types.Mixed },

    // ── Progressão ──
    level: { type: Number },
    experience: { type: Schema.Types.Mixed },

    // ── Recursos ──
    chi: { type: Schema.Types.Mixed },
    mana: { type: Schema.Types.Mixed },
    // Spent points and staff overrides only (lib/classRules/faith.ts).
    faith: { type: Schema.Types.Mixed },
    // Spent points and staff override only (lib/classRules/fragments.ts).
    fragments: { type: Schema.Types.Mixed },
    // Server bookkeeping of the two above (lib/levelUpKit.ts `held`).
    reserveHeld: { type: Schema.Types.Mixed },
    proficiencyBonus: { type: Number },

    // ── Proficiências ──
    proficiencies: { type: Schema.Types.Mixed },

    // ── Habilidades (classe, raciais, antecedente) ──
    abilities: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],

    // ── Defesas ──
    // Mesma forma do schema de monstro. Sem esta declaração o Mongoose descartava
    // em silêncio o que o formulário de cidadão já enviava.
    defenses: {
      vulnerabilities: [{ type: String }],
      resistances: [{ type: String }],
      damageImmunities: [{ type: String }],
      conditionImmunities: [{ type: String }],
    },

    // ── Sentidos, idiomas e demais blocos herdados de ICreature ──
    // Mesmo caso das defesas acima. Um caminho não declarado não é apagado do
    // documento já gravado, mas o Mongoose o remove em silêncio do PAYLOAD de
    // escrita: sem estas declarações o valor podia ser lido e exibido, e nunca
    // editado — a gravação não acontecia, sem erro nenhum.
    senses: {
      passivePerception: { type: Number },
      darkvision: { type: Number },
      blindsight: { type: Number },
      tremorsense: { type: Number },
      truesight: { type: Number },
    },
    languages: [{ type: String }],
    traits: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],

    // ── Profissões ──
    professions: { type: Schema.Types.Mixed },

    // ── Ações ──
    actions: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],
    bonusActions: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],
    reactions: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],
    legendaryActions: [
      {
        name: { type: String },
        description: { type: String },
      },
    ],

    // ── Procedência da regra ──
    source: {
      book: { type: String },
      page: { type: Number },
    },

    // ── Conjuração (foco em jogador) ──
    classId: {
      type: Schema.Types.ObjectId,
      ref: 'CharacterClass',
      index: true,
    },

    playerSpellcasting: { type: Schema.Types.Mixed },

    // A escolha de arquétipo: `{ slug, features: [] }`. Mixed pelo mesmo motivo
    // do bloco acima — o que a ficha guarda é escolha, e o que dá forma a ela
    // é a tabela da classe, não este schema.
    archetype: { type: Schema.Types.Mixed },

    // A raça no códice e a escolha dentro dela (`ICitizenRaceChoice`). Mixed
    // pelo mesmo motivo do arquétipo: a forma da escolha vem da raça.
    raceId: { type: Schema.Types.ObjectId, ref: 'Race', index: true },
    raceChoice: { type: Schema.Types.Mixed },

    // Os talentos escolhidos: `[{ key, level, name }]`. Mixed como o arquétipo:
    // o resto (escopo, descrição, pré-requisito) sai do catálogo na leitura.
    talents: { type: Schema.Types.Mixed },
    // O que o jogador fez com cada marco geral: `[{ level, use }]`, com `use`
    // 'attribute' ou 'talent'. Só a escolha; os marcos vêm da classe.
    talentMilestones: { type: Schema.Types.Mixed },
    archetypeOrTalent: { type: Schema.Types.Mixed },

    // ── Criação da ficha ──
    // `status` conduz a ficha da criação à aprovação; ausente = ficha antiga.
    // `creation` e `review` são Mixed pelo mesmo motivo do arquétipo, e só
    // services/creation.service.ts escreve neles.
    status: {
      type: String,
      enum: ['blank', 'draft', 'submitted', 'returned', 'approved'],
      index: true,
    },
    creation: { type: Schema.Types.Mixed },
    // `{ slug, by }` and `{ slug | null, by }` (lib/crossEvolution.ts). Written
    // only by the creation services and the staff edit.
    originCity: { type: Schema.Types.Mixed },
    crossEvolution: { type: Schema.Types.Mixed },
    review: { type: Schema.Types.Mixed },

    // ── Subida de nível ──
    // O que o dono escolheu e selou em cada nível (`ILevelLock`), as
    // características escolhidas entre opções (`IFeatureChoiceRecord`) e as
    // novidades que ainda aparecem marcadas (`INovelty`). Mixed pelo mesmo
    // motivo do arquétipo: o que dá forma a isso é a tabela da classe. Só os
    // serviços de nível escrevem aqui (ver services/levelUp.service.ts).
    levelLocks: { type: Schema.Types.Mixed },
    featureChoices: { type: Schema.Types.Mixed },
    // As escolhas das listas da classe (`ICatalogPick`: Técnicas de Investida,
    // Formas de Fúria…). Só os serviços de nível escrevem aqui; a leitura as
    // resolve em habilidades.
    catalogPicks: { type: Schema.Types.Mixed },
    // As respostas às concessões de talento com escolha (`IGrantPick`: Estilo
    // do Atirador…). Só os serviços de nível escrevem aqui; a leitura as
    // resolve em talentos concedidos (lib/grantedTalents.ts).
    grantPicks: { type: Schema.Types.Mixed },
    // As respostas às características de classe que mandam escolher algo que
    // não é talento (`IFeaturePick`: a arma inicial do Armeiro…). `feature` é a
    // `featureKey` do nome. Só os serviços de nível escrevem aqui; a leitura as
    // resolve em habilidades.
    featurePicks: { type: Schema.Types.Mixed },
    // Class 2.0 choices (`IClassPicks`). Only the level and creation services
    // write here; the read resolves them into abilities.
    classPicks: { type: Schema.Types.Mixed },
    novelties: { type: Schema.Types.Mixed },

    // ── Equipamento (slots + mochila + moedas) ──
    // Os slots são Mixed porque existem em três formas no banco: a string crua
    // que este schema declarava antes, o objeto { name, description } e a cópia
    // de item do catálogo. readSlot() (lib/sheetItems.ts) lê as três; tipar
    // como String aqui descartaria o resto.
    equipment: {
      head: { type: Schema.Types.Mixed },
      torso: { type: Schema.Types.Mixed },
      legs: { type: Schema.Types.Mixed },
      feet: { type: Schema.Types.Mixed },
      hand: { type: Schema.Types.Mixed },
      offhand: { type: Schema.Types.Mixed },
      accessory1: { type: Schema.Types.Mixed },
      accessory2: { type: Schema.Types.Mixed },
      gil: { type: Number },
      // O texto antigo da mochila, hoje "Anotações".
      backpack: { type: String },
      // Linhas de inventário `{ itemId, snapshot, qty, refine?, customName? }`.
      // Cada espaço acima, quando é de ficha nova, guarda `{ itemId, snapshot,
      // refine, customName? }` (ver lib/sheetItems.ts).
      inventory: { type: Schema.Types.Mixed },
    },

    // ── Aparência e História ──
    appearance: { type: String },
    backstory: { type: String },

    // Preferências de narração da pessoa, em texto livre. Ver ICitizen.
    narrationStyle: { type: String },

    // Current location as free text; only the staff writes it (lib/sheetLocation).
    location: { type: String, maxlength: LOCATION_MAX },

    // ── Vínculo com o jogador (a pessoa) e procedência da ficha ──
    ownerForumUserId: { type: Number, index: true },
    ownerUsername: { type: String, index: true },
    forumTopicUrl: { type: String },
    importedAt: { type: Date },
  },
  {
    // `updatedAt` é o que permite detectar edição concorrente entre dois
    // admins olhando a mesma ficha embutida no fórum.
    timestamps: true,
  }
);

PlayerSchema.set('collection', 'players');

/**
 * Remove, antes de gravar, as magias que vieram do grimório.
 *
 * A leitura funde as magias de `playerSpellcasting.spellRefs` dentro de
 * `spellLevels`, para que a ficha as renderize sem saber que existe um
 * grimório. O preço é que elas voltam no corpo do próximo save — e gravá-las
 * transformaria silenciosamente cada vínculo numa cópia embutida, desfazendo
 * a razão de a magia ser uma entidade própria.
 *
 * Isto mora no model, e não nas rotas, porque hoje há dois caminhos de escrita
 * de jogador (a ficha embutida e o formulário do app) e esquecer um deles
 * corromperia os dados em silêncio. `spellId` só existe em magia resolvida,
 * então a remoção não alcança as cópias legítimas das fichas antigas.
 */
function stripLinkedSpells(update: Record<string, unknown> | undefined) {
  if (!update) return;
  const target = (update.$set ?? update) as Record<string, unknown>;
  const casting = target.playerSpellcasting as
    | { spellLevels?: { spells?: { spellId?: string }[] }[] }
    | undefined;
  if (!casting?.spellLevels) return;

  casting.spellLevels = casting.spellLevels.map((level) => ({
    ...level,
    spells: (level.spells ?? []).filter((spell) => !spell.spellId),
  }));
}

PlayerSchema.pre('findOneAndUpdate', function stripOnUpdate() {
  stripLinkedSpells(this.getUpdate() as Record<string, unknown>);
});

PlayerSchema.pre('updateOne', function stripOnUpdateOne() {
  stripLinkedSpells(this.getUpdate() as Record<string, unknown>);
});

// ── Contador de jogadores por classe (`playerCount`) ──
//
// Mora no model pelo mesmo motivo do strip acima: há vários caminhos de
// escrita de jogador (a ficha embutida, o formulário do app, os scripts de
// importação e vínculo), e um contador que dependesse de cada rota lembrar de
// atualizá-lo ficaria errado no primeiro que esquecesse.

// Criação e `save()` de documento. Num documento que já existia, o valor
// anterior de `classId` não fica disponível aqui; esse caso reconta todas.
PlayerSchema.pre('save', function markClassChange() {
  this.$locals.recountClass = this.isNew
    ? this.classId
      ? [this.classId]
      : false
    : this.isModified('classId')
      ? 'all'
      : false;
});

PlayerSchema.post('save', async function recountOnSave() {
  const target = this.$locals.recountClass as unknown[] | 'all' | false;
  if (!target) return;
  await recountClassPlayersSafely(target === 'all' ? undefined : target);
});

PlayerSchema.post('insertMany', async function recountOnInsertMany(docs) {
  // A tipagem do Mongoose declara o resultado como o model; em runtime é a
  // lista dos documentos inseridos.
  const inserted = docs as unknown as { classId?: unknown }[];
  const ids = inserted.map((d) => d.classId);
  if (ids.some(Boolean)) await recountClassPlayersSafely(ids);
});

// Updates e deletes por query. O `pre` guarda as classes de ANTES (as fichas
// que a query alcança), o `post` reconta essas mais a de destino — que é o que
// cobre a troca de classe, quando as duas pontas mudam de número.
const affectedClasses = new WeakMap<object, unknown[]>();

type PlayerQuery = Query<unknown, IPlayer>;

async function rememberClassesBefore(query: PlayerQuery, extra?: unknown) {
  const before = await query.model.distinct('classId', query.getFilter());
  affectedClasses.set(query, extra ? [...before, extra] : before);
}

async function recountRemembered(query: PlayerQuery) {
  const ids = affectedClasses.get(query);
  if (!ids) return;
  affectedClasses.delete(query);
  await recountClassPlayersSafely(ids);
}

const UPDATES: MongooseDefaultQueryMiddleware[] = [
  'findOneAndUpdate',
  'findOneAndReplace',
  'updateOne',
  'updateMany',
  'replaceOne',
];
const DELETES: MongooseDefaultQueryMiddleware[] = [
  'findOneAndDelete',
  'deleteOne',
  'deleteMany',
];

PlayerSchema.pre<PlayerQuery>(UPDATES, async function captureOnUpdate() {
  // Renomear a classe (`updateMany({ classId }, { class })`) e quase todo save
  // de ficha não tocam no vínculo: nada a contar.
  const change = classIdFromUpdate(
    this.getUpdate() as Record<string, unknown> | null
  );
  if (change.touched) await rememberClassesBefore(this, change.value);
});

// Cascata como no SQL: apagou a ficha, apagam-se os dados de progresso dela:
// `playerevents` (histórico de XP e nível), `hprolls`, `energyrolls`, `manarolls` e `creationrolls`. A auditoria da ficha (`sheetaudits`) NÃO entra: ela
// guarda o retrato da exclusão de propósito.
//
// O `pre` anota as fichas que a query alcança; o `post` confere quais sumiram de
// fato (um `deleteOne` com filtro largo apaga só uma) e só limpa os dados dessas.
const doomedPlayers = new WeakMap<object, unknown[]>();

async function rememberPlayersBefore(query: PlayerQuery) {
  doomedPlayers.set(
    query,
    await query.model.distinct('_id', query.getFilter())
  );
}

async function cascadeProgressOfGone(query: PlayerQuery) {
  const ids = doomedPlayers.get(query);
  if (!ids) return;
  doomedPlayers.delete(query);
  if (!ids.length) return;
  try {
    const alive = new Set(
      (await query.model.distinct('_id', { _id: { $in: ids } })).map(String)
    );
    const gone = ids.filter((id) => !alive.has(String(id)));
    if (gone.length) {
      const filter = { playerId: { $in: gone as Types.ObjectId[] } };
      await Promise.all([
        PlayerEvent.deleteMany(filter),
        HpRoll.deleteMany(filter),
        EnergyRoll.deleteMany(filter),
        ManaRoll.deleteMany(filter),
        CreationRoll.deleteMany(filter),
      ]);
    }
  } catch (error) {
    // A ficha já foi apagada: falhar aqui só deixa dados órfãos, que um
    // próximo passe de limpeza alcança. Não derruba a exclusão.
    console.error('Cascade of player progress failed:', error);
  }
}

PlayerSchema.pre<PlayerQuery>(DELETES, async function captureOnDelete() {
  await rememberClassesBefore(this);
  await rememberPlayersBefore(this);
});

PlayerSchema.post<PlayerQuery>(
  [...UPDATES, ...DELETES],
  async function recountOnQuery() {
    await recountRemembered(this);
  }
);

PlayerSchema.post<PlayerQuery>(DELETES, async function cascadeOnDelete() {
  await cascadeProgressOfGone(this);
});

export default PlayerSchema;
