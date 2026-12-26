import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { makeMove } from '../core/action-creators';
import {
  timeoutMove,
  withTimeoutControls,
} from '../../examples/react-web/src/tabletop/shared/timeout-controls';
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
  expect(remainingSeconds(next)).toBeGreaterThan(8500);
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
  expect(remainingSeconds(next)).toBeGreaterThan(8500);
  expect(next.actionSeconds).toBe(0);
  expect(Doudizhu.playerView({ G: next, playerID: '1' }).actionSeconds).toBe(
    10,
  );
  const deadline = next.actionClocks.deadlines['1'];
  const own = Doudizhu.playerView({ G: next, playerID: '1' });
  expect(own.actionClock.endsAt).toBe(deadline);
  for (const playerID of ['0', '2', null]) {
    const other = Doudizhu.playerView({ G: next, playerID });
    expect(other.actionSeconds).toBe(30);
    expect(other.actionDeadlines).toEqual({ 1: deadline + 20_000 });
    expect(other.actionClock).toBeNull();
    expect(other).not.toHaveProperty('actionClocks');
  }
  expect(next.actionClocks.deadlines['1']).toBe(deadline);
  expect(next.actionClocks.label).toBe('回合操作');
});

test.each([0, 30, 60])(
  '双王炸后两家各有 3 秒，重新领出恢复设置 %i',
  (seconds) => {
    const { G, ctx } = clockState({ hand: [card(1, 3)], seconds });
    G.lastPlay = classifyDdzHand([card(98, 16), card(99, 17)]);
    let state = G;
    for (const currentPlayer of ['1', '2']) {
      state = Doudizhu.phases.play.turn.onBegin({
        G: state,
        ctx: { ...ctx, currentPlayer, turn: ctx.turn + Number(currentPlayer) },
      });
      const deadline = state.actionClocks.deadlines[currentPlayer];
      expect(deadline - Date.now()).toBeGreaterThan(2500);
      expect(deadline - Date.now()).toBeLessThanOrEqual(3000);
      for (const playerID of ['0', '1', '2', null]) {
        const view = Doudizhu.playerView({ G: state, playerID });
        expect(view.actionSeconds).toBe(3);
        expect(view.actionDeadlines).toEqual({ [currentPlayer]: deadline });
      }
    }
    const lead = Doudizhu.phases.play.turn.onBegin({
      G: { ...state, lastPlay: null },
      ctx: { ...ctx, currentPlayer: '0', turn: ctx.turn + 3 },
    });
    expect(Doudizhu.playerView({ G: lead, playerID: '0' }).actionSeconds).toBe(
      seconds,
    );
    expect(Boolean(lead.actionClocks.deadlines['0'])).toBe(Boolean(seconds));
  },
);

test('双王打出后两次超时自动过牌，领出权和普通时钟交回出牌者', () => {
  const game = withTimeoutControls({ ...Doudizhu, seed: 'ddz' });
  const reduce = CreateGameReducer({ game });
  let state = InitializeGame({
    game,
    numPlayers: 3,
    setupData: { seconds: 30 },
  });
  state = { ...state, G: { ...state.G, ready: [true, true, true] } };
  state = reduce(state, makeMove('startGame', [], '0'));
  const leader = state.ctx.currentPlayer;
  const players = state.G.players.map((p) => ({
    ...p,
    hand:
      p.id === leader
        ? [card(53, 16), card(54, 17), card(1, 3)]
        : [card(2 + Number(p.id), 4)],
  }));
  state = {
    ...state,
    G: { ...state.G, stage: 'play', landlord: leader, players },
  };
  state = reduce(state, makeMove('playCards', [[53, 54]], leader));
  for (let pass = 0; pass < 2; pass++) {
    const id = state.ctx.currentPlayer;
    expect(id).not.toBe(leader);
    const deadline = state.G.actionClocks.deadlines[id];
    expect(deadline - Date.now()).toBeGreaterThan(2500);
    expect(deadline - Date.now()).toBeLessThanOrEqual(3000);
    const move = timeoutMove('doudizhu', state);
    expect(move.name).toBe('passTurn');
    state = reduce(
      state,
      makeMove('resolveTimeout', [move.name, move.args ?? []], id),
    );
  }
  expect(state.ctx.currentPlayer).toBe(leader);
  expect(state.G.lastPlay).toBeNull();
  expect(state.G.actionClocks.deadlines[leader] - Date.now()).toBeGreaterThan(
    29_000,
  );
});
