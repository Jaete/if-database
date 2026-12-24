# Talentos concedidos: prévia de leitura

Gerado por `scripts/previewTalentGrants.ts` (SOMENTE LEITURA: nada foi gravado). Nada aqui é aplicado; é para revisão.

## Resumo

- Origens lidas: **3187**; com concessão: **109**
- Concessões lidas: **123**
- Trechos descartados como falso positivo: **23**
- Trechos com "talento bônus" que o leitor NÃO leu: **8**
- Nomes de talento alvo distintos: **105** (existem como talento: **74**; NÃO existem: **31**)

**Por tipo de alvo**

- named: **78**
- oneOf: **16**
- category: **13**
- free: **9**
- classList: **4**
- requires: **3**

**Por confiança**

- alta: **78**
- média: **36**
- baixa: **9**

**Por tipo de origem**

- característica de arquétipo: **41**
- talento de classe: **34**
- item de lista de escolha: **27**
- característica de classe: **15**
- talento geral: **5**
- característica de raça: **1**

## Arqueiro

### Atirador de Curta Distância

- Tipo: talento de classe · Nível: — · Origem: `talent:arqueiro:atirador-de-curta-distancia`

- **g1** (confiança alta): fixo: Tiro Certeiro
  - Frase: "O arqueiro recebe Tiro Certeiro como talento bônus."
  - Se já possui: escolha de um: Tiro Preciso | Tiro Longo
  - Tiro Certeiro: existe: talento geral (Talento de Combate)
  - Tiro Preciso: existe: talento geral (Talento de Combate)
  - Tiro Longo: existe: talento geral (Talento de Combate)

### Truque de Combate

- Tipo: talento de classe · Nível: — · Origem: `talent:arqueiro:truque-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "O arqueiro recebe um talento de combate bônus."

### Estilo de Arqueria

- Tipo: característica de classe · Nível: 1 · Origem: `feature:arqueiro:estilo-de-arqueria`

- **g1** (confiança alta): escolha de um: Mira Letal | Tiro à Distância | Tiro Focado | Tiro à Queima-Roupa | Tiro Preciso | Recarga Rápida | Tiro Rápido
  - Frase: "No 1º nível, o arqueiro recebe um dos seguintes talentos como talento bônus: Mira Letal, Tiro à Distância, Tiro Focado, Tiro à Queima-Roupa, Tiro Preciso, Recarga Rápida ou Tiro Rápido, mesmo que não possua os pré-requisitos normais para esse talento."
  - Flags: níveis 1; ignora pré-requisitos
  - Mira Letal: existe: talento geral (Talento de Combate)
  - Tiro à Distância: existe: talento geral (Talento de Combate)
  - Tiro Focado: existe: talento geral (Talento de Combate)
  - Tiro à Queima-Roupa: existe: talento geral (Talento de Combate)
  - Tiro Preciso: existe: talento geral (Talento de Combate)
  - Recarga Rápida: existe: talento geral (Talento de Combate)
  - Tiro Rápido: existe: talento geral (Talento de Combate)

### Estilo de Arquearia Aprimorado

- Tipo: característica de classe · Nível: 7 · Origem: `feature:arqueiro:estilo-de-arquearia-aprimorado`

- **g1** (confiança alta): escolha de um: Maestria com Bestas | Atirador Especialista | Tiro Preciso Aprimorado | Tiro de Despedida | Tiro Múltiplo (+ previous:1)
  - Frase: "Ele recebe um dos seguintes talentos como talento bônus (ou pode escolher um talento da habilidade anterior): Maestria com Bestas, Atirador Especialista, Tiro Preciso Aprimorado, Tiro de Despedida e Tiro Múltiplo, mesmo que não possua os pré-requisitos normais para esse talento."
  - Flags: ignora pré-requisitos
  - Maestria com Bestas: existe: talento geral (Arqueiro)
  - Atirador Especialista: existe: talento geral (Arqueiro)
  - Tiro Preciso Aprimorado: existe: talento geral (Talento de Combate)
  - Tiro de Despedida: existe: talento geral (Talento de Combate)
  - Tiro Múltiplo: existe: talento geral (Talento de Combate)

### Mestre do Estilo de Arco

- Tipo: característica de classe · Nível: 16 · Origem: `feature:arqueiro:mestre-do-estilo-de-arco`

- **g1** (confiança alta): escolha de um: Atirador Mestre | Mira Precisa | Disparo em Movimento (+ previous:1, previous:2)
  - Frase: "Ele recebe um dos seguintes talentos como talento bônus, ou um talento das duas habilidades anteriores: Atirador Mestre, Mira Precisa e Disparo em Movimento, mesmo que não possua os pré-requisitos normais para esse talento."
  - Flags: ignora pré-requisitos
  - Atirador Mestre: existe: talento geral (Arqueiro)
  - Mira Precisa: existe: talento geral (Arqueiro)
  - Disparo em Movimento: existe: talento geral (Talento de Combate)

### Caçador / Truque de Combate

- Tipo: característica de arquétipo · Nível: — · Origem: `arch:arqueiro/cacador:truque-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "O caçador ganha um talento de combate bônus."

### Atirador de Elite / Estilo de Vigilância

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:arqueiro/atirador-de-elite:estilo-de-vigilancia`

- **g1** (confiança média): fixo: Estilo de Vigilância
  - Frase: "O atirador de elite recebe Estilo de Vigilância como um talento bônus."
  - Flags: nota: talento descrito no próprio texto da característica
  - Estilo de Vigilância: existe: talento geral (Talentos de Estilo)

- **g2** (confiança média): fixo: Foco em Arma
  - Frase: "Além disso, ele é considerado como se tivesse o talento Foco em Arma para um tipo escolhido de arco ou besta."
  - Flags: tratado como se tivesse
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Atirador de Elite / Estilo de Arquearia Aprimorado

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:arqueiro/atirador-de-elite:estilo-de-arquearia-aprimorado`

- **g1** (confiança alta): fixo: Tático de Sobreposição
  - Frase: "Um franco-atirador pode escolher Tático de Sobreposição como talento bônus em vez do que normalmente receberia por seu estilo de arquearia.."
  - Tático de Sobreposição: existe: talento geral (Arqueiro)

### Atirador de Elite / Domínio do Estilo de Arco

- Tipo: característica de arquétipo · Nível: 12 · Origem: `arch:arqueiro/atirador-de-elite:dominio-do-estilo-de-arco`

- **g1** (confiança alta): fixo: Vórtice de Sobreposição
  - Frase: "Um sniper pode escolher o talento Vórtice de Sobreposição (Overwatch Vortex) como talento bônus."
  - Vórtice de Sobreposição: existe: talento geral (Arqueiro)

**Descartados:**

- Precisão Compartilhada: ganha os benefícios do talento (não concede o talento) (Tiro Preciso) — "Quando acerta um inimigo com ataque à distância, aliados a até 3 metros recebem os benefícios do talento Tiro Preciso contra aquele inimigo "

## Atirador

### Treinamento de Curta Distância

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:treinamento-de-curta-distancia`

- **g1** (confiança alta): talento que exija Tiro à Queima-Roupa (ou o próprio)
  - Frase: "Benefício: O atirador recebe Tiro à Queima-Roupa ou um talento que o liste como pré-requisito como talento bônus."
  - Flags: deve cumprir pré-requisitos
  - Tiro à Queima-Roupa: existe: talento geral (Talento de Combate)

### Talento de Combate

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:talento-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "Benefício: O Atirador que seleciona esse talento recebe um talento de combate bônus."

### Pontaria: Crítico

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-critico`

- **g1** (confiança alta): fixo: Foco em Crítico
  - Frase: "Benefício: A Atirador recebe Foco em Crítico como talento bônus, tratando seu nível de personagem como seu BBA para pré-requisitos."
  - Flags: nível de personagem como BBA; nota: repete nos níveis 12 e 16
  - Ao repetir: talento que exija Foco em Crítico
  - Foco em Crítico: existe: talento geral (Talento de Combate)
  - Foco em Crítico: existe: talento geral (Talento de Combate)

### Pontaria: Desarmar

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-desarmar`

- **g1** (confiança alta): fixo: Desarmar à Distância
  - Frase: "Benefício: O Atirador recebe Desarmar à Distância como talento bônus, ignorando pré-requisitos."
  - Flags: ignora pré-requisitos
  - Desarmar à Distância: existe: talento geral (Atirador)

### Pontaria: Pronada

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-pronada`

- **g1** (confiança alta): fixo: Atiradora Pronada
  - Frase: "Benefício: O Atirador recebe Atiradora Pronada como talento bônus."
  - Atiradora Pronada: existe: talento geral (Atirador)

### Pontaria: Saque Rápido

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-saque-rapido`

- **g1** (confiança alta): fixo: Saque Rápido + Guarda Rápida
  - Frase: "Benefício: O Atirador recebe Saque Rápido e Guarda Rápida como talentos bônus, mas só funcionam para armas de fogo."
  - Flags: nota: mas só funcionam para armas de fogo
  - Saque Rápido: existe: talento da classe Atirador; talento geral (Talento de Combate)
  - Guarda Rápida: existe: talento geral (Atirador)

### Pontaria: Recarregar

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-recarregar`

- **g1** (confiança alta): fixo: Recarga Rápida
  - Frase: "Benefício: O Atirador recebe Recarga Rápida como talento bônus e o aplica a todas as armas de fogo."
  - Recarga Rápida: existe: talento geral (Talento de Combate)

