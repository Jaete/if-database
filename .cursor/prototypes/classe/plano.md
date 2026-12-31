# Plano: tela de classe 2.0 (redesenho aprovado) e formato de texto

## 1. Objetivo

Trocar a tela de classe por páginas na régua lateral, sem rolagem no desktop e sem nada escondido. Os textos passam a ser lidos por um parser único, sem adivinhação. Magia abre em tela completa dentro da área de conteúdo, com "Voltar para a lista".

## 2. Estado atual

Conferido no código e no banco, só leitura.

**Tela**

- `components/ClassScreen/`: `index.tsx`, `useClassScreen.ts` e os capítulos `Cover`, `Levels`, `Archetypes`, `Repertoire`, `Reader`, `Pendings`, `Lens`, `PowerRows` e `EditTools`.
- "Antes de jogar" é o fim de `Cover/index.tsx`, em `<details>`.
- O Repertório são grupos recolhidos, com os filtros em `<details>`.
- Quem monta a `ClassScreen`:
  - `ClassKitEditor` (staff, edição 2)
  - `ClassData` (edição 1, com editores próprios)
  - `ClassViewLayer` (escolha na ficha e no carrossel)
  - `app/(app)/classes/[slug]/page.tsx` e `app/(embed)/embed/classes/[slug]/page.tsx`
- Alturas diferentes em cada lugar:
  - página: a janela
  - `.codexOverlay`: `position: fixed; inset: 0` com rolagem própria
  - `.sheetCodexBody`: caixa menor, com `contain: layout paint`

**Texto**

- `components/ClassDescription` cria um `<p>` por linha e aninha até 4 níveis de lista. Tabela com mais de 4 colunas vem recolhida.
- `components/RichText` e `lib/bbcodeText.ts` já existem e são o BBCode dos **itens**. Não reaproveitar esses nomes nem alterá-los.
- `SpellDetail` tem um terceiro leitor de texto. `SpellReading`, `DetailCard`, `LevelUpDetail` e outros imprimem texto cru.

**Magias**

- São 888, todas publicadas. Todas têm `schools`, `activations`, `mpCost`, `functions` e `summary`; nenhuma tem `school`, `castingTime` ou `image`.
- O erro de escola atinge também `SpellRow`, a ficha (`SpellsPanel`, `KitSpellLayer/Pick`, `useCatalogLayer`) e `services/levelUp.service.ts:871,915`.
- `services/classView.service.ts` só busca `name slug circle summary`.
- Os campos novos somam cerca de 17 KB numa lista de 216 magias. As descrições dessa lista somam cerca de 120 KB e **não** devem entrar na view.

**Achados que mudam o que `texto.md` supõe**

1. As 16 tabelas achatadas estão todas em `kit.notes` (notas da staff). Nenhum jogador as vê, e `notes` não é um campo do lápis (`KIT_EDIT_FIELDS`).
2. Elas nascem em `lib/classDoc/parse.ts:55` (`textOf` junta as linhas com espaço). Sem corrigir ali, a próxima reimportação as achata de novo.
3. Não achei `•` no meio da frase em regras nem descrições. O único caso no kit está numa célula de tabela de uma nota do Bardo. O script deve procurar e relatar, provavelmente sem converter nada.
4. Dos 18 títulos em maiúsculas: Monge 5, Invocador 7, Necromante 6. As três classes já têm edição de `rules`.
5. As linhas de mana são 30 (Mago Branco, Druida, Bardo). O Bardo tem ainda uma linha `Total` com números.
6. As classes da edição 1 têm listas de magia que apontam para magias que não existem mais (ex.: Mago Negro 89 de 93, Cavaleiro das Trevas 37 de 37). A tela da magia precisa de um estado de erro decente.

## 3. Perguntas para o usuário

Nenhuma bloqueia o começo.

1. **Prévia da conversão** (fim da E4): precisa do "ok" dele antes de gravar. A tela funciona sem ela.
2. **Regras sem títulos.** O mockup mostrava "PV:", "Conjuração:" etc. em destaque porque adivinhava. No app, 9 das 12 classes 2.0 terão parágrafos simples em Regras até alguém marcar `**PV:**` ou `## Título`. Recomendo avisar já e deixar o narrador marcar com a barra de edição.
3. **Busca no texto completo das magias.** O mockup buscava, porque tinha tudo carregado. Suposição: buscar por nome, resumo, escola, função e palavra-chave.

## 4. Precisa de designer?

Não. O que não foi desenhado segue estas decisões:

