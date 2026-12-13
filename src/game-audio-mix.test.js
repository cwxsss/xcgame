import {
  getGameAudioMix,
  getGameAudioVolume,
  registerGameAudioElement,
  setGameAudioElementVolume,
  setGameAudioMix,
} from '../examples/react-web/src/tabletop/gameAudioMix';

afterEach(() => {
  setGameAudioMix({ effects: 1, music: 1, duck: false, speaking: false });
});

test('separates effect and music volume and ducks music while speaking', () => {
  setGameAudioMix({ effects: 0.5, music: 0.8, duck: true, speaking: true });
  expect(getGameAudioVolume(1, 'effects')).toBeCloseTo(0.5);
  expect(getGameAudioVolume(1, 'music')).toBeCloseTo(0.224);
  expect(getGameAudioMix()).toMatchObject({ effects: 0.5, music: 0.8 });
});

test('updates registered elements without changing their base volume', () => {
  const audio = { volume: 0.9 };
  const unregister = registerGameAudioElement(audio, 'music');
  setGameAudioMix({ music: 0.4 });
  expect(audio.volume).toBeCloseTo(0.36);
  setGameAudioElementVolume(audio, 0.5);
  expect(audio.volume).toBeCloseTo(0.2);
  setGameAudioMix({ duck: true, speaking: true });
  expect(audio.volume).toBeCloseTo(0.056);
  unregister();
  setGameAudioMix({ music: 0.8 });
  expect(audio.volume).toBeCloseTo(0.056);
});
