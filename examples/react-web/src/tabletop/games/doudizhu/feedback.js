import { pokerVoiceUrl } from '../../shared/pokerAudio';
import { themeUrl } from './music';

// Each effect has an independent lifetime. Passing retains lastPlay on the
// server, so only an adjacent action that actually played cards may start one.
const durations = {
  straight: 970,
  double_straight: 980,
  airplane: 1260,
  bomb: 1000,
  rocket: 1230,
};

export function actionCue(prev, G, myId, theme = null) {
  if (!prev || !G.started || G.actionSeq !== prev.actionSeq + 1) return null;
  if (G.lastVoice)
    return { url: '/audio/poker/Female/' + G.lastVoice + '.mp3', call: true };
  if (G.stage === 'bid') return { url: '/audio/poker/deal.ogg', deal: true };
  const play = G.lastPlay;
  if (!play || G.passCount || G.playedCards.length <= prev.playedCards.length) {
    return { url: pokerVoiceUrl({ isPass: true }), pass: true };
  }
  const kind = play.type.startsWith('airplane') ? 'airplane' : play.type;
  const effect = durations[kind]
    ? { kind, play, id: G.actionSeq, seat: G.lastPlayer, ms: durations[kind] }
    : null;
  let result = null;
  if (G.winners) {
    const score = G.winners.includes(myId) ? 'win' : 'lose';
    result = theme
      ? { url: themeUrl(theme, score), score: true }
      : { url: '/audio/poker/' + score + '.mp3' };
  }
  const url = pokerVoiceUrl({
    game: 'doudizhu',
    type: play.type,
    rank: play.rank,
  });
  return result && !effect ? result : { url, effect, result };
}

// Quiet, procedural accents underneath the recorded calls. One audio context
// per table, closed on mute or unmount. All scheduling uses its own clock.
function accent(ctx, kind) {
  const start = ctx.currentTime;
  function note(hz, end, offset, length, level, type = 'sine') {
    const t = start + offset;
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(hz, t);
    source.frequency.exponentialRampToValueAtTime(end, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(gain).connect(ctx.destination);
    source.start(t);
    source.stop(t + length);
  }
  function swell(from, to, offset, duration, level, flowing = false) {
    const data = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * duration),
      ctx.sampleRate,
    );
    const samples = data.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const progress = i / samples.length;
      const envelope = flowing
        ? Math.min(1, progress * 8, (1 - progress) * 5)
        : (1 - progress) ** 2;
      samples[i] = (Math.random() * 2 - 1) * level * envelope;
    }
    const t = start + offset;
    const source = ctx.createBufferSource();
    source.buffer = data;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    source.connect(filter).connect(ctx.destination);
    source.start(t);
  }
  switch (kind) {
    case 'straight': {
      [523, 659, 784, 988, 1175].forEach((f, i) =>
        note(f, f, i * 0.052, 0.22, 0.045),
      );
      break;
    }
    case 'double_straight': {
      [392, 494, 587].forEach((f, i) => {
        note(f, f, i * 0.112, 0.19, 0.05, 'triangle');
        note(f * 2, f * 2, i * 0.112 + 0.045, 0.18, 0.038);
      });
      break;
    }
    case 'airplane': {
      swell(450, 2600, 0, 0.76, 0.34);
      note(260, 590, 0, 0.55, 0.046, 'triangle');
      note(425, 185, 0.39, 0.55, 0.047, 'triangle');
      break;
    }
    case 'bomb': {
      swell(1800, 100, 0.12, 0.56, 0.65);
      note(154, 42, 0.12, 0.52, 0.23, 'triangle');
      break;
    }
    case 'rocket': {
      note(250, 1020, 0, 0.32, 0.068, 'triangle');
      swell(2800, 230, 0.23, 0.55, 0.48);
      note(145, 45, 0.23, 0.6, 0.2);
      [784, 988, 1175, 1568].forEach((f, i) =>
        note(f, f, 0.28 + i * 0.06, 0.48, 0.052),
      );
      break;
    }
    // Interaction impacts line up with the flight and cup keyframes. They
    // never take over the recorded voice channel.
    case 'tomato': {
      swell(260, 1700, 0.08, 0.38, 0.15);
      swell(2900, 280, 0.5, 0.28, 0.23);
      note(310, 65, 0.49, 0.13, 0.14);
      for (let i = 0; i < 5; i++) {
        note(410 + i * 105, 120, 0.51 + 0.035 * i, 0.078, 0.052);
      }
      break;
    }
    case 'coffee': {
      note(1550, 1490, 0.46, 0.18, 0.04);
      swell(1350, 2600, 0.68, 0.57, 0.047, true);
      for (let i = 0; i < 21; i++) {
        const hz = 290 + i * 16 + Math.random() * 315;
        note(hz, hz * 1.6, 0.69 + i * 0.025, 0.06, 0.025);
      }
      note(690, 1210, 1.27, 0.097, 0.038);
      break;
    }
    case 'flower': {
      [587, 740, 880, 1109, 1175, 1480].forEach((hz, i) =>
        note(hz, hz, 0.22 + 0.095 * i, 0.45, 0.042),
      );
      break;
    }
    case 'cheers': {
      [1320, 1760, 2810].forEach((hz, i) => {
        note(hz, hz, 0.64, 0.65, 0.054 / (i + 1));
        note(hz * 1.13, hz * 1.13, 0.69, 0.53, 0.04 / (i + 1));
      });
      break;
    }
    default: {
      note(520, 380, 0, 0.16, 0.045);
    }
  }
}