| Item                                                              | Decisão                                |
| ----------------------------------------------------------------- | -------------------------------------- |
| Com ficha                                                         | O `Lens` atual fica no rodapé da régua |
| Faixa de escolha                                                  | Linha automática acima do conteúdo     |
| Edição 1: `About`                                                 | Vira a apresentação da Visão geral     |
| Edição 1: talentos e listas não mágicas                           | Grupos em Habilidades                  |
| Edição 1: listas de magia e truques                               | Página Magias, um grupo por lista      |
| Ordens & Domínios e listas de relação                             | Botões em Arquétipos e Habilidades     |
| `Candidate` (staff, edição 1)                                     | Página Pendências                      |
| Jogadores, dono da classe única, fonte, variantes, classe fechada | Visão geral                            |
| Página sem conteúdo                                               | Não aparece na régua                   |

## 5. Regras para todos os agentes

Copiar no briefing de cada um.

- Ler `CLAUDE.md`, `styles/CLAUDE.md`, `.cursor/prototypes/classe/texto.md` e o trecho citado do mockup. O mockup vale pelo visual e comportamento. **Não portar** `topics()`, `prose()` nem os recortes de valor de `facts()`.
- **Sem commit, stash, checkout ou reset.** Não tocar em arquivos de duelo, rolagens, taverna, aventura, invocações ou alertas.
- **Não editar arquivos já modificados por outras frentes**, em especial `package.json`, `components/Icons/index.ts` e `components/PlayerSheet/{SkillsPanel/index.tsx,sheetData.ts,useCombatNumbers.ts}`. Rodar testes com `npx tsx __tests__/x.test.ts`, sem criar script npm.
- Não criar token em `styles/config` (quebra o cache do Turbopack). Tamanhos do mockup vão para o mixin mais próximo (13 → 12 ou 14; 15 → 14 ou 16).
- Handles são globais: prefixo `cs`, sem repetir nome existente.
- Banco só leitura, com `npx tsx --env-file=.env`.
- **Servidor:** não havia nada escutando em 3000 quando olhei. Checar a porta de novo. Se houver servidor, usar esse e não reiniciar. Se não houver, subir o próprio, encerrar só esse PID e nunca apagar `.next`.
- **Navegador:** o Chromium do Playwright está em `~/.cache/ms-playwright`, mas `playwright-core` não está no projeto. Instalar no scratchpad. `/embed/classes/<slug>` serve para testar sem login. Para a staff, ver `__tests__/e2e/setup.ts` (assina tokens reais: uso local, nunca salvar no repo).
- **Pronto em toda etapa:** `npx tsc --noEmit`, `npx eslint <arquivos>`, `npx prettier --check <arquivos>`, testes da etapa, e a lista dos arquivos tocados no relatório.

## 6. Etapas, em sequência

### E1. Parser (puro, sem tela)

**Recebe:** `texto.md`, `lib/bbcodeText.ts` (referência), `lib/classKitEdits/tables.ts`.

**Cria em `lib/gameText/`:**

- `parse.ts`: texto e quantidade de tabelas → blocos (`p`, `h2`, `h3`, `list`, `table`, `tableRef`), com trechos `bold`, `italic`, `code` e `link`.
- `plain.ts`: `plainOf` (busca, motor, trechos) e `stripMarks` (campos de uma linha).
- `bbcode.ts`: `toBbcode` e `fromBbcode`.
- `normalize.ts`: CRLF, tabulação, espaço sem quebra e BBCode conhecido. **Mantém `•`**, que o parser já aceita.
- `__tests__/gameText.test.ts` e `scripts/checkGameText.ts` (só leitura).

**Casos que `texto.md` não fecha:**

- Ênfase só abre depois de início, espaço ou pontuação, e só fecha antes de fim, espaço ou pontuação. Assim `d6*2 e d8*3` não vira itálico. Vale dentro de uma linha.
- Itens separados por uma linha em branco são a mesma lista. Linha não recuada após um item vira parágrafo.
- Linha de tabela com células a menos é completada; com células a mais, o excesso fica na última. Nada some. Sem `|---|`, continua texto.
- `[[tabela:N]]` no meio da linha também quebra em bloco. Tabela sem marcador vai para o fim, como hoje.
- Link só `http(s)`, sem a pontuação final.
- `## ` vazio e `####` ficam como escritos.

**Pronto:** um teste por linha das tabelas de `texto.md` e dos casos acima. `checkGameText` percorre kits, `kitBase`, `kitEdits`, edição 1 e magias, compara as palavras antes e depois, e termina com zero perdas.

