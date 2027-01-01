// Static copy of the opening post of the forum topic (p237): the group
// paragraphs and the summary, literal, typos included. Not fetched at runtime.
import type { TDeityCategory } from '../../db/deities/deity';

export const DEITY_TOPIC_URL =
  'https://isekaifantasy.forumbrasil.net/t72-deuses';

export interface IRosterDeity {
  name: string;
  epithet?: string;
  subtitle: string;
}

export interface IRosterGroup {
  category: TDeityCategory;
  title: string;
  description: string;
  deities: IRosterDeity[];
}

export const DEITY_ROSTER: readonly IRosterGroup[] = [
  {
    category: 'maior',
    title: 'Deuses Maiores',
    description:
      'Deuses Maiores existem desde quase toda a criação, com apenas Kefka sendo a adição mais recente ao grupo devido ao seu poder. Minerva é considerada uma deusa maior por ter sido criada pelos deuses maiores, além do poder concedido a ela, embora sua posição seja muito inferior à dos demais.',
    deities: [
      { name: 'Althena', subtitle: 'Canto, serenidade, proteção' },
      { name: 'Bahamut', subtitle: 'Justiça, proteção, nobreza e honra' },
      { name: 'Chaos', subtitle: 'Discórida, ruina e monstros' },
      { name: 'Cosmos', subtitle: 'Harmonia, Luz e morte' },
      { name: 'Hydaelyn', subtitle: 'Vida, luz e sonhos' },
      { name: 'Kefka', subtitle: 'Magia, destruição e loucura' },
      { name: 'Minerva', subtitle: 'Vida, renascimento, mana' },
      { name: 'Promathia', subtitle: 'Yokais, correntes e crepusculo' },
      { name: 'Zodiark', subtitle: 'Trevas, morte e criação' },
      { name: 'Zomala', subtitle: 'Tempo, espaço e dimensões' },
    ],
  },
  {
    category: 'antigo',
    title: 'Deuses Antigos',
    description:
      'Deuses Antigos são deidades que se moveram entre diferentes planetas junto dos deuses maiores para auxiliar em sua criação e administração. São alguns dos deuses mais conhecidos, devido à sua longa existência, possuindo religiões maiores em comparação aos deuses mais novos.',
    deities: [
      { name: 'Alexander', subtitle: 'Cura e leis' },
      { name: 'Eden', subtitle: 'Paraiso e prazeres' },
      { name: 'Etro', subtitle: 'Morte, tempo e caos' },
      { name: 'Hades', subtitle: 'Morte e pragas' },
      { name: 'Ifrit', subtitle: 'Fogo e guerra' },
      { name: 'Leviathan', subtitle: 'Água e serpentes' },
      { name: 'Phoenix', subtitle: 'Fogo e renascimento' },
      { name: 'Ramuh', subtitle: 'Trovões e conhecimento' },
      { name: 'Shiva', subtitle: 'Gelo e beleza' },
      { name: 'Titan', subtitle: 'Terra e magma' },
    ],
  },
  {
    category: 'novo',
    title: 'Deuses Novos',
    description:
      'Deuses Novos são deidades criadas recentemente no planeta atual — ou planetas. Eles assumem campos muito específicos, com tarefas atribuídas a eles de acordo com sua especialidade. Deuses novos costumam receber ajuda de outros deuses, bem como dos Astrais. Também estão ligados ao calendário do planeta, frequentemente transmitindo esse conhecimento aos seres sencientes que ali vivem.',
    deities: [
      { name: 'Althyk', epithet: 'o guardião', subtitle: 'Tempo e espaço' },
      { name: 'Azeyma', epithet: 'a guarda', subtitle: 'Sol e informação' },
      {
        name: 'Byregot',
        epithet: 'o construtor',
        subtitle: 'Arquitetura e artes',
      },
      { name: 'Halone', epithet: 'a furia', subtitle: 'Guerra e gelo' },
      {
        name: 'Llymlaen',
        epithet: 'a navegadora',
        subtitle: 'Mares e navegação',
      },
      { name: 'Menphina', epithet: 'a amante', subtitle: 'Amor e luas gêmeas' },
      {
        name: "Nald'thal",
        epithet: 'o comerciante',
        subtitle: 'Comércio e transações',
      },
      { name: 'Nophica', epithet: 'a mãe', subtitle: 'Abundancia e colheitas' },
      {
        name: 'Nymeia',
        epithet: 'a fiandeira',
        subtitle: 'Destino e corpos celestes',
      },
      {
        name: 'Oschon',
        epithet: 'o andarilho',
        subtitle: 'Vagantes e montanhas',
      },
      {
        name: 'Rhalgr',
        epithet: 'o destruidor',
        subtitle: 'Morte e destruição',
      },
      {
        name: 'Thaliak',
        epithet: 'o erudito',
        subtitle: 'Sabedoria e conhecimento',
      },
    ],
  },
];

/** The rest of the opening post, about divine beings in general. */
export const DEITY_INTRO: readonly string[] = [
  'Deuses são os seres divinos que trazem vida, razão e propósito para toda a criação. Eles se unem para construir novos planetas e sistemas, mas são imensamente diferentes entre si. Embora possam ter pensamentos opostos, sabem que todos são necessários para formar um panteão funcional. Os deuses são chamados tanto de Deuses quanto de Deidades, pois o termo é intercambiável para a maioria dos seres sencientes.',
  'Seres divinos existem em 4 variações — Maiores, Antigos, Novos e Astrais — e em 2 níveis de poder: maior e menor.',
  'Deuses Antigos e Novos compartilham uma semelhança no fato de serem de poder menor, respondendo aos deuses maiores e buscando sua ajuda quando problemas surgem além da capacidade dos seres menores.',
  'Embora Eidolons e Astrais sejam comumente confundidos em conversas, há uma diferença distinta entre eles. Astrais são os progenitores dos dois, sendo seres imortais. Criados pelos Deuses, os Astrais manipulam, controlam e criam as energias naturais do planeta, desde elementos como água e fogo até doenças e fenômenos. Apesar de imortais, Astrais podem morrer — e quando um morre, outro Astral se materializa para tomar seu lugar. Astrais possuem muito mais poder do que Eidolons comuns, além de vasta sabedoria devido à sua longa existência. Às vezes também são chamados de Aeons, embora esse nome seja menos comum. Algumas pessoas também os chamam erroneamente de Primais, mas esse é o nome dado à manifestação de um Astral ou de outros deuses, normalmente uma combinação de um ritual ou fortes emoções com as forças mágicas do mundo, como mana ou névoa.',
  'Todos os Deuses Maiores concedem acesso a cinco domínios, com exceção de Althena e Bahamut; já os Deuses Antigos e os Astrais concedem acesso a quatro domínios; e os Deuses Novos, apenas a três. Se uma deidade concede mais de uma opção de arma predileta, então ela concede menos domínios do que o normal para sua categoria.',
];
