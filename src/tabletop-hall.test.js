import { rematchOptions } from '../examples/react-web/tabletop-rematch';
import { createRoomCleanup } from '../examples/react-web/tabletop-lifecycle';
import {
  readJournal,
  readFrames,
  recordTable,
  changeEntry,
  publicFrame,
} from '../examples/react-web/src/tabletop/shared/journal';
import {
  games,
  localGames,
} from '../examples/react-web/src/tabletop/shared/game-catalog';
import { invitationCode } from '../examples/react-web/src/tabletop/shared/room-session';
import { settingsFor } from '../examples/react-web/src/tabletop/shared/room-settings';
import { chooseGomokuMove } from '../examples/react-web/src/tabletop/games/gomoku/bot';

test('cleanup uses a single scan, checks activity in the queue, and protects started games', async () => {
  const ids = [
    'in-game',
    'completed',
    'empty',
    'just-joined',
    'online',
    'recent',
    'external',
  ];
  const now = Date.now();
  const last = now - 360_000;
  const listMatches = jest.fn(async () => ids);
  const wipe = jest.fn();
  const onRemove = jest.fn();
  const touched = new Set();
  const server = {
    db: {
      listMatches,
      wipe,
      fetch: async (id, opts) => {
        if (opts.state) return { state: { G: { started: id === 'in-game' } } };
        const online =
          id === 'online' || (id === 'just-joined' && touched.has(id));
        return {
          metadata: {
            gameName: id === 'external' ? 'external' : 'gomoku',
            players: { 0: { name: '张三', isConnected: online } },
            updatedAt: id === 'recent' ? now : last,
            gameover: id === 'completed',
          },
        };
      },
    },
    transport: {
      getMatchQueue: (id) => ({
        add: async (cb) => {
          touched.add(id);
          return cb();
        },
      }),
      deleteMatchQueue: jest.fn(),
    },
  };
  const run = createRoomCleanup({
    server,
    gameRegistry: new Set(localGames),
    onRemove,
  });
  const first = run();
  expect(await run()).toBeUndefined();
  expect(await first).toMatchObject({
    scanned: ids.length,
    stateReads: 2,
    removed: 1,
  });
  expect(listMatches).toHaveBeenCalledTimes(1);
  expect(wipe.mock.calls).toEqual([['empty']]);
  expect(onRemove).toHaveBeenCalledWith('empty');
});
test('same-site invite codes distinguish room IDs and recovery passwords', () => {
  expect(invitationCode('  abc_12-3  ')).toBe('abc_12-3');
  expect(
    invitationCode(globalThis.location.origin + '/#/room/gomoku/abc_12'),
  ).toBe('abc_12');
  expect(() => invitationCode('1234')).toThrow('回座码');
  expect(() =>
    invitationCode('https://example.org/#/room/gomoku/ABC'),
  ).toThrow();
});
test('catalog separates the gateway and preserves all valid preset defaults', () => {
  expect(localGames).toHaveLength(18);
  expect(localGames).not.toContain('avalon');
  expect(localGames.filter((key) => games[key].difficulty)).toHaveLength(9);
  for (const id of localGames) {
    expect(games[id].counts.every((n) => Number.isInteger(n) && n > 1)).toBe(
      true,
    );
  }
  for (const id of localGames.filter((key) => games[key].card)) {
    expect(settingsFor(id).map(([, key]) => key)).toContain('difficulty');
  }
});
const state = {
  _stateID: 1,
  ctx: { numPlayers: 2, turn: 1 },
  playerID: '0',
  isConnected: true,
  matchID: 'xy',
  G: {
    started: true,
    board: [['0', '1', null]],
    blackID: '1',
    secret: { role: 'privateRole' },
    players: [{ hand: ['privateCard'] }],
  },
  credentials: 'privateToken',
  log: [
    {
      action: {
        type: 'MAKE_MOVE',
        payload: {
          type: 'placeStone',
          playerID: '0',
          args: ['privateArgument'],
        },
      },
    },
  ],
};
beforeEach(() => localStorage.clear());
test('replay allows only public fields, handles opposite black seat and hides votes', () => {
  recordTable('u', 'gomoku', state);
  expect(readFrames('u', 'xy')[0]).toMatchObject({
    grid: ['WB.'],
    action: '1 号 · 落子',
  });
  expect(JSON.stringify(localStorage)).not.toMatch(/private/);
  expect(readJournal('other')).toEqual([]);
  expect(publicFrame('silly-killer', state).action).toBe('已投票 0 人');
});
test('replay deduplicates sync, limits steps and retains bookmarked matches', () => {
  for (let i = 1; i <= 205; i++)
    recordTable('test', 'gomoku', { ...state, _stateID: i });
  recordTable('test', 'gomoku', {
    ...state,
    _stateID: 205,
    ctx: { ...state.ctx, gameover: { winners: ['0'] } },
  });
  expect(readFrames('test', 'xy')).toHaveLength(200);
  expect(readFrames('test', 'xy')[0].id).toBe(6);
  expect(readJournal('test')[0].result).toBe('胜利');
  changeEntry('test', 'xy', (r) => ({ ...r, saved: true }));
  for (let i = 1; i <= 41; i++)
    recordTable('test', 'gomoku', { ...state, matchID: 'match' + i });
  expect(readJournal('test')).toHaveLength(40);
  expect(readFrames('test', 'match1')).toEqual([]);
  expect(readJournal('test').at(-1).saved).toBe(true);
  changeEntry('test', 'xy', () => null);
  expect(readFrames('test', 'xy')).toEqual([]);
});
test('quota fallback remains readable even if an older record exists on disk', () => {
  recordTable('limited', 'gomoku', state);
  const write = jest
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('quota');
    });
  try {
    expect(recordTable('limited', 'gomoku', { ...state, _stateID: 2 })).toBe(
      false,
    );
    expect(readFrames('limited', 'xy')).toHaveLength(2);
    expect(readJournal('limited')[0].steps).toBe(2);
  } finally {
    write.mockRestore();
  }
});
test.each(['normal', 'hard'])(
  '%s strategy blocks an immediate five',
  (difficulty) => {
    const board = Array.from({ length: 15 }, () =>
      Array.from({ length: 15 }, () => null),
    );
    board[4].fill('0', 0, 4);
    expect(chooseGomokuMove({ board, difficulty }, '1').args).toEqual([4, 4]);
  },
);

test('landlord rematch carries rules, timing and AI difficulty across tables', () => {
  const options = { laizi: true, noShuffle: false };
  const settings = { seriesTarget: 5, difficulty: 'hard', seconds: 60 };
  expect(
    rematchOptions('doudizhu', { options, settings, actionSeconds: 0 }, false),
  ).toEqual({ ...options, ...settings, seconds: 0 });
});
