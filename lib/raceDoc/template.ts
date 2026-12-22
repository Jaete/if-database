/**
 * Blank race document and the "Como montar" guide. Plain text only: nothing
 * here may mention repository files or commands (the readers are narrators).
 */

export const RACE_DOC_TEMPLATE = `# Isekai Fantasy 2.0 — NOME DA RAÇA
<!-- Tudo antes do primeiro título "# NOME — raça principal" é ignorado. Pode ficar a identificação do documento. -->

# NOME DA RAÇA — raça principal
<!-- O título precisa terminar em "— raça principal". O nome vira o nome público e o identificador da raça. -->

**Imagem:** COD-IM01 — [Nome da raça — capa coletiva](https://exemplo.com/capa.png)
**URL direta:** https://exemplo.com/capa.png
<!-- Obrigatória em todo bloco (raça, sub-raça, evolução). A URL deve começar com https://. Também vale "Imagem de capa:" ou "Imagem própria:". -->

## Apresentação
<!-- Texto de apresentação da raça (origem e história). Parágrafos e listas com "- ". -->

Escreva aqui a apresentação da raça.

## Informações gerais
<!-- A tabela "Campo | Informação" é lida linha a linha. Linhas que o sistema não conhece viram fatos exibidos na página. -->
<!-- Valores com "— herdado" numa sub-raça significam que ela herda o da raça. -->
<!-- "Sub-raças conhecidas" é conferida com os blocos "# SUB-RAÇA": os nomes precisam bater. Com evoluções, use também "Evoluções conhecidas". -->
<!-- Raça SEM sub-raças: acrescente a linha "Aptidões | +1 FOR, +1 DES e +1 livre" (a soma deve ser 3). -->

| Campo | Informação |
|---|---|
| Classificação | Raça principal |
| Acesso | Convencional |
| Raridade | Comum |
| Categoria de tamanho | Médio |
| Altura de referência | 1,60 a 1,80 m |
| Maturidade | 18 anos |
| Longevidade | 70 a 90 anos |
| Deslocamento terrestre | 9 m |
| Sub-raças conhecidas | Nome da Sub-raça |

## Características compartilhadas
<!-- Obrigatória: pelo menos uma habilidade. Cada habilidade começa com "### Nome" e uma linha "**Tipo:** …". -->
<!-- Outras linhas **Rótulo:** valor (Frequência, Ação, Alcance, Duração, Escolha, Condição, Estado…) são lidas; rótulos desconhecidos ficam como informação extra. -->
<!-- "**Estado:** … pendente …" marca a habilidade como regra ainda não fechada. -->
<!-- "**Escolha:** Criação do personagem" indica que o jogador decide algo ao criar a ficha; descreva a decisão na seção "Escolhas de criação" no fim. -->

### Aptidões Raciais

**Tipo:** Passiva.

O personagem recebe 3 pontos de atributo, distribuídos livremente entre seus atributos, respeitando o máximo de +2 em um mesmo atributo.
<!-- Com sub-raças há duas formas. (1) Texto como o acima: três pontos livres, para todas as sub-raças. (2) Uma tabela "Sub-raça | Distribuição fixa | Livre" com uma linha por sub-raça, ex.: "Nome da Sub-raça | +1 FOR e +1 CON | +1". O total de cada linha deve ser 3. -->

### Habilidade Compartilhada Exemplo

**Tipo:** Passiva. **Escolha:** Criação do personagem.

Descreva o efeito da habilidade.
<!-- Dentro de uma habilidade, "#### Nome" abre uma opção, e tabelas simples são mantidas. -->

## Cultura e costumes
<!-- Opcional. Também são lidas, se existirem: "## Anatomia…" (características físicas) e "## Linhagens…" (tabela com a coluna Afinidade ou Elemento) e "## Linhagens familiares" (tabela com a coluna Exemplos). -->

Descreva a cultura da raça.

---

# SUB-RAÇA 01 — NOME DA SUB-RAÇA
<!-- Um bloco por sub-raça. Aceita também "# NOME — Epíteto" sem o "SUB-RAÇA 01", com texto e tabela logo abaixo do título. -->

*Epíteto da sub-raça*
<!-- Linha opcional em itálico: subtítulo da sub-raça. -->

**Imagem:** COD-IM02 — [Nome da sub-raça — imagem própria](https://exemplo.com/sub.png)
**URL direta:** https://exemplo.com/sub.png

## Apresentação

Escreva aqui a apresentação da sub-raça.

## Informações específicas
<!-- Só o que muda em relação à raça. O que não aparece (ou está "— herdado") é herdado. -->

| Campo | Informação |
|---|---|
| Acesso | Convencional |
| Raridade | Comum |
| Tamanho | Médio — herdado |
| Deslocamento terrestre | 9 m — herdado |

## Características exclusivas
<!-- Habilidades só desta sub-raça. -->

### Habilidade Exclusiva Exemplo

**Tipo:** Passiva. **Escolha:** Criação do personagem.

Descreva o efeito da habilidade.

---
<!-- Para evoluções raciais use "# EVOLUÇÃO 01 — NOME" com "## Características evolutivas" (acesso restrito ou exclusivo, linha "Raça original" na tabela). Para separá-las das sub-raças pode haver um título "# EVOLUÇÕES RACIAIS…" com um parágrafo de contexto. -->

## Escolhas de criação (administrativo)
<!-- Opcional e nunca exibida. Diz o que cada habilidade com "Escolha: Criação do personagem" pergunta ou concede. Sem esta seção essas habilidades ficam como "escolha pendente". -->
<!-- Onde: "Raça", "Sub-raça Nome" ou "Evolução Nome". -->
<!-- Tipo: "Opção" (Opções = "Nome — descrição" separadas por ponto e vírgula); "Perícias (N)" e "Versátil (N)" (Opções = lista permitida, opcional); "Perícia fixa", "Perícia fixa com Especialização" ou "Perícia fixa (Especialização se duplicada)" (Opções = a perícia); "Pendente". -->

| Onde | Habilidade | Tipo | Opções |
|---|---|---|---|
| Raça | Habilidade Compartilhada Exemplo | Perícias (1) | Atletismo; Percepção |
| Sub-raça Nome da Sub-raça | Habilidade Exclusiva Exemplo | Opção | Primeira opção — o que ela faz; Segunda opção — o que ela faz |

## Conferência administrativa
<!-- Opcional. Se existir, o sistema confere a lista de imagens e a divisão das habilidades; divergências viram erros. -->

| Identificador | Associação | Local de inserção | URL direta |
|---|---|---|---|
| COD-IM01 | Capa coletiva | Cabeçalho da raça principal | https://exemplo.com/capa.png |
| COD-IM02 | Nome da sub-raça | Cabeçalho da sub-raça | https://exemplo.com/sub.png |

| Característica | Nome da Sub-raça |
|---|---|
| Aptidões Raciais | Herdada |
| Habilidade Compartilhada Exemplo | Herdada |
| Habilidade Exclusiva Exemplo | Exclusiva |
`;