### E2. Renderizador e todos os lugares que mostram esses textos

**Cria:** `components/GameText/` e `styles/components/gameText.scss`. Props: `text`, `tables`, `renderText` (ligações entre habilidades) e `staff` (aviso de tabela inexistente).

- Só elementos React, nunca HTML.
- Tabela com mais de 4 colunas, ou em contêiner estreito, vira cartões **abertos**.
- `code`, caixas de marcar e palavras longas conforme a spec.

**Altera:**

- `ClassDescription` passa a delegar ao `GameText`, mantendo as props. Cobre `About`, `KitReader`, `KitLevel1` e os seletores de técnica e arquétipo.
- `SpellDetail`, `SpellReading`, `DetailCard`, `LevelUpDetail` (o trecho corta blocos, não caracteres), `KitArchetypePicker:147` e `ArchetypePanel`. Fazer grep dos demais lugares que imprimem descrição de classe ou magia.
- Escola: `spellSchools(spell)` e a chave em `db/l10n/spells.ts` (usa `schools`, cai em `school`). Aplicar nos lugares da seção 2.
- Campos curtos: `stripMarks` em `lib/classView/fromKit.ts` e `fromClass.ts`. Não mexer em `staff.values`.
- Motor: `lib/classRules/options.ts` (`KNOWN_BEGINNER`, `KNOWN_GENERAL`) e `saveDc.ts` (`dcText`) leem `plainOf`. Assim um negrito não apaga uma regra da ficha.
- `plainText` em `lib/classView/screen.ts` usa `plainOf`.

**Pronto:** `classView`, `classKitEdits`, `classRules`, `classKitSheet` e `kitSpells` verdes. Um script compara `usesArchetypeDc` e `optionSetOf` de todos os poderes do banco antes e depois: zero diferenças. Capturas de tabela larga, magia e leitor da ficha.

**Reviewer após a E2.**

### E3. Edição da staff e cópia para o post

**Cria:** `components/GameTextField/`, com barra (título, negrito, itálico, lista, tabela), prévia com o mesmo `GameText` e conversão de BBCode ao colar. Usa `<textarea>`, sem editor visual.

**Altera:**

- `ClassKitEditor/PowerForm`, `ClassKitEditor/fields.tsx` (apresentação, regras, posturas), descrição do arquétipo, `ClassData/fields.tsx` e `About`, e a descrição no formulário do grimório. Campos curtos não ganham barra. `PromptModal` já aceita `render`.
- **Servidor:** `normalize` em `validateKitEdit`, só nos tipos `text` e `paragraphs`, **antes** de `canonical`. **Não colocar em `canonical`**: `matchesDocument` também o usa, e edições gravadas mudariam de destino na reimportação. Mesma normalização ao gravar magia (`services/compendium.service.ts`, `checkedBody`) e nas gravações de texto da edição 1.
- `lib/classPost.ts`: monta em BBCode o texto de habilidade e de magia. O `Reader` atual já passa a usar.

**Pronto:** testes de colagem (Word, Docs, fórum), de ida e volta do BBCode e de que normalizar duas vezes não muda nada. Os testes de reimportação e reversão continuam verdes. Prévia igual ao resultado salvo, sem gravar em classe real.

### E4. Conversão única (só prévia) e correção do importador

**Cria:** `scripts/convertGameText.ts`. O padrão é não gravar; `--apply` existe, mas **o agente não o executa**.

- Títulos em maiúsculas → `## Título` (caixa de frase, preservando CI, Chi e nomes próprios).
- Linhas de mana → uma tabela por classe, mantendo a linha `Total`. O título "Custo de Mana por círculo" é texto acrescentado e aparece separado na prévia.
- `•` no meio da frase: procura e relata.
- Tabelas achatadas em `kit.notes`: separa pelo número de colunas da linha `|---|`, preservando células vazias.

**Gravação, quando aprovada:**

- `rules` vai por `saveClassKitEdit`: aparece em "Editado na tela" e pode ser revertido.
- `notes` vai direto em `kit.notes` e `kitBase.notes`, com a mesma guarda de `kitRev` e `updatedAt`.
- Cópia prévia em `novas-classes/backups/`. Rodar de novo não muda nada.

**Altera:** `lib/classDoc/parse.ts`, para que nota vinda de tabela junte linhas com `\n`.

**Pronto:** prévia HTML antes/depois em `novas-classes/` (fora do git), com o total de palavras removidas (zero) e acrescentadas. Simulação de `planKitPublish` provando que nenhuma edição existente vira órfã. `classDoc` e `classTabular` verdes. **Parar aqui e mostrar a prévia ao usuário.** As próximas etapas não dependem do ok.

