import {
  canBeatDdz,
  classifyDdzHand,
  findAllDdzHints,
  smartPickDdzFromSelection,
} from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';

const cards = (text) =>
  [...text].map((symbol, id) => ({
    id,
    rank: '3456789TJQKA2XY'.indexOf(symbol) + 3,
  }));
const pattern = (text, wild, previous) =>
  classifyDdzHand(cards(text), wild, previous);

describe('斗地主选牌、提示与裁判', () => {
  test.each([
    ['333444', '555666'],
    ['33344478', '55566689'],
    ['3334447788', '5556668899'],
    ['333345', '444455'],
    ['33334455', '55556677'],
    ['34567', '45678'],
    ['334455', '445566'],
    ['33377', '44488'],
  ])('整手能压过 %s 时优先提示 %s', (last, next) => {
    const hand = cards(next);
    const target = pattern(last);
    expect(target).toBeTruthy();
    expect(canBeatDdz(hand, target)).toBe(true);
    expect(findAllDdzHints(hand, target)[0].toSorted((a, b) => a - b)).toEqual(
      hand.map((c) => c.id),
    );
  });

  test.each(['JQKA2', 'KKAA22', '33334444', '33334445', '3334445555'])(
    '拒绝不合法的顺子、连对或带牌 %s',
    (text) => expect(pattern(text)).toBeNull(),
  );

  test('王炸不可压，炸弹也不能作为提示', () => {
    expect(pattern('XY')).toEqual({ type: 'rocket', rank: 17, len: 2 });
    expect(findAllDdzHints(cards('JJJJQQ'), pattern('XY'))).toEqual([]);
    expect(canBeatDdz(cards('XY'), pattern('XY'))).toBe(false);
  });

  test('跟单张优先使用散牌，不拆对子', () => {
    const hand = cards('556');
    const target = pattern('5');
    expect(findAllDdzHints(hand, target)[0]).toEqual([2]);
  });

  test('滑选使用和提示相同的合法组合，不拆完整顺子', () => {
    const hand = cards('3445679');
    const ids = smartPickDdzFromSelection(hand);
    expect(pattern('34567')).toEqual(
      classifyDdzHand(hand.filter((c) => ids.includes(c.id))),
    );
    expect(smartPickDdzFromSelection(cards('34567'))).toBeNull();
  });

  test('癞子可以补顺子、飞机和对子，单出按原点数且不能代王', () => {
    expect(pattern('34679', 9)).toMatchObject({
      type: 'straight',
      wildAs: [5],
    });
    expect(pattern('33344978', 9)).toMatchObject({
      type: 'airplane_1',
      wildAs: [4],
    });
    expect(pattern('59', 9)).toMatchObject({ type: 'pair', wildAs: [5] });
    expect(pattern('9', 9).rank).toBe(9);
    expect(pattern('X9', 9)).toBeNull();
    expect(pattern('JQK29', 9)).toBeNull();
    expect(pattern('34679')).toBeNull();
  });

  test('按跟牌目标解歧义，所有癞子替代按牌 ID 排列', () => {
    expect(pattern('6669', 9)).toMatchObject({
      type: 'bomb',
      bombKind: 'soft',
    });
    expect(pattern('6669', 9, pattern('4445'))).toMatchObject({
      type: 'triple_1',
      rank: 6,
    });
    expect(pattern('39579', 9).wildAs).toEqual([4, 6]);
  });

  test('癞子三带一保留能压过上家的较小主值', () => {
    const hand = cards('557TJJ');
    const prev = pattern('5556');
    const hints = findAllDdzHints(hand, prev, 11);
    const selected = hand.filter((c) => hints[0].includes(c.id));
    expect(classifyDdzHand(selected, 11, prev)).toMatchObject({
      type: 'triple_1',
      rank: 7,
    });
  });

  test('穷举候选包含不同点数的带法，普通提示只保留代表组合', () => {
    const hand = cards('5556667789');
    const prev = pattern('33344478');
    expect(findAllDdzHints(hand, prev)).toHaveLength(1);
    const plays = findAllDdzHints(hand, prev, null, true);
    expect(plays).toHaveLength(4);
    for (const ids of plays) {
      expect(
        canBeatDdz(
          hand.filter((c) => ids.includes(c.id)),
          prev,
        ),
      ).toBe(true);
    }
  });

  test('王炸 > 纯癞炸 > 硬炸 > 软炸，同类按点数比较', () => {
    expect(pattern('9999', 9, pattern('3334'))).toMatchObject({
      type: 'bomb',
      bombKind: 'pure',
    });
    const order = ['3339', '2229', '3333', '2222', '9999', 'XY'];
    for (const [i, text] of order.entries()) {
      for (const [j, prev] of order.entries()) {
        expect(canBeatDdz(cards(text), pattern(prev, 9), 9)).toBe(i > j);
      }
    }
  });
});
