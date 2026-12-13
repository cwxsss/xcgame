import { useEffect, useRef } from 'react';
import { getGameAudioVolume } from '../../gameAudioMix';

// A short impact followed by the quieter resonance of the wooden board.
function strike(context, black) {
  const now = context.currentTime;
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  const pitch = black ? 485 : 790;
  for (const [ratio, volume, decay] of [
    [1, 0.22, 0.09],
    [2.38, 0.11, 0.04],
    [3.61, 0.05, 0.018],
  ]) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.setValueAtTime(pitch * ratio, now);
    tone.frequency.exponentialRampToValueAtTime(
      pitch * ratio * 0.86,
      now + decay,
    );
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * mix, now + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    tone.connect(gain).connect(context.destination);
    tone.start(now);
    tone.stop(now + decay);
  }
}

export function useStoneSound(G) {
  const audio = useRef(null);
  const previous = useRef(G.history.length);
  useEffect(() => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    function enable() {
      audio.current ??= new Audio();
      if (audio.current.state === 'suspended')
        audio.current.resume().catch(() => {});
    }
    window.addEventListener('pointerdown', enable);
    window.addEventListener('keydown', enable);
    return () => {
      window.removeEventListener('pointerdown', enable);
      window.removeEventListener('keydown', enable);
      audio.current?.close();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    const added = G.history.length === previous.current + 1;
    previous.current = G.history.length;
    if (added && G.lastMove && audio.current?.state === 'running') {
      strike(audio.current, G.lastMove.playerID === (G.blackID ?? '0'));
    }
  }, [G.history.length, G.lastMove, G.blackID]);
}