### E5. Casca, navegação, fólio, Visão geral e Regras

**Recebe:** `app.js` linhas 46-58, 115, 175-190 e 347-440; `estilo.css`, seções casca, fólio, visão geral, regras, janela baixa e celular.

**Casca (`ClassScreen/index.tsx`, `classScreen.scss`):**

- `.cs` com altura definida: `100dvh` na página e no embed, `100%` dentro de `.codexOverlay` e `.sheetCodexBody`.
- `container: cs / size`. O modo depende do **contêiner** (≥900×600), não da janela.
- Abaixo de 600 de altura, rola a área principal. Abaixo de 900 de largura, layout de celular.
- Barra inferior e aviso viram linha da grade ou `absolute`, não `fixed`.
- No embed, reservar o canto direito do topo para o X do fórum, como `.spellDetail--compact` faz. Ajustar o botão de tema, que cobriria o paginador.

**Navegação (`useClassScreen.ts`, `types.ts`):**

- Páginas: `classe`, `regras`, `niveis`, `arquetipos`, `habilidades`, `tecnicas`, `magias`, `pendencias`, com contagem na régua.
- Até a E6, a página `repertorio` atual continua montada dentro da rolagem, para a tela não quebrar entre etapas.
- Manter `arq-<id>`, `h-<chave>`, voltar/avançar e `replaceHistory` no embed.

**`ClassScreen/Folio/` com `useFolio.ts`:**

- Colunas CSS de altura fixa; o que não couber vira página numerada.
- Roda do mouse, ←/→ e foco por Tab viram a página.
- Densidades, modo `fit` (a arte cede altura ao texto) e abertura na página do item atual.
- Medir em `useLayoutEffect`, observar só a moldura (observar o conteúdo cria laço) e refazer após `document.fonts.ready`.
- O modo vem de uma variável CSS definida pelo container query.
- Antes de medir, usar `overflow: auto`, para nada sumir sem JS.
- Título não fica no fim da coluna: medir e aplicar `break-before: column`, porque `break-after: avoid` não é confiável em todos os navegadores.
- Repetição do cabeçalho da tabela entre colunas é **incerta**; testar e, se falhar, dividir a tabela.

**Visão geral e Regras:**

- Nenhum `<details>`. Posturas vão para Regras.
- `sharedRules` é unido com linha em branco **antes** do parser, porque o banco separa título e texto em itens.
- Contagem de Regras: número de títulos; sem títulos, número de parágrafos.
- Todos os fatos aparecem inteiros. Apresentação longa também entra no fólio (há textos de 2.587 caracteres).

**Pronto:** Visão geral e Regras sem rolagem em 900×600, 1366×768, 1564×913 e 1920×1080, nos dois temas. 390×800 e 1200×560 rolam. Conferir Necromante, Guerreiro (posturas), Berserker (regras mais longas) e, da edição 1, Geomante e Clérigo.

### E6. Habilidades, Técnicas, índice de Magias, busca e leitor

**Recebe:** `app.js` linhas 122-172, 241-258 e 289-300; seções linhas, catálogo e leitor do CSS.

**Dados:**

- `services/classView.service.ts`: incluir `schools school functions mpCost activations activationMode activationVariesBy feature`.
- `lib/classView/spells.ts` e `types.ts`: círculo, escolas, funções e custo `N MP`. Incluir escola e função na busca. **Não incluir `description`.**
- Uma lista é de magias se for `linked`, `kind === 'magias'` ou tiver itens com `spell`.

**Tela:**

- `ClassScreen/Catalog/` com `useCatalog.ts`, usado pelas três páginas e pela busca.
- Faixa de grupos, filtros sempre visíveis, "Só até o nível N" e índice completo com resumo cortado por palavra. Magias abre no índice por círculo.
- `Reader` deixa de ser painel fixo e vira coluna lateral. No celular é tela cheia, com `data-inner-open`.
- `showRepertoire` vira `showCatalog(página, filtros)`. Filtro por palavra-chave ou postura abre a página de busca, porque atravessa as páginas.
- `#repertorio` redireciona para `#habilidades` com `replaceState`. `h-<chave>` abre a página certa com o item selecionado.
- `/` foca a busca, Esc fecha, limpar a busca volta à página anterior.
- Preservar todos os botões de staff da edição 1: adicionar, editar e remover habilidade, talento, item e lista. Trocar o aviso "Níveis e Repertório" em `Archetypes`.
- Até a E7, magia continua abrindo pelo `SpellPeek`.

