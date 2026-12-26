import React, { useContext, useEffect, useState } from 'react';
import { EntryAccessContext } from './EntryGate';
import { BrandLogo } from './BrandLogo';
import { FullscreenButton } from './shared/FullscreenButton';
import { games } from './shared/game-catalog';
import { recentRooms } from './shared/journal';
import {
  readRoom,
  seatKey,
  openRoom,
  createSeat,
  joinByCode,
  readSavedNickname,
  randomChineseNickname,
} from './shared/room-session';
import './lobby.css';
import './shared/styles/fullscreen.css';
import { Hall } from './Hall';

const Room = React.lazy(() => import('./Room'));
const History = React.lazy(() => import('./shared/History'));

class LoadBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <section className="tt-panel" role="alert">
        页面暂时无法加载，请检查网络。
        <button
          className="tt-button tt-primary"
          onClick={() => location.reload()}
        >
          重新加载
        </button>
        <a href="#/">返回大厅</a>
      </section>
    ) : (
      this.props.children
    );
  }
}

function Home({ accessInfo }) {
  const [recent, setRecent] = useState([]);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    if (!history)
      recentRooms(accessInfo, controller.signal).then((rows) => {
        if (!controller.signal.aborted) setRecent(rows);
      });
    return () => controller.abort();
  }, [accessInfo, history]);
  return (
    <>
      <Hall
        {...{
          games,
          accessInfo,
          createSeat,
          joinByCode,
          openRoom,
          readSavedNickname,
          randomChineseNickname,
          recent,
        }}
        onHistory={(id) => setHistory(typeof id === 'string' ? id : true)}
      />
      {history && (
        <React.Suspense fallback={<p role="status">正在打开战绩…</p>}>
          <History
            initial={history}
            access={accessInfo}
            close={() => setHistory(false)}
          />
        </React.Suspense>
      )}
    </>
  );
}

export function TabletopApp() {
  const accessInfo = useContext(EntryAccessContext);
  const [room, setRoom] = useState(readRoom);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    const listener = () => setRoom(readRoom());
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);

  const currentGame = room ? games[room.game] : null;

  useEffect(() => {
    if (currentGame) {
      document.title = `${currentGame.title} · 小褚游戏厅`;
    } else {
      document.title = '小褚游戏厅';
    }
    setCopiedId(false);
  }, [currentGame, room?.matchID]);

  async function handleCopyRoomId() {
    if (!room?.matchID) return;
    try {
      await navigator.clipboard.writeText(room.matchID);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    } catch {
      window.prompt('复制房间号', room.matchID);
    }
  }

  const roomCodeButton = room && (
    <button
      type="button"
      className="tt-header-room-code"
      onClick={handleCopyRoomId}
      aria-label="复制房间号"
      title="点击复制房间号"
    >
      <span>房间号</span>
      <code>{room.matchID}</code>
      <em className="tt-header-copy-tip">{copiedId ? '已复制' : '复制'}</em>
    </button>
  );

  return (
    <div
      className="tt-site"
      data-game={room?.game}
      data-table-tools={
        ['guandan', 'holdem', 'paigow', 'niuniu'].includes(room?.game)
          ? 'top'
          : room?.game === 'zjh'
            ? 'landscape'
            : undefined
      }
    >
      <header className={`tt-site-header${room ? ' is-in-room' : ''}`}>
        <div className="tt-header-left">
          <a
            href="#/"
            className="tt-brand"
            title={room ? '点击返回游戏大厅' : '小褚游戏厅'}
          >
            <BrandLogo size={28} className="tt-brand-logo" />
            <span className="tt-brand-name">小褚游戏厅</span>
            {room && <span className="tt-brand-back-hint">← 返回大厅</span>}
          </a>
        </div>

        <div className="tt-header-center">
          {room && currentGame && (
            <div className="tt-header-room-pill">
              <span className="tt-header-game-symbol" aria-hidden="true">
                {currentGame.symbol}
              </span>
              <strong className="tt-header-game-title">
                {currentGame.title}
              </strong>
              <span className="tt-header-room-sep" aria-hidden="true" />
              {roomCodeButton}
            </div>
          )}
        </div>

        <div className="tt-header-right" id="tt-header-right-slot">
          <FullscreenButton showLabel />
        </div>
      </header>
      <main className="tt-main">
        <LoadBoundary key={room ? seatKey(room) : 'hall'}>
          <React.Suspense
            fallback={
              <p className="tt-notice" role="status">
                正在加载牌桌…
              </p>
            }
          >
            {room ? (
              <Room
                room={room}
                journalOwner={accessInfo?.username}
                roomCodeButton={roomCodeButton}
              />
            ) : (
              <Home accessInfo={accessInfo} />
            )}
          </React.Suspense>
        </LoadBoundary>
      </main>
    </div>
  );
}
