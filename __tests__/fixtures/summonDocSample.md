# ISEKAI FANTASY 2.0

## Invocações | Vorlim — Sentinela de Musgo

**Versão:** 9.9 — amostra inventada para testes.

> **Nota administrativa — não publicar:** criatura que não existe no jogo.

---

# 1. Identidade da invocação

| Campo                   | Valor                    |
| ----------------------- | ------------------------ |
| Nome da espécie         | Vorlim                   |
| Título                  | Sentinela de Musgo       |
| Família                 | Guardas do Brejo         |
| Natureza                | Criatura vegetal         |
| Elemento                | Terra                    |
| Categoria de cadastro   | Invocação                |
| Classe de origem        | Druida                   |
| Arquétipo de origem     | Pastor das Raízes        |
| Nível de desbloqueio    | 5 da classe Druida       |
| Forma                   | Germinação               |
| Papel                   | Controle                 |
| Tamanho                 | Grande                   |
| Área ocupada no combate | 2 quadrados de 1 m × 1 m |
| Raridade                | Não aplicável            |
| Nível de Desafio        | Não aplicável            |
| EXP concedida           | 0                        |
| Drops                   | Nenhum                   |
| Imagem da forma         | Ainda não fornecida      |

### Resumo da criatura

Vorlim é um **amontoado** de musgo que caminha.

### Descrição completa

Seu corpo é feito de _raízes_ trançadas e pedras lisas.

Quando dorme, parece um tronco caído.

---

# 2. Atributos e informações de combate — nível 5

## 2.1. Atributos da espécie

| Atributo           | Valor | Modificador |
| ------------------ | ----: | ----------: |
| Força (FOR)        |    16 |          +3 |
| Destreza (DES)     |     8 |          -1 |
| Constituição (CON) |    15 |          +2 |
| Inteligência (INT) |     6 |          -2 |
| Sabedoria (SAB)    |    12 |          +1 |
| Carisma (CAR)      |     7 |          -2 |

## 2.2. Estatísticas derivadas

| Campo                         | Fórmula ou valor                                     |
| ----------------------------- | ---------------------------------------------------- |
| Nível de vínculo              | Nível atual do Druida que possui o laço              |
| Proficiência da invocação     | Bônus de Proficiência do invocador                   |
| PV máximos da forma inicial   | 6 × nível do Druida + MOD CON do invocador; mínimo 2 |
| CA da forma inicial           | 12 + MOD DES da criatura                             |
| Deslocamento terrestre        | 4 m por turno                                        |
| Deslocamento de escalada      | 2 m                                                  |
| Salvaguardas proficientes     | FOR e CON                                            |
| Salvaguardas sem proficiência | DES, INT, SAB e CAR                                  |
| Perícias especiais            | Furtividade +proficiencia                            |
| Reserva de MP/PC própria      | Nenhuma                                              |
| Iniciativa                    | Age logo após o invocador                            |
| Idiomas                       | Não fala                                             |
| Resistências                  | Cortante, Perfurante                                 |
| Sentidos especiais            | Visão no escuro 12 m                                 |

**Exemplo de cálculo (amostra):** Druida de nível 5.

- PV máximos: (6 × 5) + 2 = **32 PV**.
- A CA do Vorlim nunca soma armadura.

---

# 3. Laço e manifestação

## XX-DR-01 — Laço de Raízes

**Origem:** habilidade compartilhada dos pastores.

| Campo                       | Valor                                         |
| --------------------------- | --------------------------------------------- |
| Ativação                    | Ação Completa (invocador)                     |
| Gatilho/janela              | Há solo vivo por perto                        |
| Custo                       | 12 MP do invocador                            |
| Alcance de manifestação     | Solo vivo a até 6 m do invocador              |
| Distância máxima de vínculo | 30 m                                          |
| Duração                     | 10 minutos                                    |
| Limite                      | 2 guardas ativos por invocador                |
| Requisitos                  | Druida nível 5, Pastor das Raízes e solo vivo |

**Resumo:** Ergue o guarda do chão.

**Descrição completa:** O pastor planta uma semente e o guarda brota. A invocação termina se o solo secar. Dispensar o guarda exige uma Ação Livre. Caso seja banido, pode voltar pagando o custo. A derrota a 0 PV o impede de brotar até a próxima estação.

## Recuperação e persistência do vínculo

- Ao concluir descanso longo, o invocador recupera os PV do guarda.
- Adubo não cura o guarda.

---

# 4. Habilidades

## 4.1. XX-DR-01-A — Comando de Enredar

**Origem:** comportamento dos guardas.

| Campo          | Valor                  |
| -------------- | ---------------------- |
| Ativação       | Ação Bônus (invocador) |
| Gatilho/janela | No turno do invocador  |
| Custo          | 2 MP                   |
| Limite         | 2 vezes por combate    |
| Alcance        | Até 9 m \| linha reta  |
| Alvo           | 1 criatura inimiga     |
| Duração        | 2 rodadas              |
| Requisitos     | Guarda manifestado     |

**Resumo:** Raízes prendem um inimigo.

**Descrição completa:** O guarda afunda os dedos na terra.

As raízes surgem sob o alvo.

## 4.2. XX-DR-01-B — Casca Viva

**Origem:** habilidade exclusiva de Vorlim, adquirida na Germinação.

| Campo           | Valor                   |
| --------------- | ----------------------- |
| Ativação        | Reação (criatura)       |
| Gatilho/janela  | O guarda sofre dano     |
| Custo           | 3 MP                    |
| Limite          | 1/rodada                |
| Redução de dano | 1 + MOD CON da criatura |

**Resumo:** A casca engrossa.

**Descrição completa:** Placas de cortiça cobrem o corpo.

**Exemplo:** Um golpe de 10 vira 7.

## 4.3. XX-DR-01-C — Musgo Macio

| Campo    | Valor   |
| -------- | ------- |
| Ativação | Passiva |

**Resumo:** Quedas perto do guarda doem menos.

---

# 5. Progressão e formas evolutivas

| Nível do Druida | Marco        | Estado nesta entrega |
| --------------: | ------------ | -------------------- |
|               5 | Germinação   | Completa             |
|               9 | Floração     | A definir            |
|              13 | Frutificação | A definir            |

---

# 6. Orientação de cadastro

## 6.1. Catálogo

Instrução que o leitor não deve mostrar.

## 6.2. Casos de aceitação

| Cenário  | Resultado |
| -------- | --------- |
| Qualquer | Qualquer  |

**Fim da amostra.**