**Pronto:** Druida (320 magias) sem travar e sem item faltando. Teste puro: a soma dos itens das páginas é igual a `repertoireOf(view)` nas 22 classes. `classView` verde.

**Reviewer após a E6.**

### E7. Tela completa da magia

**Recebe:** `app.js` linhas 302-345 e 421-432; seção "tela da magia" do CSS.

- `lib/spellSheet.ts`: quadro, campos e classes, usado por `SpellDetail` e pela tela nova.
- `ClassScreen/SpellPage/`: busca `/api/spells/<slug>` como o `useSpellPeek`, com cache por slug e pré-carga das vizinhas. A arte cede altura, depois a letra diminui, depois o texto pagina.
- Voltar devolve lista, filtros, página do fólio, rolagem e foco. Anterior e próxima seguem a lista filtrada. Endereço `#magia-<slug>`.
- Esc volta à lista sem fechar o modal do fórum (`data-inner-open`).
- Estados de carregamento e de "magia não encontrada", com "Voltar para a lista".
- Lápis da staff abre `/spells?magia=<slug>`.
- Apagar `SpellPeek` e seu SCSS: hoje só a `ClassScreen` o importa. O grimório continua em `SpellDetail`.

**Pronto:** magia curta, magia longa (paginada), sem imagem, com imagem simulada, slug inexistente (Mago Negro) e dentro do iframe do fórum.

### E8. Níveis, Arquétipos e Pendências

**Recebe:** `app.js` linhas 191-240 e 259; seções níveis e arquétipos do CSS.

- **Níveis:** 20 linhas de uma vez, com o painel do nível ao lado. Habilidade abre no lugar do painel, com "Voltar ao nível N". Manter `seen`/`lookAt`, espaços por círculo, truques, `gains` com "ou" e colunas extras da edição 1.
- **Arquétipos:** lista, arte e texto, poderes. Regras compartilhadas e escolhas ficam visíveis, sem `<details>`. Manter comparar, filtros por eixo, reservados, `ChoiceTag`, `choice.onPick`, `StageArt` e `preloadArt`.
- **Pendências:** pendências, "Editado na tela" com reversão, notas com `GameText`, e `Candidate` na edição 1. "Abrir onde falta" leva à página nova correta.
- Se a tabela não couber no modo fixo (edição 1), a página usa o modo com rolagem. Nunca cortar.

**Pronto:** Guerreiro (17 arquétipos), Monge (16), Paladino e Ilusionista (edição 1), escolha de arquétipo na ficha e "Com ficha".

### E9. Limpeza e verificação geral

- Remover `Repertoire`, `PowerRows`, `csFold` e os SCSS sem uso, após grep. Remover o adaptador provisório da E5.
- Script do navegador no scratchpad: 22 classes × todas as páginas × 5 tamanhos × 2 temas. Falha se:
  - a página rolar no modo fixo;
  - houver texto cortado fora de uma lista densa;
  - existir `<details>`;
  - algum bloco de texto da view não estiver no DOM;
  - houver erro no console.
- Percorrer a edição da staff até a prévia, sem salvar. Conferir teclado, leitor de tela básico e `prefers-reduced-motion`.
- `npx next build` só se o servidor do usuário estiver parado.

**Reviewer final**, com foco em permissões, edição 1, embed e handles.

## 7. Riscos

- **Vazamento:** `status`, rascunhos e notas da staff não podem entrar na view pública. A consulta de magias já separa com `LISTED`; manter.
- **Reimportação:** o ponto sensível é `canonical` e `matchesDocument` (ver E3). Há centenas de edições gravadas por classe.
- **Contêiner com `size`** precisa de altura definida em todos os pais; sem isso a tela fica com altura zero. Testar primeiro na camada da ficha.
- **Menus `Dropdown`** podem ser cortados pelo `overflow` da casca e do fólio. Deixar filtros fora do fólio.
- **Escape** tem três donos: tela, modal do app e modal do fórum. Seguir `EmbedCloseBridge`.
- **React Compiler e lint:** evitar `setState` direto em efeito; o fólio guarda só número de páginas e página atual.

## 8. Divisão

- Um implementer novo por etapa, E1 a E9, na ordem. Reviewer após E2, E6 e E9.
- A E4 é a única sem dependência das telas e pode ir em paralelo com a E5, se quiser ganhar tempo.
- A gravação da conversão fica com o orquestrador, depois do ok do usuário. O ideal é gravar só com E2 publicada: antes disso, o app no ar mostraria `##` e `|` crus.
