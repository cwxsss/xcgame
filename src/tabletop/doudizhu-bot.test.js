import {
  chooseDdzDouble,
  chooseDoudizhuMove,
} from '../../examples/react-web/src/tabletop/games/doudizhu/bot';

function table(ranks, overrides = {}) {
  const hand = ranks.map((rank, id) => ({ rank, id }));
  return {
    stage: 'play',
    landlord: '0',
    lastPlay: null,
    lastPlayer: null,
    players: [
      { id: '0', hand },
      { id: '1', handCount: 12 },
      { id: '2', handCount: 14 },
    ],
    ...overrides,
  };
}

function play(G, hints) {
  const move = chooseDoudizhuMove(G, '0', hints);
  if (move.name === 'passTurn') return [];
  return move.args[0]
    .map((id) => G.players[0].hand[id].rank)
    .sort((a, b) => a - b);
}

const single = { type: 'single', rank: 7, len: 1 };
const pair = { type: 'pair', rank: 7, len: 2 };

describe('斗地主机器人', () => {
  test.each([
    [[11, 12, 13], 'pass', 'decline', 'decline'],
    [[11, 15, 17], 'call', 'decline', 'decline'],
    [[15, 15, 17], 'call', 'rob', 'decline'],
    [[15, 16, 17], 'call', 'rob', 'rob'],
  ])(
    '根据牌力和已有抢地主次数决定是否争抢，尾牌 %j',
    (tail, call, rob, counter) => {
      const G = table([3, 3, 4, 4, 6, 6, 6, 7, 8, 8, 9, 9, 10, 10, ...tail], {
        stage: 'bid',
        landlord: null,
        caller: null,
        bids: [],
      });
      expect(chooseDoudizhuMove(G, '0')).toEqual({
        playerID: '0',
        name: 'bidLandlord',
        args: [call],
      });
      G.caller = '2';
      G.bids = [{ playerID: '2', action: 'call' }];
      expect(chooseDoudizhuMove(G, '0').args).toEqual([rob]);
      // 叫地主的玩家也可能在回抢时交给托管。
      G.caller = '0';
      G.bids = [
        { playerID: '0', action: 'call' },
        { playerID: '1', action: 'rob' },
        { playerID: '2', action: 'decline' },
      ];
      expect(chooseDoudizhuMove(G, '0').args).toEqual([counter]);
    },
  );

  test('强牌可以超级加倍，弱牌不盲目加倍，不重复选择', () => {
    const G = table([3, 3, 3, 3, 6, 6, 6, 6, 15, 16, 17], { stage: 'double' });
    expect(chooseDdzDouble(G, '0')).toBe(4);
    G.players[0].hand = table([3, 3, 5, 6, 8, 10, 12]).players[0].hand;
    expect(chooseDoudizhuMove(G, '0').args).toEqual([1]);
    G.players[0].doubleChoice = 1;
    expect(chooseDoudizhuMove(G, '0')).toBeNull();
  });

  test('有整手牌时可直接接队友出完，候选顺序不影响结果', () => {
    const G = table([9, 9, 9, 9], {
      landlord: '1',
      lastPlayer: '2',
      lastPlay: single,
    });
    expect(play(G, [[0], [0, 1, 2, 3]])).toEqual([9, 9, 9, 9]);
  });

  test('首出顺子，保留完整对子', () => {
    const G = table([3, 3, 4, 5, 6, 7, 8]);
    expect(play(G)).toEqual([4, 5, 6, 7, 8]);
  });

  test('跟牌优先完整单张，不拆对子和炸弹，不浪费癞子', () => {
    const G = table([8, 8, 8, 8, 9, 9, 10, 11, 15], {
      lastPlayer: '1',
      lastPlay: single,
      wildRank: 10,
    });
    expect(play(G)).toEqual([11]);
  });

  test('不随意拆王炸或交炸，地主报单时可以拦截', () => {
    const G = table([3, 5, 7, 16, 17], {
      landlord: '1',
      lastPlayer: '1',
      lastPlay: single,
    });
    expect(play(G)).toEqual([]);
    G.players[1].handCount = 1;
    expect(play(G)).toEqual([16, 17]);
  });

  test('队友有牌权时让牌，但下家地主报单时帮忙顶大牌', () => {
    const G = table([8, 10, 17], {
      landlord: '1',
      lastPlayer: '2',
      lastPlay: single,
    });
    expect(play(G)).toEqual([]);
    G.players[1].handCount = 1;
    expect(play(G)).toEqual([17]);
  });

  test('大小王已出，队友的 2 已经封住地主最后一张，不再交炸', () => {
    const G = table([3, 3, 3, 3, 6, 8], {
      landlord: '1',
      lastPlayer: '2',
      lastPlay: { ...single, rank: 15 },
      playedCards: [{ rank: 17 }, { rank: 16 }, { rank: 15 }],
    });
    G.players[1].handCount = 1;
    expect(play(G)).toEqual([]);
  });

  test('下家队友已经赢得这一轮时，不占用他的牌权', () => {
    const G = table([9, 10, 17], {
      landlord: '2',
      lastPlayer: '1',
      lastPlay: single,
    });
    G.players[1].handCount = 1;
    expect(play(G)).toEqual([]);
  });

  test('用一张癞子补出整手顺子收尾', () => {
    expect(play(table([3, 4, 6, 7, 9], { wildRank: 9 }))).toEqual([
      3, 4, 6, 7, 9,
    ]);
  });

  test('对手报双时换牌型，跟对时用大对拦截', () => {
    const G = table([5, 8, 8, 15, 15]);
    G.players[1].handCount = 2;
    expect(play(G)).toEqual([5]);
    G.lastPlayer = '2';
    G.lastPlay = pair;
    expect(play(G)).toEqual([15, 15]);
  });

  test('给下家报单的队友送小牌，只需要公开的对家张数', () => {
    const G = table([3, 4, 5, 6, 7, 8, 11], { landlord: '2' });
    G.players[1].handCount = 1;
    expect(play(G)).toEqual([3]);
  });
});
