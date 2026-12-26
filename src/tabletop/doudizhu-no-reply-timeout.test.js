import { InitializeGame } from 'boardgame.io/internal';
import {
  Doudizhu,
  classifyDdzHand,
} from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';

const card = (id, rank) => ({
  id,
  rank,
  label: String(rank),
  suit: '♠',
  red: false,
});

function clockState({ hand, seconds = 60, isPaodekuai = false }) {
  const state = InitializeGame({ game: Doudizhu, numPlayers: 3 });
  return {
    G: {
      ...state.G,
      started: true,
      stage: 'play',
      actionSeconds: seconds,
      isPaodekuai,
      lastPlayer: '0',
      lastPlay: classifyDdzHand([card(99, 15)]),
      players: state.G.players.map((player, index) => ({
        ...player,
        hand: index === 1 ? hand : [card(index + 10, 3)],
      })),
    },
    ctx: { ...state.ctx, phase: 'play', currentPlayer: '1', turn: 2 },
  };
}

function remainingSeconds(next) {
  return next.actionClocks.deadlines['1'] - Date.now();
}

test('没有可压牌型时只等待 10 秒', () => {
  const next = Doudizhu.phases.play.turn.onMove(
    clockState({ hand: [card(1, 3)] }),
  );
  expect(remainingSeconds(next)).toBeGreaterThan(8_500);
  expect(remainingSeconds(next)).toBeLessThanOrEqual(10_000);
  expect(next.actionClocks.label).toBe('回合操作');
});

test('可以用小王压住时保留原时限', () => {
  const next = Doudizhu.phases.play.turn.onMove(
    clockState({ hand: [card(1, 16)], seconds: 60 }),
  );
  expect(remainingSeconds(next)).toBeGreaterThan(58_500);
  expect(remainingSeconds(next)).toBeLessThanOrEqual(60_000);
});

test('癞子组成软炸也算能压住上家', () => {
  const base = clockState({
    hand: [card(1, 3), card(2, 3), card(3, 3), card(4, 5)],
  });
  const next = Doudizhu.phases.play.turn.onMove({
    ...base,
    G: {
      ...base.G,
      wildRank: 5,
    },
  });
  expect(remainingSeconds(next)).toBeGreaterThan(58_500);
});

test('不限时房间压不住也等待十秒，客户端拿到的是本次时长', () => {
  const next = Doudizhu.phases.play.turn.onMove(
    clockState({ hand: [card(1, 3)], seconds: 0 }),
  );
  expect(remainingSeconds(next)).toBeGreaterThan(8_500);
  expect(next.actionSeconds).toBe(0);
  expect(Doudizhu.playerView({ G: next, playerID: '1' }).actionSeconds).toBe(
    10,
  );
  expect(Doudizhu.playerView({ G: next, playerID: '0' }).actionSeconds).toBe(
    10,
  );
  expect(next.actionClocks.label).toBe('回合操作');
});

test('跑得快仍保持原有不限时规则', () => {
  const next = Doudizhu.phases.play.turn.onMove(
    clockState({ hand: [card(1, 3)], seconds: 0, isPaodekuai: true }),
  );
  expect(next.actionClocks.deadlines).toEqual({});
  expect(next.actionClocks.label).toBeNull();
});