### Pontaria: Derrubar

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:pontaria-derrubar`

- **g1** (confiança alta): fixo: Derrubar à Distância
  - Frase: "Benefício: O Atirador recebe Derrubar à Distância como talento bônus, ignorando pré-requisitos."
  - Flags: ignora pré-requisitos
  - Derrubar à Distância: existe: talento geral (Atirador)

### Treinamento de Mobilidade

- Tipo: talento de classe · Nível: — · Origem: `talent:atirador:treinamento-de-mobilidade`

- **g1** (confiança alta): fixo: Disparo em Movimento
  - Frase: "Benefício: A Atiradora recebe Disparo em Movimento como talento bônus, ignorando pré-requisitos."
  - Flags: ignora pré-requisitos
  - Se já possui: talento que exija Disparo em Movimento
  - Disparo em Movimento: existe: talento geral (Talento de Combate)
  - Disparo em Movimento: existe: talento geral (Talento de Combate)

### Armeiro

- Tipo: característica de classe · Nível: 1 · Origem: `feature:atirador:armeiro`

- **g1** (confiança média): fixo: Armeiro
  - Frase: "O atirador também recebe Armeiro como talento bônus."
  - Flags: nota: talento descrito no próprio texto da característica
  - Armeiro: existe: talento geral (Atirador)

### Estilo do Atirador

- Tipo: característica de classe · Nível: 1 · Origem: `feature:atirador:estilo-do-atirador`

- **g1** (confiança alta): escolha de um: Mira Letal | Tiro Longo | Tiro à Queima-Roupa | Tiro Preciso | Saque Rápido | Recarga Rápida | Tiro Rápido
  - Frase: "No 1º nível, o atirador é tratado como se tivesse um dos seguintes talentos: Mira Letal, Tiro Longo, Tiro à Queima-Roupa, Tiro Preciso, Saque Rápido, Recarga Rápida e Tiro Rápido, mesmo que não possua os pré-requisitos normais para tais talentos."
  - Flags: níveis 1; ignora pré-requisitos; tratado como se tivesse
  - Mira Letal: existe: talento geral (Talento de Combate)
  - Tiro Longo: existe: talento geral (Talento de Combate)
  - Tiro à Queima-Roupa: existe: talento geral (Talento de Combate)
  - Tiro Preciso: existe: talento geral (Talento de Combate)
  - Saque Rápido: existe: talento da classe Atirador; talento geral (Talento de Combate)
  - Recarga Rápida: existe: talento geral (Talento de Combate)
  - Tiro Rápido: existe: talento geral (Talento de Combate)

### Estilo do Atirador Aprimorado

- Tipo: característica de classe · Nível: 13 · Origem: `feature:atirador:estilo-do-atirador-aprimorado`

- **g1** (confiança alta): escolha de um: Tiro Preciso Aprimorado | Tiro de Despedida | Desarmar à Distância (+ previous:1)
  - Frase: "Ele é tratado como se tivesse um dos seguintes talentos — ou um talento da habilidade anterior: Tiro Preciso Aprimorado, Tiro de Despedida ou Desarmar à Distância — mesmo sem cumprir os pré-requisitos normais."
  - Flags: ignora pré-requisitos; tratado como se tivesse
  - Tiro Preciso Aprimorado: existe: talento geral (Talento de Combate)
  - Tiro de Despedida: existe: talento geral (Talento de Combate)
  - Desarmar à Distância: existe: talento geral (Atirador)

### Maestria no Estilo Atirador

- Tipo: característica de classe · Nível: 16 · Origem: `feature:atirador:maestria-no-estilo-atirador`

- **g1** (confiança alta): escolha de um: Mira Precisa Avançada | Tiro em Movimento (+ previous:1, previous:2)
  - Frase: "Ele passa a ser considerado como tendo um dos seguintes talentos, ou um talento das duas habilidades anteriores: Mira Precisa Avançada e Tiro em Movimento, mesmo que não possua os pré-requisitos normais desses talentos."
  - Flags: ignora pré-requisitos
  - Mira Precisa Avançada: existe: talento geral (Atirador)
  - Tiro em Movimento: NÃO existe no catálogo

### Cowboy / Combate Montado

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:atirador/cowboy:combate-montado`

- **g1** (confiança média): fixo: Combate Montado
  - Frase: "No 1º nível, um cowboy recebe Combate Montado como talento bônus."
  - Flags: níveis 1; nota: talento descrito no próprio texto da característica
  - Combate Montado: existe: talento geral (Talento de Combate)

### Cowboy / Artilharia Montada

- Tipo: característica de arquétipo · Nível: 12 · Origem: `arch:atirador/cowboy:artilharia-montada`

- **g1** (confiança média): fixo: Artilharia Montada
  - Frase: "No 12º nível, um cowboy recebe Artilharia Montada como talento bônus."
  - Flags: níveis 12; nota: talento descrito no próprio texto da característica
  - Artilharia Montada: existe: talento geral (Atirador)

### Atirador Mortal / Precisão

- Tipo: característica de arquétipo · Nível: 5 · Origem: `arch:atirador/atirador-mortal:precisao`

- **g1** (confiança alta): fixo: Tiro à Distância
  - Frase: "No 5º nível, um atirador mortal recebe Tiro à Distância como talento bônus, sem precisar atender aos pré-requisitos."
  - Flags: níveis 5; ignora pré-requisitos
  - Tiro à Distância: existe: talento geral (Talento de Combate)

## Bardo

### Malabarista / Reações Rápidas

- Tipo: característica de arquétipo · Nível: 6 · Origem: `arch:bardo/malabarista:reacoes-rapidas`

- **g1** (confiança alta): fixo: Desviar Flechas
  - Frase: "No 6º nível, um malabarista ganha Desviar Flechas como um talento bônus."
  - Flags: níveis 6; ignora pré-requisitos
  - Desviar Flechas: NÃO existe como talento (só como característica da classe Espadachim)

- **g2** (confiança alta): fixo: Agarrar Flechas
  - Frase: "No 9º nível, ele ganha Agarrar Flechas como um talento bônus."
  - Flags: níveis 9; ignora pré-requisitos
  - Se já possui: categoria: combate
  - Agarrar Flechas: NÃO existe no catálogo

### Performances Versáteis Avançadas / Talento de Bardo

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:bardo/performances-versateis-avancadas:talento-de-bardo`

- **g1** (confiança alta): talento da classe bardo
  - Frase: "O bardo ganha um talento de bardo."
  - Flags: deve cumprir pré-requisitos

### Performances Versáteis Avançadas / Performance Marcial

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:bardo/performances-versateis-avancadas:performance-marcial`

- **g1** (confiança alta): fixo: Foco em Arma
  - Frase: "Se o bardo já for proficiente com essa arma ou se tornar proficiente posteriormente, ele ganha o talento Foco em Arma com essa arma como um talento bônus."
  - Foco em Arma: existe: talento geral (Talento de Combate)

## Berserker

### Saqueador / Ataque Poderoso

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:berserker/saqueador:ataque-poderoso`

- **g1** (confiança média): fixo: Ataque Poderoso
  - Frase: "No 3º nível, um saqueador recebe Ataque Poderoso como um talento bônus."
  - Flags: níveis 3; ignora pré-requisitos; nota: talento descrito no próprio texto da característica
  - Ataque Poderoso: existe: talento geral (Talento de Combate)

## Cavaleiro

### Personalidade Antagônica

- Tipo: talento de classe · Nível: — · Origem: `talent:cavaleiro:personalidade-antagonica`

- **g1** (confiança alta): fixo: Provocar
  - Frase: "O cavaleiro recebe Provocar como talento bônus."
  - Provocar: existe: talento da classe Cavaleiro das Trevas; talento da classe Guerreiros; talento da classe Paladino; talento geral (Talentos Gerais)

### Mestre das Armaduras

- Tipo: talento de classe · Nível: — · Origem: `talent:cavaleiro:mestre-das-armaduras`

- **g1** (confiança baixa): livre: talento de maestria em armadura ou escudo
  - Frase: "Ganha um talento de maestria em armadura ou escudo como talento bônus."

### Treinamento Defensivo Extra

- Tipo: talento de classe · Nível: — · Origem: `talent:cavaleiro:treinamento-defensivo-extra`

- **g1** (confiança baixa): livre: talento da lista defensiva
  - Frase: "Ganha um talento da lista defensiva como talento bônus."

### Mestre Armeiro

- Tipo: talento de classe · Nível: 12 · Origem: `talent:cavaleiro:mestre-armeiro`

- **g1** (confiança média): fixo: Criar Armas + Armaduras Mágicas + Artesão Mestre
  - Frase: "Além disso, o cavaleiro é tratado como se tivesse os talentos Criar Armas e Armaduras Mágicas e Artesão Mestre, mas apenas para criar armaduras e escudos mágicos, sem precisar atender aos pré-requisitos."
  - Flags: ignora pré-requisitos; tratado como se tivesse
  - Criar Armas: NÃO existe no catálogo
  - Armaduras Mágicas: NÃO existe no catálogo
  - Artesão Mestre: NÃO existe no catálogo

### Vigilância do Cavaleiro

- Tipo: característica de classe · Nível: 11 · Origem: `feature:cavaleiro:vigilancia-do-cavaleiro`

- **g1** (confiança alta): fixo: Vigor
  - Frase: "Ele recebe o talento Vigor como talento bônus."
  - Se já possui: talento que exija Vigor
  - Vigor: existe: talento geral (Talentos Gerais)
  - Vigor: existe: talento geral (Talentos Gerais)

### Quebra-Inimigos / Destruição Aprimorada

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:cavaleiro/quebra-inimigos:destruicao-aprimorada`

- **g1** (confiança média): fixo: Destruição Aprimorada
  - Frase: "O quebra-inimigos recebe Destruição Aprimorada no 3º nível como um talento bônus, mesmo que não atenda aos pré-requisitos normalmente."
  - Flags: níveis 3; ignora pré-requisitos; nota: talento descrito no próprio texto da característica
  - Destruição Aprimorada: existe: talento geral (Talento de Combate)

### Cavaleiro de Plutão / Espada Encantada

- Tipo: característica de arquétipo · Nível: 20 · Origem: `arch:cavaleiro/cavaleiro-de-plutao:espada-encantada`

- **g1** (confiança alta): fixo: Golpe Encantado
  - Frase: "O cavaleiro de Plutão recebe o talento Golpe Encantado como talento bônus."
  - Golpe Encantado: existe: talento geral (Talento de Trabalho em equipe)

### Senhor da Guerra / Tático de Batalha

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:cavaleiro/senhor-da-guerra:tatico-de-batalha`

- **g1** (confiança alta): categoria: trabalho-em-equipe
  - Frase: "Um senhor da guerra recebe 3 talentos de trabalho em equipe como talento adicional."
  - Flags: quantidade 3; deve cumprir pré-requisitos

### Talentos de Árvore / Linha na Areia

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:cavaleiro/talentos-de-arvore:linha-na-areia`

- **g1** (confiança baixa): fixo: Reflexos de Combate
  - Frase: "Enquanto estiver nesse modo, ele recebe o talento Reflexos de Combate e estabelece um perímetro defensivo ao seu redor para proteger seus aliados, aumentando sua área de ameaça em 1m para cada 5 níveis de cavaleiro que possuir."
  - Flags: nota: temporário
  - Reflexos de Combate: existe: talento geral (Talento de Combate)

