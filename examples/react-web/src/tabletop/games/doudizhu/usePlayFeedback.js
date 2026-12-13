import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DDZ_DEAL_STEP_MS } from './doudizhu';
import { actionCue, createTableAudio } from './feedback';

function dealHand(hand, cue, setDeal) {
  if (
    !hand?.animate ||
    !hand.childElementCount ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  // 每发一张，已有手牌左移半个间距，新牌从最右一张上滑出半个间距。
  // 相对最终牌位做百分比位移，转屏时仍跟随牌宽，不逐帧重排手牌。
  const step = DDZ_DEAL_STEP_MS;
  const halfGap =
    Number(getComputedStyle(hand).getPropertyValue('--ddz-reveal')) * 50;
  const shift = (n) => `translateX(${n * halfGap}%)`;
  const cards = Array.from(hand.children);
  const animations = cards.map((card, index) => {
    const remaining = cards.length - index - 1;
    // 每张牌用完整一拍匀速滑入并显现，随后与已有手牌一起向左平移。
    const frames = [
      {
        transform: shift(index === 0 ? remaining : remaining - 1),
        opacity: 0,
      },
      {
        transform: shift(remaining),
        opacity: 1,
        offset: 1 / (remaining + 1),
      },
    ];
    if (remaining) frames.push({ transform: shift(0), opacity: 1 });
    return card.animate(frames, {
      delay: index * step,
      duration: (remaining + 1) * step,
      easing: 'linear',
      fill: 'backwards',
    });
  });
  // 所有牌同时到位。提前操作时直接显示最终手牌，不阻挡操作。
  const clock = animations[0];
  setDeal({ cue, timing: { clock, step, count: cards.length } });
  clock.onfinish = () => setDeal(null);
  return () => {
    clock.onfinish = null;
    animations.forEach((animation) => animation.cancel());
    setDeal(null);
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
  const [deal, setDeal] = useState(null);
  const cancelDeal = useRef(null);

  useEffect(() => {
    audio.setResultVolume(resultVolume);
  }, [audio, resultVolume]);

  useEffect(() => {
    if (!soundOn || !isConnected) return;
    audio.preloadDeal();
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

  // 只有新动作或离桌才收齐手牌。切换静音时动画继续，用当前牌位恢复声音。
  useLayoutEffect(() => {
    return () => {
      cancelDeal.current?.();
      cancelDeal.current = null;
    };
  }, [G.actionSeq, G.started, isConnected]);

  useLayoutEffect(() => {
    if (deal && soundOn && isConnected && !document.hidden) {
      return audio.play(deal.cue, deal.timing);
    }
  }, [audio, deal, soundOn, isConnected]);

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
      (prev &&
        G.actionSeq < prev.actionSeq &&
        !(G.series?.round > prev.series?.round))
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
    if (cue.deal) {
      if (soundOn && cue.lastPass) audio.play(cue.lastPass);
      cancelDeal.current = dealHand(handRef.current, cue, setDeal);
      if (cancelDeal.current) return;
    }
    if (soundOn) audio.play(cue);
  }, [G, myId, isConnected, soundOn, audio, theme, setBurst]);

  useEffect(() => {
    if (!effect) return;
    const timer = setTimeout(() => setEffect(null), effect.ms);
    return () => clearTimeout(timer);
  }, [effect]);

  return { effect, audio, handRef, dealing: Boolean(deal) };
}
