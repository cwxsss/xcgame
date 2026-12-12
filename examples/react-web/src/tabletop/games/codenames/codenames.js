import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { CODENAMES_WORDS } from './codenames-words';

function setupBoard(random, numPlayers) {
  const firstTeam = random.Die(2) === 1 ? 'red' : 'blue';
  const secondTeam = firstTeam === 'red' ? 'blue' : 'red';
  const roles = [
    ...Array(9).fill(firstTeam),
    ...Array(8).fill(secondTeam),
    ...Array(7).fill('neutral'),
    'assassin',
  ];
  const shuffledRoles = random.Shuffle(roles);
  const words = random.Shuffle(CODENAMES_WORDS).slice(0, 25);
  return {
    firstTeam,
    cards: words.map((word, index) => ({
      id: index,
      word,
      role: shuffledRoles[index],
      revealed: false,
    })),
  };
}

function defaultSeats(numPlayers) {
  const teams = {};
  const spymasters = { red: '0', blue: '1' };
  for (let i = 0; i < numPlayers; i++) {
    teams[String(i)] = i % 2 === 0 ? 'red' : 'blue';
  }
  return { teams, spymasters };
}

function checkWinner(G) {
  const redLeft = G.cards.filter((c) => c.role === 'red' && !c.revealed).length;
  const blueLeft = G.cards.filter(
    (c) => c.role === 'blue' && !c.revealed,
  ).length;
  if (redLeft === 0) return { winnerTeam: 'red', reason: '红队已找出全部特工' };
  if (blueLeft === 0)
    return { winnerTeam: 'blue', reason: '蓝队已找出全部特工' };
  return null;
}

