import { useEffect, useState } from 'react';
import { request } from '../../shared/room-session';

export function useCounter(G, matchID, playerID, credentials, connected) {
  const settings = G.isPaodekuai ? G.settings : G.options;
  const enabled = settings?.counterEnabled !== false;
  const limit = settings?.counterUses ?? 0;
  const round = G.series?.round ?? 1;
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const active = enabled && G.started && !G.winners;
  const path =
    '/games/' +
    (G.isPaodekuai ? 'paodekuai' : 'doudizhu') +
    '/' +
    matchID +
    '/counter';
  const current = state?.round === round ? state : null;
  const open = enabled && Boolean(current?.open);
  const remaining = current?.remaining ?? limit;

  useEffect(() => {
    if (!active || !limit || !connected) return;
    const controller = new AbortController();
    setBusy(true);
    request(path, { playerID, credentials, round }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setState(result);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path, playerID, credentials, round, limit, active, connected]);

  async function toggle() {
    if (!limit) {
      setState({ round, open: !open });
      return;
    }
    if (busy || !active || !connected) return;
    setBusy(true);
    try {
      setState(
        await request(path, { playerID, credentials, round, open: !open }),
      );
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return {
    enabled,
    open,
    toggle,
    disabled: Boolean(
      limit && (busy || !connected || !active || (!open && !remaining)),
    ),
    badge: limit ? (error ? '重试' : remaining) : null,
    title: error
      ? '同步失败，点击重试'
      : limit
        ? '本局还可展开 ' + remaining + ' 次'
        : '不限次数',
  };
}
