import React, { useEffect, useMemo, useRef, useState } from 'react';

// 只拦截提交回合的动作，不干预选牌、滑动和客户端设置。
const labels = {
  passTurn: '不出',
  passDeal: '跳过',
  respondClaim: '响应',
  discardTile: '出牌',
  restTurn: '休息',
  commitPlay: '出牌',
  playCard: '出牌',
  bidLandlord: '叫抢地主',
  chooseDouble: '加倍选择',
  playCards: '出牌',
};

export function useMoveFeedback({ moves, _stateID, isConnected }, enabled) {
  const [request, setRequest] = useState(null);
  const lock = useRef(null);
  const pending = request && request.id === _stateID && isConnected;
  useEffect(() => {
    if (!pending) {
      lock.current = null;
      setRequest(null);
      return;
    }
    const timer = setTimeout(
      () => {
        lock.current = null;
        setRequest(request.expired ? null : { ...request, expired: true });
      },
      request.expired ? 2500 : 5000,
    );
    return () => clearTimeout(timer);
  }, [pending, request]);

  const guarded = useMemo(() => {
    if (!enabled) return moves;
    const result = { ...moves };
    for (const [name, label] of Object.entries(labels)) {
      if (!moves[name]) continue;
      result[name] = (...args) => {
        if (lock.current?.id === _stateID) return;
        const next = {
          id: _stateID,
          label: name === 'respondClaim' && args[0] === 'pass' ? '过' : label,
        };
        lock.current = next;
        setRequest(next);
        return moves[name](...args);
      };
    }
    return result;
  }, [moves, enabled, _stateID]);

  const feedback = pending && (
    <span className="tt-submitting" role="status" aria-busy={!request.expired}>
      {request.expired
        ? '等待确认超时，请检查连接'
        : request.label + ' · 提交中…'}
    </span>
  );
  return { guarded, feedback };
}