### Arcanas Cavalheirescas / Perturbador

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:cavaleiro/arcanas-cavalheirescas:perturbador`

- **g1** (confiança alta): fixo: Perturbador
  - Frase: "O cavaleiro de Plutão recebe o talento Perturbador como talento bônus, mesmo sem atender aos pré-requisitos de nível de guerreiro."
  - Flags: ignora pré-requisitos
  - Perturbador: existe: talento geral (Talentos de Estilo)

### Arcanas Cavalheirescas / Caçador de Magos

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:cavaleiro/arcanas-cavalheirescas:cacador-de-magos`

- **g1** (confiança alta): fixo: Quebra-Magia
  - Frase: "Recebe Quebra-Magia como talento bônus, mesmo sem atender aos pré-requisitos."
  - Flags: ignora pré-requisitos
  - Quebra-Magia: NÃO existe no catálogo

**Descartados:**

- Talentos de Cavaleiro: progressão normal de talentos da classe — "A partir do 2º nível, o cavaleiro recebe um talento de cavaleiro."

## Cavaleiro das Trevas

### Ferreiro das Sombras / Talentos do Ferreiro das Sombras

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:cavaleiro-das-trevas/ferreiro-das-sombras:talentos-do-ferreiro-das-sombras`

- **g1** (confiança alta): fixo: Tempestade Sombria
  - Frase: "Arsenal da Escuridão: O Ferreiro das Sombras recebe o talento Tempestade Sombria (Condutor) como talento bônus."
  - Tempestade Sombria: existe: talento geral (Cavaleiro das Trevas)

- **g2** (confiança alta): fixo: Mestre Artesão
  - Frase: "Ofício Penumbral: O ferreiro das sombras ganha o talento Mestre Artesão como um talento bônus, sem precisar atender aos pré-requisitos."
  - Flags: ignora pré-requisitos
  - Mestre Artesão: NÃO existe no catálogo

## Clérigo

### Talento de Canalização

- Tipo: talento de classe · Nível: — · Origem: `talent:clerigo:talento-de-canalizacao`

- **g1** (confiança média): talento que exija Canalizar Energia
  - Frase: "O clérigo recebe como talento bônus qualquer talento que tenha Canalizar Energia como pré-requisito."
  - Flags: deve cumprir pré-requisitos
  - Canalizar Energia: NÃO existe como talento (só como característica da classe Clérigo)

### Guarda Negro / Foco em Arma

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:clerigo/guarda-negro:foco-em-arma`

- **g1** (confiança média): fixo: Foco em Arma
  - Frase: "No 3º nível, o Guarda Negro recebe Foco em Arma com a arma favorita de sua divindade como um talento bônus."
  - Flags: níveis 3; nota: talento descrito no próprio texto da característica
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Cruzado / Foco em Arma

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:clerigo/cruzado:foco-em-arma`

- **g1** (confiança média): fixo: Foco em Arma
  - Frase: "No 3º nível, um cruzado recebe Foco em Arma com a arma preferida de sua divindade como um talento bônus."
  - Flags: níveis 3; nota: talento descrito no próprio texto da característica
  - Foco em Arma: existe: talento geral (Talento de Combate)

## Dançarino

### Golpe Desarmado

- Tipo: característica de classe · Nível: 1 · Origem: `feature:dancarino:golpe-desarmado`

- **g1** (confiança alta): fixo: Golpe Desarmado Aprimorado
  - Frase: "No 1º nível, a dançarina recebe Golpe Desarmado Aprimorado como talento bônus."
  - Flags: níveis 1
  - Golpe Desarmado Aprimorado: existe: talento geral (Talento de Combate)

### Akimbo / Dança Akimbo

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:dancarino/akimbo:danca-akimbo`

- **g1** (confiança alta): fixo: Combater com Duas Armas
  - Frase: "No 10º nível, o akimbo recebe Combater com Duas Armas como talento bônus, ignorando os pré-requisitos, mas deve usar esse talento enquanto estiver empunhando uma pistola em cada mão."
  - Flags: níveis 10; ignora pré-requisitos; nota: enquanto estiver empunhando uma pistola em cada mão
  - Combater com Duas Armas: NÃO existe no catálogo

### Talentos de Dança / Talento de Combate

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:dancarino/talentos-de-danca:talento-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "A dançarina ganha um talento de combate bônus."

### Talentos de Dança / Talento de Estilo

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:dancarino/talentos-de-danca:talento-de-estilo`

- **g1** (confiança média): categoria: estilo
  - Frase: "A dançarina escolhe um Talento de Estilo ou um talento que exija um Talento de Estilo como pré-requisito."
  - Flags: nota: ou qualquer talento que exija um talento de estilo como pré-requisito

**Descartados:**

- Talentos de Dança / Danças Magistrais: lista anunciada sem nomes legíveis — "A dançarina pode escolher um dos seguintes talentos de Obra-Prima Bardica:"

## Dragoon

### Talento de Combate

- Tipo: talento de classe · Nível: — · Origem: `talent:dragoon:talento-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "Você ganha um talento de combate bônus."

### Golpe com o Cabo

- Tipo: talento de classe · Nível: — · Origem: `talent:dragoon:golpe-com-o-cabo`

- **g1** (confiança média): fixo: Aprimorar Derrubar
  - Frase: "Você ganha o talento Aprimorar Derrubar, mesmo sem cumprir os pré-requisitos."
  - Flags: ignora pré-requisitos
  - Aprimorar Derrubar: existe: talento geral (Talento de Combate)

### Mestre da Lança / Mobilidade

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:dragoon/mestre-da-lanca:mobilidade`

- **g1** (confiança média): fixo: Mobilidade
  - Frase: "No 3º nível, o mestre da lança recebe Mobilidade como um talento bônus, mesmo que não atenda aos pré-requisitos."
  - Flags: níveis 3; ignora pré-requisitos; nota: talento descrito no próprio texto da característica
  - Mobilidade: existe: talento geral (Talento de Combate)

### Mestre da Lança / Talentos de Guerreiro

- Tipo: característica de arquétipo · Nível: 12 · Origem: `arch:dragoon/mestre-da-lanca:talentos-de-guerreiro`

- **g1** (confiança alta): talento da classe guerreiros
  - Frase: "A partir do 12º nível, o mestre da lança adquire três talentos de guerreiro, usando seu nível de dragão como seu nível de guerreiro."
  - Flags: quantidade 3; níveis 12

### Lanceiro / Agilidade de Campo de Batalha

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:dragoon/lanceiro:agilidade-de-campo-de-batalha`

- **g1** (confiança média): fixo: Mobilidade
  - Frase: "Tanto o lancer quanto sua montaria recebem Mobilidade como talento bônus."
  - Flags: nota: a montaria também recebe
  - Se já possui: categoria: combate
  - Mobilidade: existe: talento geral (Talento de Combate)

### Lançador Distante / Tiro à Queima-Roupa

- Tipo: característica de arquétipo · Nível: 5 · Origem: `arch:dragoon/lancador-distante:tiro-a-queima-roupa`

- **g1** (confiança média): fixo: Tiro à Queima-Roupa
  - Frase: "No 5º nível, o Lançador Distante recebe o talento Tiro à Queima-Roupa como um talento bônus."
  - Flags: níveis 5; nota: talento descrito no próprio texto da característica
  - Se já possui: categoria: combate
  - Tiro à Queima-Roupa: existe: talento geral (Talento de Combate)

### Lançador Distante / Arremesso em Investida

- Tipo: característica de arquétipo · Nível: 5 · Origem: `arch:dragoon/lancador-distante:arremesso-em-investida`

- **g1** (confiança alta): fixo: Arremessador em Investida
  - Frase: "No 5º nível, o Lançador Distante recebe o talento Arremessador em Investida como talento bônus, mesmo que não atenda aos pré-requisitos."
  - Flags: níveis 5; ignora pré-requisitos
  - Arremessador em Investida: existe: talento geral (Talento de Combate)

### Lançador Distante / Arremessador Rápido

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:dragoon/lancador-distante:arremessador-rapido`

- **g1** (confiança alta): fixo: Saque Rápido
  - Frase: "No 10º nível, o Lançador Distante recebe Saque Rápido como talento bônus, mesmo que não atenda aos pré-requisitos."
  - Flags: níveis 10; ignora pré-requisitos
  - Saque Rápido: existe: talento da classe Atirador; talento geral (Talento de Combate)

- **g2** (confiança alta): fixo: Disparo em Movimento
  - Frase: "No 11º nível, ele recebe Disparo em Movimento como talento bônus, também ignorando pré-requisitos."
  - Flags: níveis 11; ignora pré-requisitos
  - Se já possui: categoria: combate
  - Disparo em Movimento: existe: talento geral (Talento de Combate)

**Descartados:**

- Talentos de Dragoon: progressão normal de talentos da classe — "A partir do 2º nível, o dragoon ganha um talento de dragoon."
- Lanceiro / Talentos: talento do aliado, da montaria ou do familiar (Ataque Múltiplo) — "Ataque Múltiplo: O chocobo ganha o talento Ataque Múltiplo mesmo sem possuir três ou mais ataques naturais."

## Druida

### Controlador de Enxames / Amizades Marginais

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:druida/controlador-de-enxames:amizades-marginais`

- **g1** (confiança alta): fixo: Coração de Inseto
  - Frase: "A partir do 10º nível, o controlador de enxames recebe o talento Coração de Inseto como talento adicional."
  - Flags: níveis 10
  - Coração de Inseto: existe: talento geral (Talentos Gerais)

## Espadachim

### Treino com armas do espadachim

- Tipo: característica de classe · Nível: 1 · Origem: `feature:espadachim:treino-com-armas-do-espadachim`

- **g1** (confiança média): fixo: Acuidade com Arma
  - Frase: "Essa habilidade conta como possuir o talento Acuidade com Arma para fins de pré-requisitos, e ele pode usar seu Carisma para talentos de combate."
  - Flags: tratado como se tivesse
  - Acuidade com Arma: existe: talento geral (Talento de Combate)

### Mobilidade

- Tipo: característica de classe · Nível: 8 · Origem: `feature:espadachim:mobilidade`

- **g1** (confiança média): fixo: Mobilidade
  - Frase: "O espadachim ganha Mobilidade como um talento bônus quando estiver usando armadura leve ou nenhuma armadura."
  - Flags: nota: talento descrito no próprio texto da característica
  - Se já possui: categoria: combate
  - Mobilidade: existe: talento geral (Talento de Combate)

