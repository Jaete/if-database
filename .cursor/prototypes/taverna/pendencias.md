# Taverna: pendências (anotadas em 2026-12-24, fazer depois da rodada de correções da revisão)

1. **Música de fundo.** Arquivo do usuário em `public/taverna/audio/musica.mp3`. Tocar em loop na mesa (só após o clique em "Jogar"), com jeito diegético de ligar/desligar; sem o arquivo, silêncio sem erro.

2. **Efeitos sonoros próprios**, com fallback para os atuais (`lib/sheetSounds.ts`, mapeados em `components/CardGame/Table/useTableFx.ts` > `soundFor`) quando o arquivo não existir. Pasta `public/taverna/audio/sfx/`, um `.mp3` por nome:

   | Arquivo       | Momento                 | Fallback atual |
   | ------------- | ----------------------- | -------------- |
   | comprar.mp3   | comprar carta           | pageTurn       |
   | descartar.mp3 | descarte e troca de mão | crumple        |
   | mana.mp3      | baixar Veio de Mana     | spark          |
   | carta.mp3     | conjurar carta          | paperSlide     |
   | criatura.mp3  | criatura entra na mesa  | stampLight     |
   | ataque.mp3    | declarar ataque         | metal          |
   | bloqueio.mp3  | declarar bloqueio       | cloth          |
   | dano.mp3      | dano                    | knock          |
   | cura.mp3      | cura e reforço          | arcaneUp       |
   | morte.mp3     | criatura morre          | candle         |
   | sua-vez.mp3   | começa o seu turno      | smallBell      |
   | fim-turno.mp3 | sino / fim de turno     | dieBell        |
   | vitoria.mp3   | vitória                 | fanfare        |
   | derrota.mp3   | derrota e empate        | distantBell    |

3. **Revisar o deck.** O usuário pegou uma mão só de mana, sem criatura para jogar. Pedido: "possibilidade de revisar o deck". **Confirmar na retomada** se é ver/editar o baralho no jogo, ajustar a proporção/compra inicial (hoje 16 manas, 18 criaturas, 6 magias em 40), ou os dois.

Estado: nada commitado. O repositório tem mudanças de outra sessão (compras na ficha) que não são deste trabalho.

Correções da revisão concluídas (24/12). Sem conferência no navegador: vida nunca negativa, dano na conta após cura, modal de desistir fechando no fim.

## Item 3, esclarecido pelo usuário (24/12): montador de deck

- O jogador escolhe quais cartas entram no deck.
- **Coleção** (cartas que possuo) e **deck** (cartas que levo para a partida) são coisas diferentes; o modelo de dados já deve separar as duas.
- Por ora, para teste, a coleção é o catálogo inteiro. **Depois as cartas serão compráveis** (não construir a compra agora).
- Decidir na retomada (propostas): deck de 40; até 4 cópias por carta, mana sem limite; salvar por conta no banco; o bot segue com o deck padrão. Tela nova, então passa pelo designer antes.
