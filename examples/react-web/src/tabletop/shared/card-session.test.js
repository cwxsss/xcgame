import { setProofSigner } from './card-proof';
import { createHash } from 'crypto';
import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { cardEngines } from './card-engines';
import { estimateEquity } from './card-strategy';

test.each(Object.keys(cardEngines))(
  '%s: retain seats, settle five rounds, restrict controls',
  (key) => {
    const engine = cardEngines[key],
      game = { ...engine.Game, seed: 'series-test' };
    const n = game.minPlayers;
    const reduce = CreateGameReducer({ game });
    let s = InitializeGame({ game, numPlayers: n });
    s = {
      ...s,
      G: { ...s.G, ready: s.G.ready.map(() => true), bots: s.ctx.playOrder },
    };
    function move(playerID, type, ...args) {
      const prev = s._stateID;
      s = reduce(s, { type: 'MAKE_MOVE', payload: { playerID, type, args } });
      if (s._stateID !== prev + 1)
        throw Error(
          JSON.stringify({
            key,
            type,
            args,
            phase: s.ctx.phase,
            playerID,
            stage: s.G.stage,
          }),
        );
    }
    expect(
      game.phases.lobby.moves.configureTable.move(
        { playerID: '1', G: s.G },
        'seriesTarget',
        5,
      ),
    ).toBe('INVALID_MOVE');
    move('0', 'configureTable', 'seriesTarget', 5);
    move('0', 'configureTable', 'seconds', 15);
    move(
      '0',
      'configureTable',
      'difficulty',
      key === 'holdem' ? 'normal' : 'hard',
    );
    if (key === 'holdem') move('0', 'configureTable', 'blind', 40);
    if (key === 'zjh') move('0', 'configureTable', 'rounds', 4);
    if (key === 'paigow') move('0', 'configureTable', 'banker', 'host');
    if (key === 'colorcards') move('0', 'configureTable', 'initial', 5);
    move('0', 'startGame');
    for (let round = 1; round <= 5; round++) {
      expect(s.G.cardDeadline).toBeGreaterThan(Date.now());
      expect(s.G.series.round).toBe(round);
      expect(s.G.bots.length).toBe(n);
      if (key === 'holdem') expect(s.G.pot).toBe(60);
      if (key === 'paigow') expect(s.G.banker).toBe('0');
      if (key === 'colorcards') expect(s.G.hands[0]).toHaveLength(5);
      for (let i = 0; !s.G.handResult && i < 500; i++) {
        const m = engine.bot(s);
        if (!m)
          throw Error(
            JSON.stringify({
              phase: s.ctx.phase,
              stage: s.G.stage,
              pid: s.ctx.currentPlayer,
            }),
          );
        move(m.playerID, m.name, ...(m.args || []));
      }
      expect(s.G.series.history).toHaveLength(round);
      // A settled hand enters the between phase. Bot scheduling must stop
      // until the host explicitly starts the next hand.
      expect(engine.bot(s)).toBeNull();
      expect(Boolean(s.ctx.gameover)).toBe(round === 5);
      if (round < 5) {
        expect(s.ctx.phase).toBe('between');
        move('0', 'nextHand');
      }
    }
    for (let i = 0; i < n; i++)
      expect(s.G.series.totals[i]).toBe(
        s.G.series.history.reduce((a, r) => a + r.scores[i], 0),
      );
  },
);
test('royal flush on table splits between all players', () => {
  const card = (rank) => ({ rank, suit: '♥' });
  expect(
    estimateEquity([card(3), card(4)], [10, 11, 12, 13, 14].map(card), 3),
  ).toBeCloseTo(0.25);
});

test.each(Object.keys(cardEngines))(
  '%s: no secret deal data in spectator view',
  (key) => {
    const reset = setProofSigner((payload) => ({
      salt: 'test',
      digest: createHash('sha256')
        .update(JSON.stringify(['test', payload]))
        .digest('hex'),
    }));
    try {
      const game = cardEngines[key].Game;
      const s = InitializeGame({ game, numPlayers: game.minPlayers });
      const state = CreateGameReducer({ game })(
        { ...s, G: { ...s.G, ready: s.G.ready.map(() => true) } },
        {
          type: 'MAKE_MOVE',
          payload: { type: 'startGame', playerID: '0', args: [] },
        },
      );
      const watch = game.playerView({ ...state, playerID: null });
      expect(Object.keys(watch.dealProof.entries)).toHaveLength(
        game.minPlayers,
      );
      for (const entry of Object.values(watch.dealProof.entries))
        expect(Object.keys(entry)).toEqual(['digest']);
      if (key === 'holdem') {
        expect(Object.keys(watch.dealProof.board)).toEqual(['digest']);
        const folded = {
          ...state.G,
          result: { winners: ['1'] },
          players: state.G.players.map((p) => ({ ...p, folded: true })),
        };
        const after = game.playerView({ ...state, G: folded, playerID: null });
        expect(after.dealProof.entries['0'].hand).toBeUndefined();
        expect(after.dealProof.board.salt).toBeUndefined();
      }
    } finally {
      reset();
    }
  },
);