### Mosqueteiro / Treino de Mosqueteiro

- Tipo: característica de arquétipo · Nível: 3 · Origem: `arch:espadachim/mosqueteiro:treino-de-mosqueteiro`

- **g1** (confiança média): fixo: Combate com Duas Armas
  - Frase: "O mosqueteiro é tratado como se possuísse o talento Combate com Duas Armas enquanto empunha uma rapieira e uma pistola juntas, e não provoca ataques de oportunidade ao disparar sua pistola."
  - Flags: tratado como se tivesse; nota: enquanto empunha uma rapieira e uma pistola juntas
  - Combate com Duas Armas: existe: talento geral (Talento de Combate)

- **g2** (confiança média): fixo: Fabricação de Armas
  - Frase: "O mosqueteiro ganha os talentos bônus Fabricação de Armas, mas estes talentos se aplicam apenas a pistolas."
  - Flags: nota: mas estes talentos se aplicam apenas a pistolas
  - Fabricação de Armas: existe: talento geral (Talentos Gerais)

### Mosqueteiro / Talentos Cavalheirescos

- Tipo: característica de arquétipo · Nível: 5 · Origem: `arch:espadachim/mosqueteiro:talentos-cavalheirescos`

- **g1** (confiança alta): fixo: Recarga Rápida
  - Frase: "O mosqueteiro ganha Recarga Rápida como um talento bônus."
  - Se já possui: categoria: combate
  - Recarga Rápida: existe: talento geral (Talento de Combate)

### Técnicas de Investida / Talento de Combate

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:espadachim/tecnicas-de-investida:talento-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "O espadachim ganha um talento de combate adicional."

### Técnicas de Investida / Talento Crítico

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:espadachim/tecnicas-de-investida:talento-critico`

- **g1** (confiança média): talento que exija Foco Crítico
  - Frase: "O espadachim ganha um talento que exija Foco Crítico e cumpre o pré-requisito desse talento."
  - Foco Crítico: NÃO existe no catálogo

**Descartados:**

- Treino com armas do espadachim: ganha os benefícios do talento (não concede o talento) (Acuidade com Arma) — "Ele ganha os benefícios do talento Acuidade com Arma para todas as armas corpo a corpo perfurantes, leves, de uma mão."
- Treino com armas do espadachim: ganha os benefícios do talento (não concede o talento) (Crítico Aprimorado) — "No 9º nível, ele ganha os benefícios do talento Crítico Aprimorado."
- Desviar Flechas: ganha os benefícios do talento (não concede o talento) (Desviar Flechas) — "No 2º nível, o espadachim ganha os benefícios do talento Desviar Flechas ao empunhar uma arma perfurante leve ou de uma mão."
- Desviar Flechas: alternativa "se já possui" sem concessão acima — "Se já possuir esse talento, pode escolher outro talento de combate que atenda aos pré-requisitos."

## Geomante

### Guardião dos Planos / Condutor Planar

- Tipo: característica de arquétipo · Nível: 16 · Origem: `arch:geomante/guardiao-dos-planos:condutor-planar`

- **g1** (confiança baixa): livre: talento de Conduto
  - Frase: "Ele recebe 1 talento de Conduto como talento bônus, desde que cumpra os pré-requisitos."
  - Flags: deve cumprir pré-requisitos

## Guerreiros

### Corrida Blindada

- Tipo: talento de classe · Nível: — · Origem: `talent:guerreiros:corrida-blindada`

- **g1** (confiança alta): fixo: Correr
  - Frase: "O guerreiro ganha o talento Correr como talento bônus."
  - Correr: NÃO existe no catálogo

### Maestria de Item

- Tipo: talento de classe · Nível: — · Origem: `talent:guerreiros:maestria-de-item`

- **g1** (confiança baixa): livre: talento de maestria de item
  - Frase: "Recebe um talento de maestria de item como bônus, funcionando com qualquer arma mágica que empunhar."

### Ofensivas de Combate

- Tipo: característica de classe · Nível: 2 · Origem: `feature:guerreiros:ofensivas-de-combate`

- **g1** (confiança baixa): livre: os talentos aprimorados para manobras de combate
  - Frase: "Ele recebe um talento bônus dentre os talentos “aprimorados” para manobras de combate, como Investida Brutal Aprimorada, mesmo que não possua os pré-requisitos normais para esse talento."
  - Flags: ignora pré-requisitos

### Gladiador / Ágil

- Tipo: característica de arquétipo · Nível: 15 · Origem: `arch:guerreiros/gladiador:agil`

- **g1** (confiança média): fixo: Ágil
  - Frase: "Nos níveis 15 e 17, o gladiador ganha o talento Ágil como talento bônus."
  - Flags: níveis 15, 17; nota: talento descrito no próprio texto da característica
  - Ágil: existe: talento geral (Talento de Combate)

### Gladiador / Crítico Sangrante

- Tipo: característica de arquétipo · Nível: 15 · Origem: `arch:guerreiros/gladiador:critico-sangrante`

- **g1** (confiança média): fixo: Crítico Sangrante
  - Frase: "No 15º nível, um gladiador ganha Crítico Sangrante como talento bônus."
  - Flags: níveis 15; nota: talento descrito no próprio texto da característica
  - Se já possui: livre: outro talento para o qual se qualifique
  - Crítico Sangrante: existe: talento geral (Talento de Combate)

### Gladiador / Crítico Cansativo

- Tipo: característica de arquétipo · Nível: 18 · Origem: `arch:guerreiros/gladiador:critico-cansativo`

- **g1** (confiança média): fixo: Crítico Cansativo
  - Frase: "No 18º nível, um gladiador ganha Crítico Cansativo como talento bônus."
  - Flags: níveis 18; nota: talento descrito no próprio texto da característica
  - Se já possui: livre: outro talento para o qual se qualifique
  - Crítico Cansativo: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Guerreiro-Besta

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:guerreiro-besta`

- **g1** (confiança média): fixo: Ataque Poderoso
  - Frase: "O gladiador ganha o talento Ataque Poderoso."
  - Ataque Poderoso: existe: talento geral (Talento de Combate)

- **g2** (confiança alta): escolha de um: Investida | Ficar Firme | Foco em Arma
  - Frase: "No 10º nível: O gladiador ganha Investida, Ficar Firme, ou Foco em Arma (qualquer arma corpo a corpo) como talento bônus."
  - Flags: níveis 10
  - Investida: existe: talento da classe Cavaleiro; talento geral (Talentos Gerais)
  - Ficar Firme: existe: talento geral (Talento de Combate)
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Lâmina e Escudo

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:lamina-e-escudo`

- **g1** (confiança alta): escolha de um: Golpe com Escudo Aprimorado | Luta com Duas Armas
  - Frase: "O gladiador ganha Golpe com Escudo Aprimorado ou Luta com Duas Armas como talento bônus."
  - Golpe com Escudo Aprimorado: existe: talento geral (Talento de Combate)
  - Luta com Duas Armas: NÃO existe no catálogo

- **g2** (confiança alta): escolha de um: Golpe com Escudo Aprimorado | Luta com Duas Armas | Foco em Escudo
  - Frase: "No 10º nível: O gladiador ganha Golpe com Escudo Aprimorado, Luta com Duas Armas, ou Foco em Escudo como talento bônus."
  - Flags: níveis 10
  - Golpe com Escudo Aprimorado: existe: talento geral (Talento de Combate)
  - Luta com Duas Armas: NÃO existe no catálogo
  - Foco em Escudo: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Dupla Lâmina

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:dupla-lamina`

- **g1** (confiança alta): fixo: Luta com Duas Armas
  - Frase: "O gladiador ganha Luta com Duas Armas como talento bônus."
  - Luta com Duas Armas: NÃO existe no catálogo

- **g2** (confiança alta): escolha de um: Golpe Duplo | Luta com Duas Armas Aprimorada | Foco em Arma
  - Frase: "No 10º nível: O gladiador ganha Golpe Duplo, Luta com Duas Armas Aprimorada, ou Foco em Arma (qualquer arma corpo a corpo) como talento bônus."
  - Flags: níveis 10
  - Golpe Duplo: existe: talento geral (Talento de Combate)
  - Luta com Duas Armas Aprimorada: existe: talento geral (Talento de Combate)
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Carrasco

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:carrasco`

- **g1** (confiança alta): fixo: Ataque Poderoso
  - Frase: "O gladiador ganha Ataque Poderoso como talento bônus."
  - Ataque Poderoso: existe: talento geral (Talento de Combate)

- **g2** (confiança alta): escolha de um: Cortar | Exibição Cativante | Foco em Arma
  - Frase: "No 10º nível: O gladiador ganha Cortar, Exibição Cativante, ou Foco em Arma (qualquer arma corpo a corpo) como talento bônus."
  - Flags: níveis 10
  - Cortar: existe: talento geral (Talento de Combate)
  - Exibição Cativante: existe: talento geral (Talento de Combate)
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Exótico

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:exotico`

- **g1** (confiança alta): fixo: Proficiência em Armas Exóticas
  - Frase: "O gladiador ganha Proficiência em Armas Exóticas como talento bônus."
  - Proficiência em Armas Exóticas: existe: talento geral (Talento de Combate); talento geral (Talento de Tecnologia)

- **g2** (confiança alta): escolha de um: Exibição Cativante | Ataque Poderoso | Foco em Arma
  - Frase: "No 10º nível: O gladiador ganha Exibição Cativante, Ataque Poderoso, ou Foco em Arma como talento bônus."
  - Flags: níveis 10
  - Exibição Cativante: existe: talento geral (Talento de Combate)
  - Ataque Poderoso: existe: talento geral (Talento de Combate)
  - Foco em Arma: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Rede e Tridente

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:rede-e-tridente`

- **g1** (confiança alta): escolha de um: Investida | Luta com Duas Armas | Destreza em Armas
  - Frase: "No 10º nível: O gladiador ganha Investida, Luta com Duas Armas, ou Destreza em Armas como talento bônus."
  - Flags: níveis 10
  - Investida: existe: talento da classe Cavaleiro; talento geral (Talentos Gerais)
  - Luta com Duas Armas: NÃO existe no catálogo
  - Destreza em Armas: existe: talento geral (Talento de Combate)

### Estilos de Gladiador / Técnico

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:guerreiros/estilos-de-gladiador:tecnico`

- **g1** (confiança alta): fixo: Aprimoramento em Agarrar
  - Frase: "O gladiador ganha Aprimoramento em Agarrar como talento bônus."
  - Aprimoramento em Agarrar: existe: talento geral (Talento de Combate)

