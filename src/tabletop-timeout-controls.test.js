import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import {
  timeoutMove,
  nextDeadline,
  withTimeoutControls,
} from '../examples/react-web/src/tabletop/shared/timeout-controls';
import { cardEngines } from '../examples/react-web/src/tabletop/shared/card-engines';
import { Gomoku } from '../examples/react-web/src/tabletop/games/gomoku/gomoku';
import { Xiangqi } from '../examples/react-web/src/tabletop/games/xiangqi/xiangqi';
import { Mahjong } from '../examples/react-web/src/tabletop/games/mahjong/mahjong';
import { Rummikub } from '../examples/react-web/src/tabletop/games/rummikub/rummikub';
import { Guandan } from '../examples/react-web/src/tabletop/games/guandan/guandan';
import { Doudizhu } from '../examples/react-web/src/tabletop/games/doudizhu/doudizhu';
import { Splendor } from '../examples/react-web/src/tabletop/games/splendor/splendor';

test.each([
  Gomoku,
  Xiangqi,
  Mahjong,
  Rummikub,
  Guandan,
  Doudizhu,
  Splendor,
  ...Object.values(cardEngines).map((engine) => engine.Game),
])('第四次超时保留座位并可取消托管：$name', (base) => {
  const game = withTimeoutControls({ ...base, seed: 'timeout' });
  const reduce = CreateGameReducer({ game });
  let state = InitializeGame({ game, numPlayers: game.minPlayers ?? 2 });
  const move = (playerID, type, ...args) => {
    state = reduce(state, {
      type: 'MAKE_MOVE',
      payload: { type, playerID, args },
    });
  };
  state = { ...state, G: { ...state.G, ready: state.G.ready.map(() => true) } };
  move('0', 'startGame');
  if (state.ctx.phase === 'opening') {
    move('0', 'chooseFirst', '0');
    move('1', 'chooseFirst', '0');
  }
  expect(state.ctx.phase).toBe('play');
  const G = { ...state.G };
  const expired = Date.now() - 1;
  if (G.cardDeadline) G.cardDeadline = expired;
  else if (G.clocks) G.clocks = { ...G.clocks, stepDeadlineAt: expired };
  else
    G.actionClocks = {
      ...G.actionClocks,
      deadlines: { [state.ctx.currentPlayer]: expired },
    };
  state = { ...state, G };
  expect(nextDeadline(game.name, G)).toBeLessThanOrEqual(Date.now());
  const action = timeoutMove(game.name, state);
  expect(action).toBeTruthy();
  const pid = action.playerID;
  G.autoTimeouts = { [pid]: 3 };
  move(pid, 'resolveTimeout', action.name, action.args ?? []);
  expect(state.G.autoPlayPlayers).toEqual([pid]);
  expect(state.G.bots ?? []).not.toContain(pid);
  expect(
    game.playerView({ ...state, playerID: pid }).autoPlayPlayers,
  ).toContain(pid);
  move(state.ctx.currentPlayer, 'cancelAutoPlay', pid);
  expect(state.G.autoPlayPlayers).toEqual([]);
  expect(state.G.autoTimeouts[pid]).toBe(0);
});