export const Codenames = {
  name: 'codenames',
  minPlayers: 4,
  maxPlayers: 8,
  disableUndo: true,
  setup({ ctx }) {
    const { teams, spymasters } = defaultSeats(ctx.numPlayers);
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      teams,
      spymasters,
      turnTeam: 'red',
      stage: 'clue',
      clue: null,
      guessesLeft: 0,
      cards: [],
      log: [],
      winnerTeam: null,
      reason: '',
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        switchTeam: {
          client: false,
          ignoreStaleStateID: true,
          move({ G, playerID }, team) {
            if (G.started || (team !== 'red' && team !== 'blue'))
              return INVALID_MOVE;
            const id = String(playerID);
            if (G.ready[Number(id)]) return INVALID_MOVE;
            G.teams[id] = team;
            if (G.spymasters.red === id && team !== 'red') {
              G.spymasters.red =
                Object.keys(G.teams).find((k) => G.teams[k] === 'red') ?? null;
            }
            if (G.spymasters.blue === id && team !== 'blue') {
              G.spymasters.blue =
                Object.keys(G.teams).find((k) => G.teams[k] === 'blue') ?? null;
            }
            if (!G.spymasters[team]) G.spymasters[team] = id;
          },
        },
        becomeSpymaster: {
          client: false,
          ignoreStaleStateID: true,
          move({ G, playerID }) {
            if (G.started) return INVALID_MOVE;
            const id = String(playerID);
            if (G.ready[Number(id)]) return INVALID_MOVE;
            const team = G.teams[id];
            if (!team) return INVALID_MOVE;
            G.spymasters[team] = id;
          },
        },
        startGame: {
          client: false,
          move({ G, ctx, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            const redMembers = Object.keys(G.teams).filter(
              (k) => G.teams[k] === 'red',
            );
            const blueMembers = Object.keys(G.teams).filter(
              (k) => G.teams[k] === 'blue',
            );
            if (
              redMembers.length < 2 ||
              blueMembers.length < 2 ||
              !G.spymasters.red ||
              !G.spymasters.blue ||
              G.teams[G.spymasters.red] !== 'red' ||
              G.teams[G.spymasters.blue] !== 'blue'
            ) {
              return INVALID_MOVE;
            }
            const { firstTeam, cards } = setupBoard(random, ctx.numPlayers);
            G.started = true;
            G.firstTeam = firstTeam;
            G.cards = cards;
            G.turnTeam = firstTeam;
            G.stage = 'clue';
            G.clue = null;
            G.guessesLeft = 0;
            G.log = [
              `对局开始，${firstTeam === 'red' ? '红队' : '蓝队'}（9词）先手`,
            ];
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        activePlayers: ActivePlayers.ALL,
        order: TurnOrder.RESET,
      },
      moves: {
        giveClue: {
          client: false,
          noLimit: true,
          move({ G, playerID }, word, count) {
            if (G.winnerTeam || G.stage !== 'clue') return INVALID_MOVE;
            const id = String(playerID);
            if (G.spymasters[G.turnTeam] !== id) return INVALID_MOVE;
            const clean = typeof word === 'string' ? word.trim() : '';
            if (!clean || clean.length > 20) return INVALID_MOVE;
            const num = Number(count);
            if (!Number.isInteger(num) || num < 0 || num > 9)
              return INVALID_MOVE;
            G.clue = { word: clean, count: num, by: id };
            G.stage = 'guess';
            G.guessesLeft = num === 0 ? 25 : num + 1;
            G.log = [
              `${G.turnTeam === 'red' ? '红队' : '蓝队'}队长给出提示：「${clean} · ${num === 0 ? '无限' : num}」`,
              ...G.log.slice(0, 14),
            ];
          },
        },
        guessCard: {
          client: false,
          noLimit: true,
          move({ G, playerID }, cardIndex) {
            if (G.winnerTeam || G.stage !== 'guess') return INVALID_MOVE;
            const id = String(playerID);
            if (G.teams[id] !== G.turnTeam || G.spymasters[G.turnTeam] === id)
              return INVALID_MOVE;
            const card = G.cards[cardIndex];
            if (!card || card.revealed) return INVALID_MOVE;
            card.revealed = true;
            const teamLabel = G.turnTeam === 'red' ? '红队' : '蓝队';

            if (card.role === 'assassin') {
              const other = G.turnTeam === 'red' ? 'blue' : 'red';
              G.winnerTeam = other;
              G.reason = `${teamLabel}误触刺客「${card.word}」`;
              G.log = [G.reason, ...G.log.slice(0, 14)];
              return;
            }

            const win = checkWinner(G);
            if (win) {
              G.winnerTeam = win.winnerTeam;
              G.reason = win.reason;
              G.log = [win.reason, ...G.log.slice(0, 14)];
              return;
            }

            if (card.role === G.turnTeam) {
              G.guessesLeft--;
              G.log = [
                `${teamLabel}猜中己方词「${card.word}」`,
                ...G.log.slice(0, 14),
              ];
              if (G.guessesLeft <= 0) {
                G.turnTeam = G.turnTeam === 'red' ? 'blue' : 'red';
                G.stage = 'clue';
                G.clue = null;
              }
            } else {
              const hitDesc =
                card.role === 'neutral'
                  ? '中立路人'
                  : card.role === 'red'
                    ? '红队词'
                    : '蓝队词';
              G.log = [
                `${teamLabel}翻到${hitDesc}「${card.word}」，结束回合`,
                ...G.log.slice(0, 14),
              ];
              G.turnTeam = G.turnTeam === 'red' ? 'blue' : 'red';
              G.stage = 'clue';
              G.clue = null;
              G.guessesLeft = 0;
            }
          },
        },
        endGuess: {
          client: false,
          noLimit: true,
          move({ G, playerID }) {
            if (G.winnerTeam || G.stage !== 'guess') return INVALID_MOVE;
            const id = String(playerID);
            if (G.teams[id] !== G.turnTeam || G.spymasters[G.turnTeam] === id)
              return INVALID_MOVE;
            const teamLabel = G.turnTeam === 'red' ? '红队' : '蓝队';
            G.log = [`${teamLabel}主动结束本轮猜词`, ...G.log.slice(0, 14)];
            G.turnTeam = G.turnTeam === 'red' ? 'blue' : 'red';
            G.stage = 'clue';
            G.clue = null;
            G.guessesLeft = 0;
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, ctx, playerID, random }) {
            if (!G.winnerTeam || String(playerID) !== '0') return INVALID_MOVE;
            const { firstTeam, cards } = setupBoard(random, ctx.numPlayers);
            G.firstTeam = firstTeam;
            G.cards = cards;
            G.turnTeam = firstTeam;
            G.stage = 'clue';
            G.clue = null;
            G.guessesLeft = 0;
            G.winnerTeam = null;
            G.reason = '';
            G.log = [
              `新一局开始，${firstTeam === 'red' ? '红队' : '蓝队'}（9词）先手`,
            ];
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winnerTeam) return;
    const winners = Object.keys(G.teams).filter(
      (id) => G.teams[id] === G.winnerTeam,
    );
    return { winners, reason: G.reason };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    const isSpymaster =
      G.spymasters?.red === id ||
      G.spymasters?.blue === id ||
      Boolean(G.winnerTeam);
    return {
      ...G,
      cards: (G.cards ?? []).map((card) => ({
        id: card.id,
        word: card.word,
        revealed: card.revealed,
        role: card.revealed || isSpymaster ? card.role : null,
      })),
    };
  },
};
