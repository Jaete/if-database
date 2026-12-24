# Prévia — talentos com nome de rótulo

Gerado por `scripts/fixTalentNames.ts` (somente leitura). Nada foi gravado.

Para gravar: `npx tsx ./scripts/fixTalentNames.ts --apply`

**Uso em fichas (verificado só lendo, 11 fichas):** nenhuma ficha escolheu talento destes cinco. As escolhas existentes são `necromante:*`, `cavaleiro:*` e talentos de raça. Talento de classe não tem id nem slug próprio: a chave da ficha é `classe:slug-do-nome`, então a troca de nome muda a chave, sem referência a quebrar hoje.

**Edição manual da staff:** nenhuma detectada. Nenhum talento destas classes tem `stackable` gravado; só os 16 talentos avançados do Mago do Tempo carregam `group`/`unlock`, que a releitura reproduz. Não há tabela nem requisito em nenhum.

**Talentos gerais (coleção `talents`) e talentos de arquétipo:** nenhum com nome de rótulo.