export interface IRaceDocGuide {
  required: string[];
  optional: string[];
  ignored: string[];
}

export const RACE_DOC_GUIDE: IRaceDocGuide = {
  required: [
    'Um título "# NOME — raça principal" (o nome da raça vem dele).',
    'Uma linha de imagem em cada bloco: "**Imagem:** CÓDIGO — [Legenda](https://endereço)". O endereço precisa começar com https://.',
    'A seção "## Características compartilhadas" com pelo menos uma habilidade ("### Nome", começando pela linha "**Tipo:** …").',
    'Aptidões somando 3 pontos: uma tabela por sub-raça dentro de "Aptidões Raciais", ou o texto "3 pontos… distribuídos livremente", ou, em raça sem sub-raças, a linha "Aptidões" da tabela de informações gerais.',
    'Deslocamento em metros na tabela de informações ("Deslocamento terrestre | 9 m").',
    'Um bloco "# SUB-RAÇA 01 — NOME" por sub-raça listada em "Sub-raças conhecidas", e um "# EVOLUÇÃO 01 — NOME" por evolução listada em "Evoluções conhecidas".',
  ],
  optional: [
    '"## Apresentação", "## Informações gerais" / "## Informações específicas", "## Cultura…", "## Anatomia…", "## Linhagens…" e "## Linhagens familiares".',
    '"## Escolhas de criação (administrativo)": tabela "Onde | Habilidade | Tipo | Opções" que descreve as escolhas feitas ao criar a ficha. Sem ela, as habilidades com escolha de criação ficam pendentes.',
    '"**Estado:** … pendente …" numa habilidade, para marcar uma regra ainda não fechada.',
    'Tabela de conferência de imagens e tabela de herança (Característica | Sub-raça…): se existirem, são conferidas e qualquer divergência vira erro.',
    'Epíteto em itálico e "**Também conhecidos como:**" logo abaixo do título do bloco.',
  ],
  ignored: [
    'Tudo antes do primeiro título de raça.',
    'Seções "## 0. Orientações…", "## Orientações de implantação…", "## Estrutura de navegação…" e "## Registro de desenvolvimento futuro…".',
    'Seções "## Conferência…" (só são lidas para conferir) e "## Escolhas de criação…" (só afetam a ficha, não a página).',
    'Comentários <!-- … --> e tags HTML (são removidos; HTML cru nunca chega ao banco).',
  ],
};
