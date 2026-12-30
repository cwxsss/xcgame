import React, { useEffect } from 'react';
import { Client } from 'boardgame.io/react';
import { SocketIO } from 'boardgame.io/multiplayer';
import { games, localGames } from './shared/game-catalog';
import { useMoveFeedback } from './shared/MoveFeedback';
import { announceSeatLost } from './shared/room-session';
import { recordTable } from './shared/journal';

const loaders = {
  splendor: () =>
    Promise.all([
      import('./games/splendor/splendor'),
      import('./games/splendor/SplendorBoard'),
    ]).then(([rules, ui]) => [rules.Splendor, ui.SplendorBoard]),
  'silly-killer': () =>
    Promise.all([
      import('./games/silly-killer/silly-killer'),
      import('./games/silly-killer/SillyKillerBoard'),
    ]).then(([rules, ui]) => [rules.SillyKiller, ui.SillyKillerBoard]),
  gomoku: () =>
    Promise.all([
      import('./games/gomoku/gomoku'),
      import('./games/gomoku/GomokuBoard'),
    ]).then(([rules, ui]) => [rules.Gomoku, ui.GomokuBoard]),
  xiangqi: () =>
    Promise.all([
      import('./games/xiangqi/xiangqi'),
      import('./games/xiangqi/XiangqiBoard'),
    ]).then(([rules, ui]) => [rules.Xiangqi, ui.XiangqiBoard]),
  codenames: () =>
    Promise.all([
      import('./games/codenames/codenames'),
      import('./games/codenames/CodenamesBoard'),
    ]).then(([rules, ui]) => [rules.Codenames, ui.CodenamesBoard]),
  'love-letter': () =>
    Promise.all([
      import('./games/love-letter/love-letter'),
      import('./games/love-letter/LoveLetterBoard'),
    ]).then(([rules, ui]) => [rules.LoveLetter, ui.LoveLetterBoard]),
  rummikub: () =>
    Promise.all([
      import('./games/rummikub/rummikub'),
      import('./games/rummikub/RummikubBoard'),
    ]).then(([rules, ui]) => [rules.Rummikub, ui.RummikubBoard]),
  'im-the-boss': () =>
    Promise.all([
      import('./games/im-the-boss/im-the-boss'),
      import('./games/im-the-boss/ImTheBossBoard'),
    ]).then(([rules, ui]) => [rules.ImTheBoss, ui.ImTheBossBoard]),
  lifeboat: () =>
    Promise.all([
      import('./games/lifeboat/lifeboat'),
      import('./games/lifeboat/LifeboatBoard'),
    ]).then(([rules, ui]) => [rules.Lifeboat, ui.LifeboatBoard]),
  doudizhu: () =>
    Promise.all([
      import('./games/doudizhu/doudizhu'),
      import('./games/doudizhu/DoudizhuBoard'),
    ]).then(([rules, ui]) => [rules.Doudizhu, ui.DoudizhuBoard]),
  guandan: () =>
    Promise.all([
      import('./games/guandan/guandan'),
      import('./games/guandan/GuandanBoard'),
    ]).then(([rules, ui]) => [rules.Guandan, ui.GuandanBoard]),
  mahjong: () =>
    Promise.all([
      import('./games/mahjong/mahjong'),
      import('./games/mahjong/MahjongBoard'),
    ]).then(([rules, ui]) => [rules.Mahjong, ui.MahjongBoard]),
};

async function createClient(key) {
  let game, Board;
  if (games[key].card) {
    const { cardRooms } = await import('./shared/CardRoom');
    ({ game, board: Board } = cardRooms[key]);
  } else {
    [game, Board] = await loaders[key]();
  }
  return {
    default: Client({
      game,
      board: function RoomBoard({
        onWaitingChange,
        fullscreen,
        journalOwner,
        ...props
      }) {
        const finished = Boolean(props.ctx.gameover);
        const waiting = !finished && !props.G.started;
        useEffect(() => {
          onWaitingChange(waiting);
          fullscreen.sync(waiting, finished);
        }, [onWaitingChange, fullscreen, waiting, finished]);
        useEffect(() => {
          recordTable(journalOwner, key, props);
        }, [
          journalOwner,
          props.matchID,
          props.playerID,
          props._stateID,
          props.isConnected,
          props.ctx.gameover,
        ]);
        const { guarded, feedback } = useMoveFeedback(
          props,
          !waiting &&
            !props.ctx.gameover &&
            (key === 'paodekuai' || !games[key].card),
        );
        const moves = React.useMemo(() => {
          if (!waiting || !guarded.startGame) return guarded;
          return {
            ...guarded,
            startGame(...args) {
              fullscreen.begin();
              return guarded.startGame(...args);
            },
          };
        }, [waiting, guarded, fullscreen]);
        const autoPlay = props.G.autoPlayPlayers?.includes(
          String(props.playerID),
        );
        return (
          <>
            <Board {...props} moves={moves} />
            {autoPlay &&
              !props.ctx.gameover &&
              !props.G.handResult &&
              !props.G.roundWinners && (
                <div className="tt-autoplay-banner" role="status">
                  <span>当前座位正在托管</span>
                  <button
                    type="button"
                    className="tt-button tt-secondary"
                    onClick={props.onCancelAutoPlay}
                  >
                    取消托管
                  </button>
                </div>
              )}
            {feedback}
          </>
        );
      },
      multiplayer: SocketIO({
        socketOpts: {
          transports: ['websocket', 'polling'],
          reconnectionDelay: 600,
          reconnectionDelayMax: 4000,
          timeout: 20000,
        },
        onSeatLost: announceSeatLost,
      }),
      loading: () => (
        <p className="tt-notice" role="status">
          正在连接房间…
        </p>
      ),
      debug: false,
    }),
  };
}

const pending = new Map();
export function preloadGame(key) {
  if (!pending.has(key)) {
    const client = createClient(key).catch((error) => {
      pending.delete(key);
      throw error;
    });
    pending.set(key, client);
  }
  return pending.get(key);
}
export const clients = Object.fromEntries(
  localGames.map((key) => [key, React.lazy(() => preloadGame(key))]),
);