export function createTableAudio() {
  let ctx;
  let active;
  let pending;
  let timeout;
  let resultVolume = 1;
  function unlock() {
    const AudioContext =
      globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContext) return;
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {
      // Recorded calls still work on browsers without Web Audio.
    }
  }
  function playAccent(kind) {
    // Never queue an old accent for the user's next gesture.
    if (ctx?.state !== 'running') return;
    try {
      accent(ctx, kind);
    } catch {
      // Some mobile browsers expose only part of the Web Audio API.
    }
  }
  function stopClip() {
    clearTimeout(timeout);
    if (!active) return;
    const { audio, finish, failed } = active;
    active = null;
    if (!audio) return;
    audio.removeEventListener('ended', finish);
    audio.removeEventListener('error', failed);
    audio.pause();
  }
  function speak(cue) {
    if (cue.score && !resultVolume) return;
    const current = {
      special: Boolean(cue.effect),
      score: cue.score,
      call: cue.call,
      finish,
      failed,
    };
    active = current;
    function finish() {
      if (active !== current) return;
      stopClip();
      const next = cue.result ?? pending;
      pending = null;
      if (next) speak(next);
    }
    function failed() {
      if (active !== current) return;
      if (!cue.effect) playAccent('fallback');
      finish();
    }
    try {
      const clip = new Audio(cue.url);
      current.audio = clip;
      clip.volume = cue.score ? resultVolume : cue.deal ? 0.72 : 0.9;
      if (cue.effect) clip.playbackRate = 1.08;
      clip.addEventListener('ended', finish);
      clip.addEventListener('error', failed);
      // Only special calls can block the result. Let the longer victory and
      // defeat tracks end naturally.
      if (cue.effect) timeout = setTimeout(finish, 1800);
      clip.play()?.catch(failed);
    } catch {
      failed();
    }
  }
  return {
    unlock,
    setResultVolume(value) {
      resultVolume = value;
      if (!active?.score) return;
      if (value === 0) stopClip();
      else active.audio.volume = value;
    },
    playInteraction(kind) {
      unlock();
      playAccent(kind);
    },
    play(cue) {
      unlock();
      if (cue.effect) playAccent(cue.effect.kind);
      if (!cue.url || typeof Audio === 'undefined') return;
      // AI turns can be just 400 ms apart. Protect the spoken combination,
      // drop intervening passes and keep only the latest follow-up.
      if ((active?.special && !cue.deal) || (active?.call && cue.call)) {
        if (!cue.pass) pending = cue;
        return;
      }
      stopClip();
      pending = null;
      speak(cue);
    },
    stop() {
      stopClip();
      pending = null;
      ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
