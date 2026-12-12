import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { actionCue, createTableAudio } from './feedback';

function dealHand(hand, setDealing) {
  if (
    !hand?.animate ||
    !hand.childElementCount ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  // 每发一张，已有手牌左移半个间距，新牌从最右一张上滑出半个间距。
  // 相对最终牌位做百分比位移，转屏时仍跟随牌宽，不逐帧重排手牌。
  const step = 72;
  const halfGap =
    Number(getComputedStyle(hand).getPropertyValue('--ddz-reveal')) * 50;
  const shift = (n) => `translateX(${n * halfGap}%)`;
  const cards = Array.from(hand.children);
  const animations = cards.map((card, index) => {
    const remaining = cards.length - index - 1;
    const arrival = 1 / (remaining + 1);
    const frames = [
      {
        transform: shift(index === 0 ? remaining : remaining - 1),
        opacity: 0,
      },
      { opacity: 1, offset: arrival * 0.25 },
      {
        transform: shift(remaining),
        offset: arrival,
      },
    ];
    if (remaining) frames.push({ transform: shift(0), opacity: 1 });
    return card.animate(frames, {
      delay: index * step,
      duration: (remaining + 1) * step,
      fill: 'backwards',
    });
  });
  // 所有牌同时到位。提前叫分时直接显示最终手牌，不阻挡操作。
  setDealing(true);
  animations[0].onfinish = () => setDealing(false);
  return () => {
    animations.forEach((animation) => animation.cancel());
    setDealing(false);
  };
}

export function usePlayFeedback(
  G,
  myId,
  isConnected,
  soundOn,
  { theme, setBurst, resultVolume },
) {
  const [effect, setEffect] = useState(null);
  const [audio] = useState(createTableAudio);
  const previous = useRef(null);
  const disconnected = useRef(null);
  const handRef = useRef(null);
  const [dealing, setDealing] = useState(false);

  useEffect(() => {
    audio.setResultVolume(resultVolume);
  }, [audio, resultVolume]);

  useEffect(() => {
    if (!soundOn || !isConnected) return;
    const clear = () => {
      if (document.hidden) {
        audio.stop();
        setEffect(null);
      }
    };
    document.addEventListener('visibilitychange', clear);
    globalThis.addEventListener('pointerdown', audio.unlock, { passive: true });
    globalThis.addEventListener('keydown', audio.unlock);
    return () => {
      document.removeEventListener('visibilitychange', clear);
      globalThis.removeEventListener('pointerdown', audio.unlock);
      globalThis.removeEventListener('keydown', audio.unlock);
      audio.stop();
    };
  }, [audio, isConnected, soundOn]);

  // 在首帧绘制前启动发牌，避免完整手牌先闪现一帧。
  useLayoutEffect(() => {
    if (!isConnected) {
      disconnected.current = G;
      previous.current = null;
      setEffect(null);
      return;
    }
    // Socket.IO can report "online" before it replaces the old snapshot.
    if (disconnected.current === G) return;
    disconnected.current = null;
    const prev = previous.current;
    previous.current = G;
    if (
      !G.started ||
      document.hidden ||
      (prev && G.actionSeq < prev.actionSeq)
    ) {
      setEffect(null);
      audio.stop();
      return;
    }
    const cue = actionCue(prev, G, myId, theme);
    if (!cue) return;
    if (
      !G.winners &&
      (cue.effect?.kind === 'bomb' || cue.effect?.kind === 'rocket')
    ) {
      setBurst(G.actionSeq);
    }
    if (!cue.pass) setEffect(cue.effect ?? null);
    if (soundOn) audio.play(cue);
    if (cue.deal) return dealHand(handRef.current, setDealing);
  }, [G, myId, isConnected, soundOn, audio, theme, setBurst]);

  useEffect(() => {
    if (!effect) return;
    const timer = setTimeout(() => setEffect(null), effect.ms);
    return () => clearTimeout(timer);
  }, [effect]);

  return { effect, audio, handRef, dealing };
}
