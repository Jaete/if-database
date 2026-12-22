/**
 * Escolhas de criação das raças 2.0, numa tabela única: o que cada raça,
 * sub-raça ou evolução concede/pergunta na criação do personagem.
 *
 * Lida por DOIS scripts, para a reimportação não desfazer o remendo:
 *   - scripts/importRacasV2.ts aplica a tabela sobre o que o parser leu;
 *   - scripts/applyRaceCreationChoices.ts aplica sobre o banco, só nestes campos.
 *
 * O conteúdo vem SÓ dos documentos de novas-racas/ (cada bloco cita a seção).
 * Chaves: slug da raça → slug da sub-raça / evolução (os slugs do banco).
 *
 * `creationGrants` segue a notação de lib/raceRules.ts (`parseCreationGrants`):
 *   pericias:N(A|B|C)=Rótulo   — N perícias de uma lista fechada
 *   versatil:N(A|ferramenta)=… — perícia da lista OU um tipo (ferramenta, instrumento, idioma)
 *   fixa:Perícia=Rótulo        — perícia concedida, sem escolha
 *     +expertise               — a característica dá Especialização (Afinidade Mística)
 *     +duplicada               — Especialização se já vier de outra fonte (Sabedoria da Natureza)
 */

import {
  CREATION_CHOICE as CREATION,
  type IChoiceOption,
  type IRaceChoices,
} from '../../lib/raceDoc/choices';

const option = (name: string, description: string): IChoiceOption => ({
  name,
  description,
});

