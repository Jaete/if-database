# Como a tela lê os textos (classe, arquétipo, habilidade, magia)

## Garantia

1. **O que não for reconhecido aparece exatamente como foi escrito.** Nada some, nada quebra a tela.
2. **A tela não adivinha.** Só vira formatação o que tem marcação. Maiúsculas, dois-pontos ou o tamanho da linha não mudam nada.
3. **HTML nunca é interpretado.** `<b>` aparece como `<b>`.

## Blocos

| Situação                        | O que se escreve                                        | O que a tela mostra                                         | No banco hoje                     |
| ------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------- |
| Parágrafo                       | linha em branco separa                                  | parágrafos                                                  | ~860 textos                       |
| Quebra simples                  | Enter uma vez                                           | nova linha no mesmo parágrafo                               | 29                                |
| Várias linhas em branco         |                                                         | contam como uma                                             | nenhum                            |
| Título                          | `## Título`                                             | título                                                      | novo                              |
| Subtítulo                       | `### Título`                                            | subtítulo                                                   | novo                              |
| Lista                           | `- item` (aceita `•`, `·`, `* `)                        | marcadores                                                  | ~33                               |
| Sublista                        | `-- item` ou item com 2 espaços antes                   | marcador recuado, um nível (mais fundo fica no mesmo nível) | nenhum                            |
| Lista numerada                  | `1. item` ou `1) item`                                  | numeração, a partir do número escrito                       | 26 (quase tudo em notas da staff) |
| Lista logo após uma frase       | sem linha em branco                                     | a lista começa na linha do marcador                         | 29                                |
| Item com várias linhas          | linha seguinte recuada                                  | continua no mesmo item                                      | nenhum                            |
| Caixa de marcar                 | `- [ ] item` / `- [x] item`                             | caixa só de leitura                                         | notas da staff                    |
| Tabela                          | linhas `\| a \| b \|` com `\|---\|` abaixo do cabeçalho | tabela                                                      | 16 (notas da staff)               |
| Tabela cadastrada na habilidade | `[[tabela:0]]` sozinho na linha                         | a tabela entra nesse ponto                                  | 2                                 |
| Referência a tabela inexistente | `[[tabela:9]]`                                          | jogador não vê nada; staff vê um aviso                      | nenhum                            |

## Dentro da linha

| Situação                | O que se escreve        | O que a tela mostra       |
| ----------------------- | ----------------------- | ------------------------- |
| Negrito                 | `**texto**`             | negrito                   |
| Itálico                 | `*texto*`               | itálico                   |
| Marcação sem par        | `**texto`               | os asteriscos, como texto |
| Link                    | endereço `https://…`    | link clicável             |
| Código (notas da staff) | `` `nome_do_arquivo` `` | letra de código           |

## O que continua sendo texto comum

| Texto                                             | Por quê                                                  |
| ------------------------------------------------- | -------------------------------------------------------- |
| `-2 no ataque`, `− 1 PC`, `— diálogo`             | lista exige hífen **e** espaço                           |
| `Rótulo: texto`                                   | aparece cerca de 700 vezes; negrito só com `**Rótulo:**` |
| `LINHA EM MAIÚSCULAS`                             | título só com `##`                                       |
| `d6`, `2d8+3`, `→`, `>=`, `×`, `máx(4, …)`, `[n]` | notação de jogo                                          |
| `_texto_`                                         | nomes de arquivo usam sublinhado                         |
| `#` no meio da frase, `\|` no meio da frase       | só valem no começo da linha                              |
| `(1) … (2) …` dentro da frase                     | continua no parágrafo                                    |
| `> texto`, `---`, blocos de código                | não há uso; aparecem como escritos                       |

## Campos que não recebem formatação

Nomes, resumos, custo, alcance, gatilho, duração, citações e valores da ficha são mostrados como texto de uma linha. Se vier marcação neles, os símbolos são retirados na exibição.

Recebem formatação: apresentação da classe e do arquétipo, regras gerais, posturas, descrição de habilidade, técnica e magia, e notas da staff.

## Situações da tela

| Situação                                    | Comportamento                                                                                                        |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Texto maior que a área                      | quebra em páginas numeradas                                                                                          |
| Corte de página                             | título nunca fica sozinho no fim; lista quebra entre itens; tabela repete o cabeçalho; parágrafo quebra entre linhas |
| Tabela com mais de 4 colunas, ou no celular | cada linha vira um cartão, todos abertos (hoje ficam recolhidos)                                                     |
| Palavra ou endereço muito longo             | quebra dentro da caixa                                                                                               |
| Resumo cortado em listas                    | corta no fim de uma palavra, com reticências                                                                         |
| Busca                                       | ignora a marcação: "Mana" encontra `**Mana**`                                                                        |
| Copiar para o post                          | converte para BBCode do fórum                                                                                        |
| Campo vazio ou só com espaços               | o bloco não aparece                                                                                                  |

## Texto colado de fora

| Origem                                       | Tratamento ao salvar                |
| -------------------------------------------- | ----------------------------------- |
| Windows (CRLF), tabulação, espaço sem quebra | normalizados                        |
| Word ou Docs (`•`, `·`)                      | viram lista                         |
| Fórum (`[b]`, `[i]`, `[list]`, `[*]`)        | convertidos para o formato acima    |
| Outra marcação BBCode                        | fica como texto e aparece na prévia |

## Conversão única do que já existe

Feita com prévia antes de gravar e sem mudar nenhuma palavra.

| O quê                                                | Quantos  | Vira                    |
| ---------------------------------------------------- | -------- | ----------------------- |
| Títulos em maiúsculas (Monge, Invocador, Necromante) | 18       | `## Título`             |
| Linhas de custo de mana `0: Nível mínimo…`           | 30       | uma tabela por classe   |
| Marcadores `•` no meio da frase                      | 3 textos | lista                   |
| Tabelas achatadas em uma linha só                    | 16       | tabela em várias linhas |

## Parágrafos muito longos

157 textos passam de 800 caracteres sem nenhuma quebra: 131 magias, 23 habilidades e 3 regras gerais (o maior tem cerca de 3.800). A tela **não** inventa parágrafos. Eles aparecem em bloco, paginados se preciso, até alguém quebrar o texto.

## Como isso será conferido

- Um teste para cada linha das tabelas acima.
- Uma passada por todos os textos do banco comparando as palavras antes e depois: nenhuma pode sumir.
- Prévia na edição da staff, igual ao que o jogador verá.
