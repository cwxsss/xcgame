import { readdirSync } from 'node:fs';
import path from 'node:path';
import {
  musicChoices,
  musicSection,
  sections,
  themeUrl,
} from '../../examples/react-web/src/tabletop/games/doudizhu/music';

const round = {
  started: true,
  stage: 'play',
  players: [{ handCount: 10 }, { handCount: 4 }, { handCount: 3 }],
};

test('默认使用欢乐经典的五段配乐，并保留原有配乐', () => {
  expect(musicChoices.map((track) => track.id)).toEqual(['classic', 'bg_ddz']);
  const folder = path.resolve(
    __dirname,
    '../../examples/react-web/src/tabletop/games/doudizhu/assets/audio/classic',
  );
  const files = [
    'exciting.mp3',
    'lose.mp3',
    'normal.mp3',
    'welcome.mp3',
    'win.mp3',
  ];
  expect(readdirSync(folder).sort()).toEqual(files);
  expect(
    Object.keys(sections)
      .map((section) => themeUrl('classic', section))
      .sort(),
  ).toEqual(files.map((name) => '/audio/poker/classic/' + name));
});

test('等待、叫分、加倍共用开场，正常对局与炸弹高潮分开，结算停止循环', () => {
  expect(musicSection({ started: false })).toBe('welcome');
  for (const stage of ['bid', 'double']) {
    expect(musicSection({ ...round, stage }, true)).toBe('welcome');
  }
  expect(musicSection(round, false)).toBe('normal');
  expect(musicSection(round, true)).toBe('exciting');
  expect(musicSection({ ...round, winners: ['0'] }, true)).toBeNull();
});

test.each([1, 2])(
  '对手只剩 %i 张时持续高潮，忽略不可见的手牌数组',
  (handCount) => {
    const opponents = [
      { hand: [], handCount: 5 },
      { hand: [], handCount },
    ];
    expect(musicSection({ ...round, players: opponents }, false)).toBe(
      'exciting',
    );
    expect(musicSection({ ...round, players: [opponents[0]] }, false)).toBe(
      'normal',
    );
  },
);