- **g2** (confiança alta): escolha de um: Desarmar Aprimorado | Atropelar Aprimorado | Avançar
  - Frase: "No 10º nível: O gladiador ganha Desarmar Aprimorado, Atropelar Aprimorado, ou Avançar como talento bônus."
  - Flags: níveis 10
  - Desarmar Aprimorado: existe: talento geral (Talento de Combate)
  - Atropelar Aprimorado: existe: talento geral (Talento de Combate)
  - Avançar: existe: talento geral (Talento de Combate)

**Descartados:**

- Ataque Penetrante Maior: concessão de si mesmo (Ataque Penetrante Maior) — "Concede Ataque Penetrante Maior como talento bônus."
- Ataque Penetrante: concessão de si mesmo (Ataque Penetrante) — "Concede talento Ataque Penetrante como bônus."
- Talentos de Guerreiro: progressão normal de talentos da classe — "A partir do 2º nível, o guerreiro ganha um talento de guerreiro."
- Talentos Avançados de Guerreiro: lista anunciada sem nomes legíveis — "No 14º nível, e a cada dois níveis posteriores, um guerreiro pode escolher um dos seguintes talentos avançados de guerreiro em lugar de um t"

## Ilusionista

### Sábio dos Sonhos / Oneiromancia

- Tipo: característica de arquétipo · Nível: 13 · Origem: `arch:ilusionista/sabio-dos-sonhos:oneiromancia`

- **g1** (confiança alta): fixo: Sonhador Lúcido
  - Frase: "Ele recebe o talento Sonhador Lúcido como talento bônus, sem precisar cumprir os pré-requisitos."
  - Flags: ignora pré-requisitos
  - Sonhador Lúcido: NÃO existe no catálogo

### Sábio dos Sonhos / Segredos do Sonho

- Tipo: característica de arquétipo · Nível: 16 · Origem: `arch:ilusionista/sabio-dos-sonhos:segredos-do-sonho`

- **g1** (confiança alta): fixo: Segredos Sonhados
  - Frase: "Ele recebe o talento Segredos Sonhados como talento bônus, sem precisar cumprir os pré-requisitos."
  - Flags: ignora pré-requisitos
  - Segredos Sonhados: NÃO existe no catálogo

### Sábio dos Sonhos / Tocado pelos Sonhos

- Tipo: característica de arquétipo · Nível: 20 · Origem: `arch:ilusionista/sabio-dos-sonhos:tocado-pelos-sonhos`

- **g1** (confiança média): fixo: Infusão Planar
  - Frase: "Além disso, ele recebe Infusão Planar como talento bônus e obtém o benefício da Dimensão dos Sonhos."
  - Se já possui: livre: a versão aprimorada ou outro talento de sua escolha
  - Infusão Planar: NÃO existe no catálogo

### Poderes do Véu / Treinamento Arcano

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:ilusionista/poderes-do-veu:treinamento-arcano`

- **g1** (confiança baixa): livre: talento de criação de itens ou metamágico
  - Frase: "O ilusionista pode selecionar um talento de criação de itens ou metamágico."
  - Flags: deve cumprir pré-requisitos

### Talentos de Arma Ilusória / Disruptivo

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:ilusionista/talentos-de-arma-ilusoria:disruptivo`

- **g1** (confiança alta): fixo: Disruptivo
  - Frase: "O lâmina fantasma recebe Disruptivo como talento bônus."
  - Disruptivo: existe: talento geral (Talento de Combate)

### Talentos de Arma Ilusória / Quebra-Magias

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:ilusionista/talentos-de-arma-ilusoria:quebra-magias`

- **g1** (confiança alta): fixo: Quebrador
  - Frase: "O lâmina fantasma recebe Quebrador de feitiços como talento bônus."
  - Quebrador: NÃO existe no catálogo

### Poderes de Véu do Sábio dos Sonhos / Sonhador Aventureiro

- Tipo: item de lista de escolha · Nível: — · Origem: `cat:ilusionista/poderes-de-veu-sabio-dos-sonhos:sonhador-aventureiro`

- **g1** (confiança alta): fixo: Sonhador Experiente
  - Frase: "Ele recebe o talento Sonhador Experiente como talento bônus, sem precisar cumprir os pré-requisitos."
  - Flags: ignora pré-requisitos
  - Sonhador Experiente: NÃO existe no catálogo

- **g2** (confiança alta): fixo: Andarilho dos Sonhos
  - Frase: "No 12º nível, ele recebe Andarilho dos Sonhos como talento bônus, também sem precisar cumprir os pré-requisitos."
  - Flags: níveis 12; ignora pré-requisitos
  - Andarilho dos Sonhos: NÃO existe no catálogo

## Invocador

### Pacto do Guardião

- Tipo: talento de classe · Nível: — · Origem: `talent:invocador:pacto-do-guardiao`

- **g1** (confiança alta): talento da classe guerreiros
  - Frase: "O invocador escolhe um talento de Guerreiro que seu avatar qualifica, usando os DV do avatar como seu nível de Knight."

### Invocação Aprimorada

- Tipo: característica de classe · Nível: 2 · Origem: `feature:invocador:invocacao-aprimorada`

- **g1** (confiança média): fixo: Invocação Aprimorada
  - Frase: "O invocador recebe Invocação Aprimorada como um talento bônus."
  - Flags: ignora pré-requisitos; nota: talento descrito no próprio texto da característica
  - Se já possui: livre: outro talento não-combatente para o qual atenda aos pré-requisitos
  - Invocação Aprimorada: NÃO existe como talento (só como característica da classe Invocador)

## Ladrão

### Especialista em Armadura

- Tipo: talento de classe · Nível: — · Origem: `talent:ladrao:especialista-em-armadura`

- **g1** (confiança alta): fixo: Proficiência em Armadura Média
  - Frase: "Um ladino com este talento ganha Proficiência em Armadura Média como um talento bônus."
  - Proficiência em Armadura Média: existe: talento geral (Talento de Combate)

### Asso do Baralho

- Tipo: talento de classe · Nível: — · Origem: `talent:ladrao:asso-do-baralho`

- **g1** (confiança alta): fixo: Mão Mortal
  - Frase: "O ladino ganha o talento "Mão Mortal" como um talento adicional, mesmo que não cumpra os pré-requisitos."
  - Flags: ignora pré-requisitos
  - Mão Mortal: existe: talento geral (Ladrão)

### Talento de Cavaleiro

- Tipo: talento de classe · Nível: — · Origem: `talent:ladrao:talento-de-cavaleiro`

- **g1** (confiança alta): talento da classe cavaleiro
  - Frase: "Um ladino pode ganhar qualquer talento de Cavaleiro para o qual se qualifique no lugar de um talento de ladino."
  - Flags: nota: no lugar de um talento de ladino

### Agente / Disfarce Rápido

- Tipo: característica de arquétipo · Nível: 7 · Origem: `arch:ladrao/agente:disfarce-rapido`

- **g1** (confiança média): fixo: Disfarce Rápido
  - Frase: "Um agente ganha o talento de ladino Disfarce Rápido, e ele pode criar um disfarce duas vezes mais rápido que o normal, mesmo com esse talento (ele pode criar um disfarce que envolve apenas detalhes menores como uma ação padrão)."
  - Disfarce Rápido: existe: talento geral (Ladrão)

### Agente / Super Agente

- Tipo: característica de arquétipo · Nível: 20 · Origem: `arch:ladrao/agente:super-agente`

- **g1** (confiança média): fixo: Mestre do Disfarce
  - Frase: "No 20º nível, um agente ganha o talento avançado de ladino Mestre do Disfarce e pode usá-lo um número ilimitado de vezes por dia."
  - Flags: níveis 20
  - Mestre do Disfarce: existe: talento geral (Talentos Gerais)

## Mago Branco

### Treinamento de Reserva

- Tipo: talento de classe · Nível: — · Origem: `talent:mago-branco:treinamento-de-reserva`

- **g1** (confiança alta): categoria: reserva
  - Frase: "A maga branca pode escolher um talento de reserva como talento bônus."
  - Flags: deve cumprir pré-requisitos

### Conjuradora Focada

- Tipo: característica de classe · Nível: 6 · Origem: `feature:mago-branco:conjuradora-focada`

- **g1** (confiança alta): fixo: Conjuração em Combate
  - Frase: "A maga branca recebe Conjuração em Combate como talento bônus."
  - Se já possui: escolha de um: Conjuradora Agarrada | Concentração Incomum
  - Conjuração em Combate: existe: talento geral (Talentos Gerais)
  - Conjuradora Agarrada: NÃO existe no catálogo
  - Concentração Incomum: existe: talento geral (Talentos Gerais)

### Lorde Radiante / Ancestralidade do Devorador de Pecados

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:mago-branco/lorde-radiante:ancestralidade-do-devorador-de-pecados`

- **g1** (confiança baixa): livre: talento racial
  - Frase: "A cada dois níveis subsequentes, quando o lorde radiante receber um talento de mago, ele pode, em vez disso, escolher um talento racial para o qual possua os pré-requisitos."

**Descartados:**

- Foco em Magia: concessão de si mesmo (Foco em Magia) — "A maga branca escolhe uma escola de magia e recebe Foco em Magia como talento bônus."

## Mago Negro

### Foco em Magia

- Tipo: talento de classe · Nível: — · Origem: `talent:mago-negro:foco-em-magia`

- **g1** (confiança alta): escolha de um: Foco Elemental | Foco nas Trevas
  - Frase: "O mago negro adquire Foco Elemental (escolha um elemento e ganhe +1 em todas as suas ações com ele, mas ganha -1 em todas as ações com o elemento oposto a ele) ou Foco nas Trevas (mesma coisa, só que com -1 com maigas de luz) como talento bônus."
  - Foco Elemental: existe: talento geral (Talentos Gerais)
  - Foco nas Trevas: existe: talento geral (Talentos Gerais)

**Descartados:**

- Aeromante / Mestre dos Ventos: lista anunciada sem nomes legíveis — "Ele pode aplicar um dos seguintes talentos metamágicos a qualquer magia de elemento vento sem aumentar o custo de Slot:"

## Mago do Tempo

### Treinamento Mágico

- Tipo: talento de classe · Nível: — · Origem: `talent:mago-do-tempo:treinamento-magico`