export const RACE_CREATION_CHOICES: Record<string, IRaceChoices> = {
  // Draconatos, "Linhagens dracônicas" e "Sopro Ancestral".
  draconatos: {
    lineageSlugs: {
      Rubra: 'rubra',
      Azul: 'azul',
      Verde: 'verde',
      Branca: 'branca',
      Prateada: 'prateada',
      Negra: 'negra',
      Dourada: 'dourada',
      Bronzeada: 'bronzeada',
      Glacial: 'glacial',
    },
    traits: [
      {
        name: 'Sopro Ancestral',
        choice: CREATION,
        options: [
          option('Cone de 4 m', 'O sopro atinge um cone de 4 m.'),
          option('Linha de 9 m', 'O sopro atinge uma linha de 9 m.'),
        ],
      },
    ],
  },

  // Humanos: "Versatilidade Adaptativa" (base) e Meridianos (sub-raça).
  humanos: {
    creationGrants: 'versatil:1=Versatilidade Adaptativa',
    subraces: {
      'humanos-comuns': {
        creationGrants: 'pericias:1=Variedade Genética',
        traits: [
          {
            name: 'Sociabilidade Inata',
            choice: CREATION,
            options: [
              option(
                'Persuasão',
                'Vantagem nos testes realizados com a perícia Persuasão.'
              ),
              option(
                'Enganação',
                'Vantagem nos testes realizados com a perícia Enganação.'
              ),
              option(
                'Intuição',
                'Vantagem nos testes realizados com a perícia Intuição.'
              ),
            ],
          },
        ],
      },
    },
  },

  // Orcs: Gorvash (Aptidão Selvagem) e Lamashgar (Herança Deformada).
  orcs: {
    subraces: {
      gorvash: {
        creationGrants:
          'pericias:1(Atletismo|Sobrevivência|Intimidação)=Aptidão Selvagem',
      },
      lamashgar: {
        traits: [
          {
            name: 'Herança Deformada',
            choice: CREATION,
            options: [
              option(
                'Garras',
                'Ataque natural de 1D6 de dano Cortante + modificador de FOR.'
              ),
              option(
                'Chifres',
                'Ataque natural de 1D6 de dano Perfurante + modificador de FOR.'
              ),
              option(
                'Olhos Sombrios',
                'Visão na escuridão natural até 18 metros.'
              ),
            ],
          },
        ],
      },
    },
  },

  // Fadas: "Aptidão Mágica" (base), Afinidade Mística (Aelírias), Ouro de Tolo
  // e O Mundo é dos Espertos (Leprechauns).
  fadas: {
    creationGrants: 'fixa:Arcanismo=Aptidão Mágica',
    subraces: {
      aelirias: {
        creationGrants: 'fixa:Arcanismo+expertise=Afinidade Mística',
      },
      leprechauns: {
        creationGrants:
          'pericias:1(Prestidigitação|Enganação|Persuasão)=O Mundo é dos Espertos',
        traits: [
          {
            name: 'Ouro de Tolo',
            choice: CREATION,
            options: [
              option(
                'Inteligência',
                'A magia usa Inteligência como atributo de conjuração.'
              ),
              option(
                'Carisma',
                'A magia usa Carisma como atributo de conjuração.'
              ),
            ],
          },
        ],
      },
    },
  },

  // Anões: as aptidões de profissão (pendentes) e a Aptidão Refinada.
  anoes: {
    subraces: {
      fornbardun: {
        traits: [
          {
            name: 'Aptidão das Forjas',
            choice: CREATION,
            status: 'pending',
            options: [
              option(
                'Ferraria',
                'Aptidão relacionada à Ferraria. Regulamentação pendente do sistema de Profissões.'
              ),
              option(
                'Armaria',
                'Aptidão relacionada à Armaria. Regulamentação pendente do sistema de Profissões.'
              ),
              option(
                'Cervejaria',
                'Aptidão relacionada à Cervejaria. Regulamentação pendente do sistema de Profissões.'
              ),
            ],
          },
        ],
      },
      skaldurun: {
        traits: [
          {
            name: 'Aptidão Subterrânea',
            choice: CREATION,
            status: 'pending',
            options: [
              option(
                'Mineração',
                'Aptidão relacionada à Mineração. Regulamentação pendente do sistema de Profissões.'
              ),
              option(
                'Construção',
                'Aptidão relacionada à Construção. Regulamentação pendente do sistema de Profissões.'
              ),
            ],
          },
        ],
      },
      veldurun: {
        creationGrants:
          'versatil:1(Prestidigitação|ferramenta)=Aptidão Refinada',
      },
    },
  },

  // Elfos: "Sabedoria da Natureza" (base) e Alpinismo (Aerinthalas).
  elfos: {
    creationGrants: 'fixa:Sobrevivência+duplicada=Sabedoria da Natureza',
    subraces: {
      aerinthalas: { creationGrants: 'fixa:Atletismo=Alpinismo' },
    },
    evolutions: {
      // "Aptidões Sublimes": mais dois pontos, distribuídos pela staff.
      'alto-elfo': {
        abilityScoreIncrease: '+2 adicionais (distribuição pela staff)',
      },
    },
  },

  // Centauros, "Linhagens familiares".
  centauros: {
    subraces: {
      ekkarion: {
        familyLineExamples: [
          'Cavalo frisão',
          'Cavalo árabe',
          'Pônei',
          'Zebra',
          'Asno',
        ],
      },
      cervalis: { familyLineExamples: ['Rena', 'Alce', 'Cervo-vermelho'] },
      taurakar: {
        familyLineExamples: [
          'Bovino doméstico (vaca ou touro)',
          'Bisão',
          'Búfalo',
          'Iaque',
        ],
      },
      kaprani: { familyLineExamples: ['Carneiro', 'Cabra-montês', 'Íbex'] },
      dromari: { familyLineExamples: ['Camelo-bactriano', 'Dromedário'] },
    },
  },
};

/**
 * Sugestões de linhagem familiar das raças ANTIGAS (não `managed`): só este
 * campo é gravado nelas, sem tocar no resto. Exemplos dados pela mesa.
 */
export const LEGACY_FAMILY_LINE_EXAMPLES: {
  race: string;
  subrace?: string;
  examples: string[];
}[] = [
  { race: 'yokais', subrace: 'yokai-caninos', examples: ['Golden Retriever'] },
  { race: 'ninfas', subrace: 'driades', examples: ['Cerejeira'] },
  { race: 'moogles', examples: ['Pelagem', 'Formato do pompom'] },
];