- **g1** (confiança baixa): livre: talento de criação de itens ou metamágico
  - Frase: "Benefícios: O mago pode escolher um talento de criação de itens ou metamágico, desde que cumpra os pré-requisitos."
  - Flags: deve cumprir pré-requisitos

### Treinamento de Reserva

- Tipo: talento de classe · Nível: — · Origem: `talent:mago-do-tempo:treinamento-de-reserva`

- **g1** (confiança média): categoria: reserva
  - Frase: "Benefícios: O mago pode escolher um talento de Reserva."
  - Flags: deve cumprir pré-requisitos

### Cronodançarino / Equilíbrio do Tempo

- Tipo: característica de arquétipo · Nível: 10 · Origem: `arch:mago-do-tempo/cronodancarino:equilibrio-do-tempo`

- **g1** (confiança alta): fixo: Apreensão com Arma Leve
  - Frase: "No 10º nível, o cronodançarino recebe Apreensão com Arma Leve como talento bônus."
  - Flags: níveis 10
  - Apreensão com Arma Leve: NÃO existe no catálogo

**Descartados:**

- Familiar: concessão de si mesmo (Familiar) — "Benefícios: O mago ganha o talento Familiar."
- Foco em Magia: concessão de si mesmo (Foco em Magia) — "recebe Foco em Magia como talento bônus."

## Monge

### Talento de Combate

- Tipo: talento de classe · Nível: — · Origem: `talent:monge:talento-de-combate`

- **g1** (confiança alta): categoria: combate
  - Frase: "Você ganha um talento de combate bônus."

### Talento de Estilo

- Tipo: talento de classe · Nível: — · Origem: `talent:monge:talento-de-estilo`

- **g1** (confiança média): categoria: estilo
  - Frase: "Você pode escolher um talento de estilo, ou qualquer talento que exija um talento de estilo como pré-requisito."
  - Flags: nota: ou qualquer talento que exija um talento de estilo como pré-requisito

### Artes Marciais

- Tipo: característica de classe · Nível: 2 · Origem: `feature:monge:artes-marciais`

- **g1** (confiança alta): fixo: Golpe Desarmado Aprimorado
  - Frase: "O monge recebe Golpe Desarmado Aprimorado como um talento bônus."
  - Golpe Desarmado Aprimorado: existe: talento geral (Talento de Combate)

**Descartados:**

- Talentos de Monge: progressão normal de talentos da classe — "A partir do 7º nível, o monge recebe um talento de monge."

## Necromante

### Vida Aumentada

- Tipo: talento de classe · Nível: — · Origem: `talent:necromante:vida-aumentada`

- **g1** (confiança alta): fixo: Sobrevivente
  - Frase: "Também recebe o talento Sobrevivente como bônus."
  - Sobrevivente: existe: talento geral (Talentos Gerais)

**Descartados:**

- Curandeiro de Não-Vida: ganha os benefícios do talento (não concede o talento) (Magia Potencializada) — "As magias, habilidades similares a magias e habilidades sobrenaturais do necromante usadas para curar mortos-vivos ganham os benefícios do t"
- Curandeiro de Não-Vida: ganha os benefícios do talento (não concede o talento) (Magia Maximizada) — "No 16º nível, esses efeitos também recebem os benefícios do talento Magia Maximizada (Maximize Spell)."

## Paladino

### Personalidade Antagônica

- Tipo: talento de classe · Nível: — · Origem: `talent:paladino:personalidade-antagonica`

- **g1** (confiança alta): fixo: Provocar
  - Frase: "Você ganha Provocar como um talento bônus."
  - Provocar: existe: talento da classe Cavaleiro das Trevas; talento da classe Guerreiros; talento da classe Paladino; talento geral (Talentos Gerais)

### Treinamento da Mão Divina

- Tipo: talento de classe · Nível: — · Origem: `talent:paladino:treinamento-da-mao-divina`

- **g1** (confiança alta): escolha de um: Bênção Maior | Carga Radiante | Recompensa da Graça | Recompensa da Vida | Bênção Suprema | Palavra de Cura
  - Frase: "Você pode escolher este talento para ganhar um dos seguintes talentos como bônus: Bênção Maior, Carga Radiante, Recompensa da Graça, Recompensa da Vida, Bênção Suprema ou Palavra de Cura."
  - Flags: deve cumprir pré-requisitos
  - Bênção Maior: NÃO existe no catálogo
  - Carga Radiante: NÃO existe no catálogo
  - Recompensa da Graça: NÃO existe no catálogo
  - Recompensa da Vida: NÃO existe no catálogo
  - Bênção Suprema: NÃO existe no catálogo
  - Palavra de Cura: NÃO existe no catálogo

### Controle de Ameaça

- Tipo: talento de classe · Nível: — · Origem: `talent:paladino:controle-de-ameaca`

- **g1** (confiança alta): fixo: Antagonizar
  - Frase: "Você ganha o talento Antagonizar como bônus."
  - Antagonizar: NÃO existe no catálogo

**Descartados:**

- Bênção Extra: concessão de si mesmo (Bênção Extra) — "Você ganha Bênção Extra como talento bônus."
- Imposição das Mãos Extra: concessão de si mesmo (Imposição das Mãos Extra) — "Você ganha Imposição das Mãos Extra como talento bônus."

## Talentos gerais

### Armeiro (Atirador)

- Tipo: talento geral · Nível: — · Origem: `general:armeiro`

- **g1** (confiança alta): fixo: Armeiro
  - Frase: "O atirador também recebe Armeiro como talento bônus."
  - Armeiro: existe: talento geral (Atirador)

### Triunfo da Revolução (Obra-prima do Bardo) (Metacanto)

- Tipo: talento geral · Nível: — · Origem: `general:triunfo-da-revolucao-obra-prima-do-bardo`

- **g1** (confiança média): categoria: trabalho-em-equipe
  - Frase: "Ao aprender esta obra-prima, escolha um talento de trabalho em equipe para o qual você atenda os pré-requisitos."
  - Flags: ignora pré-requisitos

### Golpe Pesado Aprimorado (Talentos de Estilo)

- Tipo: talento geral · Nível: — · Origem: `general:golpe-pesado-aprimorado`

- **g1** (confiança média): fixo: Golpeador Não Letal
  - Frase: "Enquanto estiver no Estilo Shinsect Riot e empunhando um cassetete, tonfa ou bastão, você é tratado como se tivesse o talento Golpeador Não Letal ao escolher causar dano não letal."
  - Flags: tratado como se tivesse
  - Golpeador Não Letal: NÃO existe no catálogo

- **g2** (confiança média): fixo: Domínio de Armas de Arremesso Explosivas
  - Frase: "Além disso, é tratado como se tivesse o talento Domínio de Armas de Arremesso Explosivas."
  - Flags: tratado como se tivesse
  - Domínio de Armas de Arremesso Explosivas: NÃO existe no catálogo

- **g3** (confiança média): fixo: Perturbador
  - Frase: "Enquanto estiver no Estilo Tático Turco e em alcance corpo a corpo de um conjurador, você é tratado como se tivesse o talento Perturbador."
  - Flags: tratado como se tivesse
  - Perturbador: existe: talento geral (Talentos de Estilo)

**Descartados:**

- Golpe Pesado Aprimorado (Talentos de Estilo): ganha os benefícios do talento (não concede o talento) (Finta à Distância) — "Enquanto estiver no Estilo Shinsect Riot e empunhando uma arma de fogo pequena, você ganha os benefícios do talento Finta à Distância."

## Raças

### Humanos / Talentosos

- Tipo: característica de raça · Nível: — · Origem: `race:humanos:talentosos`

- **g1** (confiança média): livre: um talento à sua escolha
  - Frase: "Você adquire um talento a sua escolha."

## Em dúvida (para revisão)

- Arqueiro / Atirador de Elite / Estilo de Vigilância (g1, fixo: Estilo de Vigilância): confiança média
- Arqueiro / Atirador de Elite / Estilo de Vigilância (g2, fixo: Foco em Arma): confiança média
- Atirador / Armeiro (g1, fixo: Armeiro): confiança média
- Atirador / Cowboy / Combate Montado (g1, fixo: Combate Montado): confiança média
- Atirador / Cowboy / Artilharia Montada (g1, fixo: Artilharia Montada): confiança média
- Bardo / Malabarista / Reações Rápidas (g1, fixo: Desviar Flechas): "Desviar Flechas" existe só como característica, não como talento
- Berserker / Saqueador / Ataque Poderoso (g1, fixo: Ataque Poderoso): confiança média
- Cavaleiro / Mestre das Armaduras (g1, livre: talento de maestria em armadura ou escudo): confiança baixa; alvo livre: sem lista no catálogo
- Cavaleiro / Treinamento Defensivo Extra (g1, livre: talento da lista defensiva): confiança baixa; alvo livre: sem lista no catálogo
- Cavaleiro / Mestre Armeiro (g1, fixo: Criar Armas + Armaduras Mágicas + Artesão Mestre): confiança média; "Criar Armas" não existe no catálogo; "Armaduras Mágicas" não existe no catálogo; "Artesão Mestre" não existe no catálogo
- Cavaleiro / Quebra-Inimigos / Destruição Aprimorada (g1, fixo: Destruição Aprimorada): confiança média
- Cavaleiro / Talentos de Árvore / Linha na Areia (g1, fixo: Reflexos de Combate): confiança baixa; concessão temporária (modo), talvez não seja bônus fixo
- Clérigo / Talento de Canalização (g1, talento que exija Canalizar Energia): confiança média; "Canalizar Energia" existe só como característica, não como talento
- Clérigo / Guarda Negro / Foco em Arma (g1, fixo: Foco em Arma): confiança média
- Clérigo / Cruzado / Foco em Arma (g1, fixo: Foco em Arma): confiança média
- Dançarino / Talentos de Dança / Talento de Estilo (g1, categoria: estilo): confiança média
- Dragoon / Golpe com o Cabo (g1, fixo: Aprimorar Derrubar): confiança média
- Dragoon / Mestre da Lança / Mobilidade (g1, fixo: Mobilidade): confiança média
- Dragoon / Lanceiro / Agilidade de Campo de Batalha (g1, fixo: Mobilidade): confiança média
- Dragoon / Lançador Distante / Tiro à Queima-Roupa (g1, fixo: Tiro à Queima-Roupa): confiança média
- Espadachim / Treino com armas do espadachim (g1, fixo: Acuidade com Arma): confiança média
- Espadachim / Mobilidade (g1, fixo: Mobilidade): confiança média
- Espadachim / Mosqueteiro / Treino de Mosqueteiro (g1, fixo: Combate com Duas Armas): confiança média
- Espadachim / Mosqueteiro / Treino de Mosqueteiro (g2, fixo: Fabricação de Armas): confiança média
- Espadachim / Técnicas de Investida / Talento Crítico (g1, talento que exija Foco Crítico): confiança média; "Foco Crítico" não existe no catálogo
- Geomante / Guardião dos Planos / Condutor Planar (g1, livre: talento de Conduto): confiança baixa; alvo livre: sem lista no catálogo
- Guerreiros / Maestria de Item (g1, livre: talento de maestria de item): confiança baixa; alvo livre: sem lista no catálogo
- Guerreiros / Ofensivas de Combate (g1, livre: os talentos aprimorados para manobras de combate): confiança baixa; alvo livre: sem lista no catálogo
- Guerreiros / Gladiador / Ágil (g1, fixo: Ágil): confiança média
- Guerreiros / Gladiador / Crítico Sangrante (g1, fixo: Crítico Sangrante): confiança média
- Guerreiros / Gladiador / Crítico Cansativo (g1, fixo: Crítico Cansativo): confiança média
- Guerreiros / Estilos de Gladiador / Guerreiro-Besta (g1, fixo: Ataque Poderoso): confiança média
- Ilusionista / Sábio dos Sonhos / Tocado pelos Sonhos (g1, fixo: Infusão Planar): confiança média; "Infusão Planar" não existe no catálogo
- Ilusionista / Poderes do Véu / Treinamento Arcano (g1, livre: talento de criação de itens ou metamágico): confiança baixa; alvo livre: sem lista no catálogo
- Invocador / Invocação Aprimorada (g1, fixo: Invocação Aprimorada): confiança média; "Invocação Aprimorada" existe só como característica, não como talento
- Ladrão / Agente / Disfarce Rápido (g1, fixo: Disfarce Rápido): confiança média
- Ladrão / Agente / Super Agente (g1, fixo: Mestre do Disfarce): confiança média
- Mago Branco / Lorde Radiante / Ancestralidade do Devorador de Pecados (g1, livre: talento racial): confiança baixa; alvo livre: sem lista no catálogo
- Mago do Tempo / Treinamento Mágico (g1, livre: talento de criação de itens ou metamágico): confiança baixa; alvo livre: sem lista no catálogo
- Mago do Tempo / Treinamento de Reserva (g1, categoria: reserva): confiança média
- Monge / Talento de Estilo (g1, categoria: estilo): confiança média
- Talentos gerais / Triunfo da Revolução (Obra-prima do Bardo) (Metacanto) (g1, categoria: trabalho-em-equipe): confiança média
- Talentos gerais / Golpe Pesado Aprimorado (Talentos de Estilo) (g1, fixo: Golpeador Não Letal): confiança média; "Golpeador Não Letal" não existe no catálogo
- Talentos gerais / Golpe Pesado Aprimorado (Talentos de Estilo) (g2, fixo: Domínio de Armas de Arremesso Explosivas): confiança média; "Domínio de Armas de Arremesso Explosivas" não existe no catálogo
- Talentos gerais / Golpe Pesado Aprimorado (Talentos de Estilo) (g3, fixo: Perturbador): confiança média
- Raças / Humanos / Talentosos (g1, livre: um talento à sua escolha): confiança média; alvo livre: sem lista no catálogo
- Dançarino / Talentos de Dança / Danças Magistrais: "um dos seguintes talentos" sem nomes na frase — "A dançarina pode escolher um dos seguintes talentos de Obra-Prima Bardica:"
- Espadachim / Desviar Flechas: alternativa "se já possui" sem concessão lida acima — "Se já possuir esse talento, pode escolher outro talento de combate que atenda aos pré-requisitos."
- Guerreiros / Ataque Penetrante: o talento de classe "Ataque Penetrante" concede um talento de mesmo nome que EXISTE como geral; foi descartado como "concessão de si mesmo", mas pode ser a concessão do geral
- Guerreiros / Talentos Avançados de Guerreiro: "um dos seguintes talentos" sem nomes na frase — "No 14º nível, e a cada dois níveis posteriores, um guerreiro pode escolher um dos seguintes talentos avançados de guerre"
- Mago Branco / Foco em Magia: o talento de classe "Foco em Magia" concede um talento de mesmo nome que EXISTE como geral; foi descartado como "concessão de si mesmo", mas pode ser a concessão do geral
- Mago Negro / Aeromante / Mestre dos Ventos: "um dos seguintes talentos" sem nomes na frase — "Ele pode aplicar um dos seguintes talentos metamágicos a qualquer magia de elemento vento sem aumentar o custo de Slot:"
- Mago do Tempo / Familiar: o talento de classe "Familiar" concede um talento de mesmo nome que EXISTE como geral; foi descartado como "concessão de si mesmo", mas pode ser a concessão do geral
- Mago do Tempo / Foco em Magia: o talento de classe "Foco em Magia" concede um talento de mesmo nome que EXISTE como geral; foi descartado como "concessão de si mesmo", mas pode ser a concessão do geral
- NÃO LIDO: Cavaleiro / Quebra-Inimigos / Árvores de Talento: "Ele pode adquirir talentos adicionais por meio dos talentos adicionais de Cavaleiro."
- NÃO LIDO: Cavaleiro / Cavaleiro de Plutão / Arcana Cavalheiresca: "Ao escolher o talento Talento Extra de Cavaleiro, o cavaleiro de Plutão pode selecionar uma arcana cavalheiresca ou um talento de cavaleiro adicional."
- NÃO LIDO: Dançarino / Corifeu / Talentos de Corifeu: "Ela pode escolher talentos extras através de talentos equivalentes a Poder de Ki Extra para selecionar estes talentos."
- NÃO LIDO: Guerreiros / Gladiador / Estilo de Gladiador: "O gladiador pode ignorar pré-requisitos ao selecionar um talento bônus de seu estilo, seja por esta habilidade, talentos bônus como gladiador ou seleção geral de talentos."
- NÃO LIDO: Guerreiros / Gladiador / Estilo de Gladiador Aprimorado: "Ele pode ignorar pré-requisitos ao selecionar um talento bônus de seu estilo, seja por esta habilidade, talentos bônus como gladiador ou seleção geral de talentos."
- NÃO LIDO: Ilusionista / Mesmerista / Truques de Mesmerista: "O talento Extra Veil Powers concede truques adicionais."
- NÃO LIDO: Ilusionista / Lâmina Fantasma / Talentos de Arma Ilusória: "Um lâmina fantasma pode escolher talentos adicionais usando talentos Veio de poder extra"
- NÃO LIDO: Mago do Tempo / Foco em Magia: "Benefícios: Escolhe uma escola; recebe Foco em Magia como talento bônus."

## Talentos a criar

Nomes concedidos que não existem como talento em lugar nenhum (classe, arquétipo, geral): **31**. Os dados prontos estão em `talentos-a-criar.json`. NADA foi criado: o usuário aprova a lista primeiro.

### Tiro em Movimento

- Escopo sugerido: **classe Atirador** (só uma classe o concede)
- Concedido por: Atirador / Maestria no Estilo Atirador (`feature:atirador:maestria-no-estilo-atirador`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Desviar Flechas

- Escopo sugerido: **classe Bardo** (só uma classe o concede)
- Concedido por: Bardo / Malabarista / Reações Rápidas (`arch:bardo/malabarista:reacoes-rapidas`)
- Pré-requisitos: não se sabe
- Descrição: (característica de mesmo nome, conferir) No 2º nível, o espadachim ganha os benefícios do talento Desviar Flechas ao empunhar uma arma perfurante leve ou de uma mão. Ele não precisa de uma mão livre para usar esse talento. Se já possuir esse talento, pode escolher outro talento de combate que atenda aos pré-requisitos. Desviar Flechas: você pode desviar flechas e outros projéteis, impedindo que o a…
- Hoje existe só como: característica da classe Espadachim

### Agarrar Flechas

- Escopo sugerido: **classe Bardo** (só uma classe o concede)
- Concedido por: Bardo / Malabarista / Reações Rápidas (`arch:bardo/malabarista:reacoes-rapidas`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Criar Armas

- Escopo sugerido: **classe Cavaleiro** (só uma classe o concede)
- Concedido por: Cavaleiro / Mestre Armeiro (`talent:cavaleiro:mestre-armeiro`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Armaduras Mágicas

- Escopo sugerido: **classe Cavaleiro** (só uma classe o concede)
- Concedido por: Cavaleiro / Mestre Armeiro (`talent:cavaleiro:mestre-armeiro`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Artesão Mestre

- Escopo sugerido: **classe Cavaleiro** (só uma classe o concede)
- Concedido por: Cavaleiro / Mestre Armeiro (`talent:cavaleiro:mestre-armeiro`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Quebra-Magia

- Escopo sugerido: **classe Cavaleiro** (só uma classe o concede)
- Concedido por: Cavaleiro / Arcanas Cavalheirescas / Caçador de Magos (`cat:cavaleiro/arcanas-cavalheirescas:cacador-de-magos`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Mestre Artesão

- Escopo sugerido: **classe Cavaleiro das Trevas** (só uma classe o concede)
- Concedido por: Cavaleiro das Trevas / Ferreiro das Sombras / Talentos do Ferreiro das Sombras (`arch:cavaleiro-das-trevas/ferreiro-das-sombras:talentos-do-ferreiro-das-sombras`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Canalizar Energia

- Escopo sugerido: **classe Clérigo** (só uma classe o concede)
- Concedido por: Clérigo / Talento de Canalização (`talent:clerigo:talento-de-canalizacao`)
- Pré-requisitos: não se sabe
- Descrição: (característica de mesmo nome, conferir) No 2º nível, independentemente de alinhamento, qualquer clérigo pode liberar uma onda de energia ao canalizar o poder de sua fé através de seu símbolo sagrado (ou profano). Essa energia pode ser usada para causar ou curar dano, dependendo do tipo de energia canalizada e das criaturas afetadas. Um clérigo bom (ou um clérigo neutro que adore uma divindade boa)…
- Hoje existe só como: característica da classe Clérigo
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Combater com Duas Armas

- Escopo sugerido: **classe Dançarino** (só uma classe o concede)
- Concedido por: Dançarino / Akimbo / Dança Akimbo (`arch:dancarino/akimbo:danca-akimbo`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Foco Crítico

- Escopo sugerido: **classe Espadachim** (só uma classe o concede)
- Concedido por: Espadachim / Técnicas de Investida / Talento Crítico (`cat:espadachim/tecnicas-de-investida:talento-critico`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Correr

- Escopo sugerido: **classe Guerreiros** (só uma classe o concede)
- Concedido por: Guerreiros / Corrida Blindada (`talent:guerreiros:corrida-blindada`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Luta com Duas Armas

- Escopo sugerido: **classe Guerreiros** (só uma classe o concede)
- Concedido por: Guerreiros / Estilos de Gladiador / Lâmina e Escudo (`cat:guerreiros/estilos-de-gladiador:lamina-e-escudo`); Guerreiros / Estilos de Gladiador / Lâmina e Escudo (`cat:guerreiros/estilos-de-gladiador:lamina-e-escudo`); Guerreiros / Estilos de Gladiador / Dupla Lâmina (`cat:guerreiros/estilos-de-gladiador:dupla-lamina`); Guerreiros / Estilos de Gladiador / Rede e Tridente (`cat:guerreiros/estilos-de-gladiador:rede-e-tridente`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Sonhador Lúcido

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Sábio dos Sonhos / Oneiromancia (`arch:ilusionista/sabio-dos-sonhos:oneiromancia`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Segredos Sonhados

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Sábio dos Sonhos / Segredos do Sonho (`arch:ilusionista/sabio-dos-sonhos:segredos-do-sonho`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Infusão Planar

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Sábio dos Sonhos / Tocado pelos Sonhos (`arch:ilusionista/sabio-dos-sonhos:tocado-pelos-sonhos`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Quebrador

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Talentos de Arma Ilusória / Quebra-Magias (`cat:ilusionista/talentos-de-arma-ilusoria:quebra-magias`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Sonhador Experiente

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Poderes de Véu do Sábio dos Sonhos / Sonhador Aventureiro (`cat:ilusionista/poderes-de-veu-sabio-dos-sonhos:sonhador-aventureiro`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Andarilho dos Sonhos

- Escopo sugerido: **classe Ilusionista** (só uma classe o concede)
- Concedido por: Ilusionista / Poderes de Véu do Sábio dos Sonhos / Sonhador Aventureiro (`cat:ilusionista/poderes-de-veu-sabio-dos-sonhos:sonhador-aventureiro`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Invocação Aprimorada

- Escopo sugerido: **classe Invocador** (só uma classe o concede)
- Concedido por: Invocador / Invocação Aprimorada (`feature:invocador:invocacao-aprimorada`)
- Pré-requisitos: não se sabe
- Descrição: (característica de mesmo nome, conferir) O invocador recebe Invocação Aprimorada como um talento bônus. Esse talento não afeta seu avatar, apenas as criaturas invocadas por suas magias e habilidades. O invocador ignora quaisquer pré-requisitos para obter esse talento. Se ele já possuir Invocação Aprimorada, ele pode escolher outro talento não-combatente para o qual atenda aos pré-requisitos. Efeito…
- Hoje existe só como: característica da classe Invocador
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Conjuradora Agarrada

- Escopo sugerido: **classe Mago Branco** (só uma classe o concede)
- Concedido por: Mago Branco / Conjuradora Focada (`feature:mago-branco:conjuradora-focada`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Apreensão com Arma Leve

- Escopo sugerido: **classe Mago do Tempo** (só uma classe o concede)
- Concedido por: Mago do Tempo / Cronodançarino / Equilíbrio do Tempo (`arch:mago-do-tempo/cronodancarino:equilibrio-do-tempo`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Bênção Maior

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Carga Radiante

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Recompensa da Graça

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Recompensa da Vida

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Bênção Suprema

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Palavra de Cura

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Treinamento da Mão Divina (`talent:paladino:treinamento-da-mao-divina`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Antagonizar

- Escopo sugerido: **classe Paladino** (só uma classe o concede)
- Concedido por: Paladino / Controle de Ameaça (`talent:paladino:controle-de-ameaca`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição

### Golpeador Não Letal

- Escopo sugerido: **geral** (concedido por mais de uma classe, ou fora de classe)
- Concedido por: Talentos gerais / Golpe Pesado Aprimorado (Talentos de Estilo) (`general:golpe-pesado-aprimorado`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

### Domínio de Armas de Arremesso Explosivas

- Escopo sugerido: **geral** (concedido por mais de uma classe, ou fora de classe)
- Concedido por: Talentos gerais / Golpe Pesado Aprimorado (Talentos de Estilo) (`general:golpe-pesado-aprimorado`)
- Pré-requisitos: não se sabe
- Descrição: sem descrição
- Atenção: nome lido com confiança menor que alta: conferir a grafia

## Travas: nomes concedíveis que hoje são desconhecidos

Pré-requisitos de talento que citam um nome que o catálogo não conhece, e que é o alvo de alguma concessão. Hoje NÃO travam; com os talentos criados (ou só pela regra "trava mesmo se não existir") passariam a travar. A trava em si é da fase 1: o código não foi mudado.

- classe Arqueiro / **Passo do Saqueador** exige **Tiro em Movimento** — pré-requisito: `Arqueiro 8 e talento Tiro em Movimento`
- classe Guerreiros / **Dupla Empunhadura sem Esforço** exige **Combater com Duas Armas** — pré-requisito: `Guerreiro 6, talento Combater com Duas Armas`
- classe Paladino / **Personalidade Antagônica** exige **Antagonizar** — pré-requisito: `talento Antagonizar.`
- classe Paladino / **Verbo Ofensivo** exige **Antagonizar** — pré-requisito: `talento Antagonizar, 5 graduações em Intimidar.`
- geral (Talentos Gerais) / **Provocar** exige **Antagonizar** — pré-requisito: `Intimidar, talento Antagonizar.`

## Travas novas pela regra "trava sim, mesmo se não existir"

Todo talento cujo pré-requisito cita um talento de nome desconhecido (hoje não trava): **15** exigências em **15** talentos. Inclui os nomes não encontrados de `talentos-prereqs.md`. As marcadas "regra de categoria" não são nome de talento: precisam de decisão (ex.: "três talentos de metacanto").

- classe Arqueiro / **Passo do Saqueador**: exige **Tiro em Movimento** (concedível: ver acima) — pré-requisito: `Arqueiro 8 e talento Tiro em Movimento`
- classe Cavaleiro / **Líder Nato**: exige **Liderança** — pré-requisito: `arquétipo Senhor da Guerra, talento Liderança`
- classe Guerreiros / **Agilidade**: exige **Usar Arma Finesse** — pré-requisito: `Destreza 13, talento Usar Arma Finesse`
- classe Guerreiros / **Dupla Empunhadura sem Esforço**: exige **Combater com Duas Armas** (concedível: ver acima) — pré-requisito: `Guerreiro 6, talento Combater com Duas Armas`
- classe Guerreiros / **Mestre em Artes Marciais**: exige **Ataque Desarmado Aprimorado** — pré-requisito: `talento Ataque Desarmado Aprimorado, grupo de armas escolhido com Ataque Desarmado`
- classe Mago Negro / **Magia de Contra-Ataque Aprimorada**: exige **Contra-Conjuração Aprimorada** — pré-requisito: `Recurso de classe Magia de Contra-Ataque, talento Contra-Conjuração Aprimorada`
- classe Paladino / **Personalidade Antagônica**: exige **Antagonizar** (concedível: ver acima) — pré-requisito: `talento Antagonizar.`
- classe Paladino / **Verbo Ofensivo**: exige **Antagonizar** (concedível: ver acima) — pré-requisito: `talento Antagonizar, 5 graduações em Intimidar.`
- geral (Metacanto) / **Perfeição da Canção (Metacanto)**: regra de categoria: `ao menos três talentos de metacanto` — pré-requisito: `1 graduiação em performar, ao menos três talentos de metacanto`
- geral (Talento de Metamagia) / **Perfeição Mágica (Metamágica)**: regra de categoria: `pelo menos três talentos de metamágica` — pré-requisito: `15 graduações em Misticismo, pelo menos três talentos de metamágica`
- geral (Talento de Trabalho em equipe) / **Combo de Detonação**: regra de categoria: `qualquer talento de técnica de arma de nível 1` — pré-requisito: `qualquer talento de técnica de arma de nível 1, BBA +5`
- geral (Talento de Trabalho em equipe) / **Combo de Fragmentação**: regra de categoria: `qualquer talento de técnica de arma de nível 4` — pré-requisito: `qualquer talento de técnica de arma de nível 4, BBA +11`
- geral (Talento de Trabalho em equipe) / **Combo de Impacto**: regra de categoria: `qualquer talento de técnica de arma de nível 3` — pré-requisito: `qualquer talento de técnica de arma de nível 3, BBA +9`
- geral (Talento de Trabalho em equipe) / **Combo de Liquefação**: regra de categoria: `qualquer talento de técnica de arma de nível 2` — pré-requisito: `qualquer talento de técnica de arma de nível 2, BBA +7`
- geral (Talentos Gerais) / **Provocar**: exige **Antagonizar** (concedível: ver acima) — pré-requisito: `Intimidar, talento Antagonizar.`

## Fichas reais afetadas (só leitura)

- **Syrdin** — Necromante, nível 6
  - Vida Aumentada: ganharia FIXO Sobrevivente
- **oooo** — Arqueiro, nível 1
  - Estilo de Arqueria: ficaria PENDENTE (escolha de um: Mira Letal | Tiro à Distância | Tiro Focado | Tiro à Queima-Roupa | Tiro Preciso | Recarga Rápida | Tiro Rápido)
- **Mercúrio Zaram** — Atirador, nível 2
  - Pontaria: Recarregar: ganharia FIXO Recarga Rápida
  - Armeiro: ganharia FIXO Armeiro
  - Estilo do Atirador: ficaria PENDENTE (escolha de um: Mira Letal | Tiro Longo | Tiro à Queima-Roupa | Tiro Preciso | Saque Rápido | Recarga Rápida | Tiro Rápido)
- **Ophelia Salisko** — Espadachim, nível 2
  - Treino com armas do espadachim: ganharia FIXO Acuidade com Arma (conta como possuir)
- **Teste** — Atirador, nível 1
  - Armeiro: ganharia FIXO Armeiro
  - Estilo do Atirador: ficaria PENDENTE (escolha de um: Mira Letal | Tiro Longo | Tiro à Queima-Roupa | Tiro Preciso | Saque Rápido | Recarga Rápida | Tiro Rápido)
