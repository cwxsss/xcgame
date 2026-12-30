import { WaitingContext } from './shared/WaitingTools';
import React, { useEffect, useState } from 'react';
import { clients } from './game-clients';
import { games } from './shared/game-catalog';
import { useRoomSize } from './shared/useRoomSize';
import { RoomMenu } from './shared/RoomMenu';
import { FullscreenButton } from './shared/FullscreenButton';
import { createMatchFullscreen } from './shared/match-fullscreen';
import { VoicePanel } from './VoicePanel';
import {
  readSeat,
  saveSeat,
  clearSeat,
  readSavedNickname,
  saveNickname,
  randomChineseNickname,
  announceSeatLost,
  request,
  roomPath,
  roomHash,
  openRoom,
} from './shared/room-session';
import './tabletop.css';
import './mini-games.css';
import './shared/card-room.css';
import './shared/styles/stable-games.css';
import './shared/styles/room-screen.css';
import './shared/styles/mobile-tables.css';
import './shared/styles/fullscreen.css';
import './shared/styles/room-tools.css';

const Invitation = React.lazy(() => import('./shared/Invitation'));
function SeatChoices({ players, selectedID, onSelect, disabled }) {
  return (
    <div className="tt-seat-choices" role="group" aria-label="选择座位">
      {players.map((player) => {
        const id = String(player.id);
        return (
          <button
            key={id}
            className="tt-button tt-secondary"
            type="button"
            aria-pressed={id === selectedID}
            disabled={disabled || Boolean(player.name) || id === '0'}
            onClick={() => onSelect(id)}
          >
            {Number(id) + 1}号 ·{' '}
            {player.name ?? (id === '0' ? '房主位' : '空座')}
          </button>
        );
      })}
    </div>
  );
}

// 续局会分配新 matchID。重置牌局，只给服务端刚确认的续局保留语音。
export default function Room(props) {
  const { game, matchID } = props.room;
  const [voice, setVoice] = useState(null);
  const active =
    voice?.matchID === matchID
      ? voice
      : voice?.next?.matchID === matchID
        ? voice.next
        : null;
  React.useLayoutEffect(() => {
    if (voice !== active) setVoice(active);
  }, [active, voice]);
  return (
    <>
      <Match key={matchID} {...props} setVoice={setVoice} />
      {active && (
        <VoicePanel
          key={active.playerID}
          gameName={game}
          matchID={active.matchID}
          playerID={active.playerID}
          credentials={active.credentials}
          waiting={active.waiting}
          onSeatReplaced={announceSeatLost}
        />
      )}
    </>
  );
}

function Match({ room, roomCodeButton, journalOwner, setVoice }) {
  const [info, setInfo] = useState(null);
  const [seat, setSeat] = useState(() => readSeat(room));
  const [seatVerified, setSeatVerified] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [name, setName] = useState(readSavedNickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showInvite, setShowInvite] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [showRoomMenu, setShowRoomMenu] = useState(false);
  const [orientation, setOrientation] = useState('auto');
  const fixedLandscape = games[room.game].landscape;
  const [exited, setExited] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [fullscreen] = useState(createMatchFullscreen);
  useEffect(() => fullscreen.leave, [fullscreen]);
  useEffect(() => {
    if (exited || expired || !seat) fullscreen.leave();
  }, [fullscreen, exited, expired, seat]);
  const [startingWithAI, setStartingWithAI] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchError, setRematchError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState(null);
  const [recoverySeconds, setRecoverySeconds] = useState(0);
  const [recoveryTargetID, setRecoveryTargetID] = useState('');
  const handledSwapSeqRef = React.useRef(null);
  const game = games[room.game];
  const GameClient = clients[room.game];
  const seatingOpen = Boolean(info?.seatingOpen);
  const canChangeSeat = seatingOpen && waiting && seat && seat.playerID !== '0';
  const inviteUrl = new URL(roomHash(room), window.location.origin).href;

  React.useLayoutEffect(() => {
    if (
      !game.voice ||
      exited ||
      expired ||
      !seat ||
      (error && (!info || !seatVerified))
    ) {
      setVoice(null);
    } else if (info && seatVerified) {
      setVoice((previous) =>
        previous?.matchID === room.matchID &&
        previous.playerID === seat.playerID &&
        previous.credentials === seat.credentials
          ? previous.waiting === waiting
            ? previous
            : { ...previous, waiting }
          : { matchID: room.matchID, ...seat, waiting },
      );
    }
  }, [
    game.voice,
    waiting,
    exited,
    expired,
    seat,
    info,
    seatVerified,
    room.matchID,
    error,
    setVoice,
  ]);

  // 转让房主时凭证跟玩家走；换设备才会导致原凭证彻底失效。
  useEffect(() => {
    const handleSeatRevoked = ({ detail }) => {
      if (
        !seat ||
        detail?.matchID !== room.matchID ||
        detail.playerID !== seat.playerID ||
        detail.credentials !== seat.credentials
      )
        return;
      setShowRoomMenu(false);
      setShowRecovery(false);
      setVoice(null);
      setSeatVerified(false);
      setIssuedRecovery(null);
      setRecoveryCode('');
      setRecoverySeconds(0);
      setRetry((n) => n + 1);
    };
    window.addEventListener('tabletop-seat-revoked', handleSeatRevoked);
    return () =>
      window.removeEventListener('tabletop-seat-revoked', handleSeatRevoked);
  }, [room, seat]);

  React.useLayoutEffect(() => {
    const inGame = Boolean(seat && info && seatVerified && !waiting && !exited);
    document.body.classList.toggle('tt-in-game', inGame);
    const mode = fixedLandscape ? 'landscape' : inGame ? orientation : 'auto';
    document.body.classList.toggle('tt-force-landscape', mode === 'landscape');
    document.body.classList.toggle('tt-force-portrait', mode === 'portrait');
    return () => {
      document.body.classList.remove(
        'tt-in-game',
        'tt-force-landscape',
        'tt-force-portrait',
      );
    };
  }, [
    seat,
    Boolean(info),
    seatVerified,
    waiting,
    orientation,
    exited,
    fixedLandscape,
  ]);

  useRoomSize(
    Boolean(seat && info && seatVerified && !waiting && !exited),
    room.game,
  );

  useEffect(() => {
    if (!issuedRecovery?.expiresAt) {
      setRecoverySeconds(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((issuedRecovery.expiresAt - Date.now()) / 1000),
      );
      setRecoverySeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [issuedRecovery]);

  useEffect(() => {
    let active = true;
    request(roomPath(room))
      .then((match) => {
        if (active) {
          setInfo(match);
          setExpired(false);
        }
      })
      .catch((cause) => {
        if (active) {
          setError(cause.message);
          setExpired(cause.status === 404);
          if (cause.status === 404) setInfo(null);
        }
      });
    return () => {
      active = false;
    };
  }, [room.game, room.matchID, retry]);

  useEffect(() => {
    if (!seat?.credentials) {
      setSeatVerified(true);
      return undefined;
    }
    let active = true;
    request(roomPath(room) + '/resolve-seat', { credentials: seat.credentials })
      .then((resolved) => {
        if (!active) return;
        const playerID = String(resolved.playerID);
        if (playerID !== seat.playerID) {
          setSeat(
            saveSeat(room, { playerID, playerCredentials: seat.credentials }),
          );
          setShowRoomMenu(false);
        }
        setSeatVerified(true);
      })
      .catch((cause) => {
        if (!active) return;
        if (cause.status === 403) {
          clearSeat(room, seat.credentials);
          setSeat(null);
          setWaiting(false);
          setError(
            '座位已在其他设备恢复或凭证已失效。如需重新入座，请使用一次性回座码。',
          );
          setSeatVerified(true);
        } else if (cause.status !== 404) {
          setSeatVerified(false);
          setError('暂时无法核对座位，请重新连接。');
        }
      });
    return () => {
      active = false;
    };
  }, [room, seat?.credentials, seat?.playerID, retry]);

  useEffect(() => {
    if (!info || expired || (seat && !waiting) || info.gameover)
      return undefined;
    let active = true;
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const match = await request(roomPath(room));
        if (active) {
          if (seat && (match.hostRevision ?? 0) !== (info.hostRevision ?? 0))
            setRetry((v) => v + 1);
          setInfo(match);
        }
      } catch (cause) {
        if (active && cause.status === 404) {
          setError(cause.message);
          setExpired(true);
          setInfo(null);
          setWaiting(false);
        }
      } finally {
        pending = false;
      }
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    room,
    Boolean(info),
    expired,
    seat,
    waiting,
    Boolean(info?.gameover),
    info?.hostRevision,
  ]);

  async function changeSeat(targetID) {
    if (!canChangeSeat || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await request(roomPath(room) + '/seat', {
        playerID: seat.playerID,
        credentials: seat.credentials,
        targetID,
      });
      if (targetID === null) {
        clearSeat(room);
        setSeat(null);
      } else {
        setSeat(saveSeat(room, result));
      }
      setSelectedSeat(null);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setRetry((value) => value + 1);
      setBusy(false);
    }
  }

  async function shuffleSeats() {
    if (busy || !seat || seat.playerID !== '0' || room.game !== 'splendor')
      return;
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/shuffle-seats`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      if (result?.seq) {
        handledSwapSeqRef.current = result.seq;
      }
      if (
        result?.playerID &&
        String(result.playerID) !== String(seat.playerID)
      ) {
        setSeat(
          saveSeat(room, {
            playerID: String(result.playerID),
            playerCredentials: seat.credentials,
          }),
        );
      }
      setRetry((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function renamePlayer(nextName) {
    const trimmed = typeof nextName === 'string' ? nextName.trim() : '';
    if (busy || !seat || !trimmed || room.game !== 'splendor') return false;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/rename`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        playerName: trimmed,
      });
      saveNickname(trimmed);
      setName(trimmed);
      setRetry((value) => value + 1);
      return true;
    } catch (cause) {
      setError(cause.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function voteAbandon(agree) {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/vote-abandon`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        agree: Boolean(agree),
      });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePause(action) {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/pause`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        action,
      });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptSwap() {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/swap-seats`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      if (result?.seq) {
        handledSwapSeqRef.current = result.seq;
      }
      setSeat(saveSeat(room, result));
      setRetry((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  function handleSeatSwapped(nextPlayerID, seq) {
    if (!seat || !nextPlayerID || handledSwapSeqRef.current === seq) return;
    if (String(seat.playerID) === String(nextPlayerID)) return;
    handledSwapSeqRef.current = seq;
    setSeat(
      saveSeat(room, {
        playerID: String(nextPlayerID),
        playerCredentials: seat.credentials,
      }),
    );
    setRetry((value) => value + 1);
  }

  async function join(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    saveNickname(trimmed);
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/join`, {
        playerName: trimmed,
        ...(selectedSeat !== null ? { playerID: selectedSeat } : {}),
      });
      setSeat(saveSeat(room, result));
      setSelectedSeat(null);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function rematch() {
    if (rematchBusy) return;
    setRematchBusy(true);
    setRematchError('');
    try {
      const result = await request(`${roomPath(room)}/rematch`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      const nextRoom = { game: room.game, matchID: result.matchID };
      if (location.hash !== roomHash(room)) return;
      const nextSeat = saveSeat(nextRoom, result);
      setVoice((current) =>
        current && current.matchID === room.matchID
          ? { ...current, next: { matchID: nextRoom.matchID, ...nextSeat } }
          : current,
      );
      openRoom(nextRoom);
    } catch (cause) {
      setRematchError(cause.message);
    } finally {
      setRematchBusy(false);
    }
  }
  async function startWithAI(roles) {
    if (startingWithAI) return;
    fullscreen.begin();
    setStartingWithAI(true);
    setError('');
    try {
      const body = { credentials: seat.credentials };
      if (room.game === 'silly-killer' && Array.isArray(roles)) {
        body.roles = roles;
      }
      await request(`${roomPath(room)}/start-ai`, body);
    } catch (cause) {
      fullscreen.cancelStart();
      setError(cause.message);
    } finally {
      setStartingWithAI(false);
    }
  }

  async function issueRecoveryCode() {
    if (recoveryBusy || !seat) return;
    setRecoveryBusy(true);
    setRecoveryError('');
    setRecoveryStatus('');
    try {
      const targetID =
        canAssist && recoveryTargetID ? recoveryTargetID : seat.playerID;
      const result = await request(`${roomPath(room)}/seat-recovery-code`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        targetPlayerID: targetID,
      });
      setIssuedRecovery(result);
      setRecoverySeconds(
        Math.max(0, Math.ceil((result.expiresAt - Date.now()) / 1000)),
      );
    } catch (cause) {
      setRecoveryError(cause.message);
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function recoverSeat(event) {
    event.preventDefault();
    const code = recoveryCode.trim();
    if (recoveryBusy || !code) return;
    setRecoveryBusy(true);
    setRecoveryError('');
    try {
      const result = await request(`${roomPath(room)}/recover-seat`, {
        recoveryCode: code,
      });
      setSeat(saveSeat(room, result));
      setRecoveryCode('');
      setRetry((value) => value + 1);
    } catch (cause) {
      setRecoveryError(cause.message);
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function managePlayer(action, targetID) {
    const result = await request(roomPath(room) + '/' + action, {
      ...seat,
      targetID,
    });
    if (action === 'transfer-host') {
      setSeat(saveSeat(room, result));
      setShowRoomMenu(false);
    }
    setRetry((v) => v + 1);
  }

  const canAssist =
    seat?.playerID === '0' && ['splendor', 'rummikub'].includes(room.game);
  const closeMenu = () => setShowRoomMenu(false);
  if (exited) {
    return (
      <section className="tt-panel tt-standby">
        <h2>已退出{game.title}</h2>
        <p>房间号 {room.matchID} · 已保留座位</p>
        <button
          className="tt-button tt-primary"
          type="button"
          onClick={() => {
            setSeatVerified(false);
            setRetry((v) => v + 1);
            setExited(false);
          }}
        >
          重新进入游戏
        </button>
        <a className="tt-button tt-secondary" href="#/">
          返回游戏大厅
        </a>
      </section>
    );
  }
  return (
    <>
      {seat && info && seatVerified && (
        <button
          type="button"
          className="tt-floating-menu-btn"
          onClick={() => {
            setShowRoomMenu(true);
            setRetry((v) => v + 1);
          }}
          aria-expanded={showRoomMenu}
          aria-label="打开房间功能菜单"
          title="房间功能菜单"
        >
          ☰
        </button>
      )}
      {seat &&
        info &&
        seatVerified &&
        !waiting &&
        !game.card &&
        !['doudizhu', 'guandan', 'love-letter'].includes(room.game) && (
          <FullscreenButton />
        )}
      {showRoomMenu && seat && (
        <RoomMenu
          gameKey={room.game}
          title={game.title}
          roomCode={roomCodeButton}
          waiting={waiting}
          managePlayer={
            seat.playerID === '0' && !info?.gameover ? managePlayer : undefined
          }
          candidates={(info?.players ?? []).filter(
            (p) =>
              p.name &&
              String(p.id) !== '0' &&
              (waiting ? seatingOpen && p.isConnected : !p.isConnected),
          )}
          orientation={fixedLandscape ? null : orientation}
          close={closeMenu}
          invite={() => {
            closeMenu();
            setShowInvite(true);
          }}
          recovery={() => {
            closeMenu();
            setRecoveryTargetID(seat.playerID);
            setIssuedRecovery(null);
            setShowRecovery(true);
            setRecoveryError('');
            setRecoveryStatus('');
          }}
          rotate={(mode) => {
            setOrientation(mode);
            closeMenu();
          }}
          refresh={() => {
            closeMenu();
            setError('');
            setRetry((v) => v + 1);
          }}
          exit={() => {
            closeMenu();
            setShowInvite(false);
            setExited(true);
          }}
        />
      )}
      {showRecovery && info && seat && (
        <div
          className="splendor-mobile-overlay"
          role="presentation"
          onClick={() => setShowRecovery(false)}
        >
          <section
            className="splendor-mobile-dialog tt-recovery-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="生成回座密码"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="splendor-mobile-dialog-heading">
              <strong>换设备回座 · 生成回座密码</strong>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                aria-label="关闭弹窗"
              >
                ×
              </button>
            </div>
            <p className="tt-recovery-desc">
              {canAssist ? '可为自己或掉线玩家生成回座码。' : '换设备时使用。'}
              一次性 4 位回座密码有效期 10 分钟，使用后立即失效。
            </p>
            {canAssist && (
              <label className="tt-recovery-target-label">
                选择玩家
                <select
                  value={recoveryTargetID || seat.playerID}
                  onChange={(event) => {
                    setRecoveryTargetID(event.target.value);
                    setIssuedRecovery(null);
                    setRecoveryStatus('');
                    setRecoveryError('');
                  }}
                >
                  {(info?.players ?? [])
                    .filter(
                      (p) =>
                        p?.name &&
                        (String(p.id) === seat.playerID || !p.isConnected),
                    )
                    .map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        座位 {Number(p.id) + 1} · {p.name}
                        {String(p.id) === String(seat.playerID) ? '（我）' : ''}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {!issuedRecovery ? (
              <button
                type="button"
                className="tt-button tt-primary tt-recovery-generate"
                disabled={recoveryBusy}
                onClick={issueRecoveryCode}
              >
                {recoveryBusy
                  ? '正在生成…'
                  : canAssist
                    ? '为该玩家生成一次性回座密码'
                    : '生成我的回座密码'}
              </button>
            ) : (
              <div className="tt-seat-recovery-code" role="status">
                <strong>{issuedRecovery.recoveryCode}</strong>
                <span>
                  已为「{issuedRecovery.targetName ?? '目标玩家'}
                  」生成回座密码，使用后对应原设备会退出该座位。
                  {recoverySeconds > 0
                    ? ` 有效期还剩 ${Math.floor(recoverySeconds / 60)}:${String(recoverySeconds % 60).padStart(2, '0')}。`
                    : ' 回座密码已过期，请重新生成。'}
                </span>
                <div className="tt-seat-recovery-actions">
                  <button
                    type="button"
                    className="tt-button tt-primary"
                    disabled={recoveryBusy || recoverySeconds === 0}
                    onClick={async () => {
                      setRecoveryError('');
                      setRecoveryStatus('');
                      try {
                        const roomUrl = `${window.location.origin}/#/room/${room.game}/${room.matchID}`;
                        await navigator.clipboard.writeText(
                          `请先打开「${game.title}」房间链接：${roomUrl}\n然后在页面下方「恢复我的座位」输入 4 位回座密码：${issuedRecovery.recoveryCode}`,
                        );
                        setRecoveryStatus(
                          '已复制房间链接与回座密码，发给好友即可直接回座。',
                        );
                      } catch {
                        setRecoveryError('复制失败，请长按密码手动复制。');
                      }
                    }}
                  >
                    复制回座链接+密码
                  </button>
                  <button
                    type="button"
                    className="tt-button tt-secondary"
                    disabled={recoveryBusy || recoverySeconds === 0}
                    onClick={async () => {
                      setRecoveryError('');
                      setRecoveryStatus('');
                      try {
                        await navigator.clipboard.writeText(
                          issuedRecovery.recoveryCode,
                        );
                        setRecoveryStatus(
                          '回座密码已复制（需先进入原房间再输入）。',
                        );
                      } catch {
                        setRecoveryError('复制失败，请长按密码手动复制。');
                      }
                    }}
                  >
                    仅复制密码
                  </button>
                  <button
                    type="button"
                    className="tt-button tt-secondary"
                    disabled={recoveryBusy}
                    onClick={issueRecoveryCode}
                  >
                    {recoveryBusy ? '正在生成…' : '重新生成'}
                  </button>
                </div>
              </div>
            )}
            {recoveryStatus && (
              <p className="tt-recovery-status" role="status">
                {recoveryStatus}
              </p>
            )}
            {recoveryError && (
              <p className="tt-notice tt-error" role="alert">
                {recoveryError}
              </p>
            )}
          </section>
        </div>
      )}
      {error && (
        <p className="tt-notice tt-error" role="alert">
          {error}
        </p>
      )}
      {expired && (
        <a className="tt-button tt-primary" href="#/">
          返回大厅重新开房
        </a>
      )}
      {info && !seatVerified && error && (
        <button
          type="button"
          className="tt-button tt-secondary"
          onClick={() => {
            setError('');
            setRetry((v) => v + 1);
          }}
        >
          重新连接
        </button>
      )}
      {!info &&
        !expired &&
        (error ? (
          <button
            className="tt-button tt-secondary"
            type="button"
            onClick={() => {
              setError('');
              setRetry((value) => value + 1);
            }}
          >
            重新连接
          </button>
        ) : (
          <p className="tt-notice" role="status">
            正在查找房间…
          </p>
        ))}
      {info &&
        seatVerified &&
        (seat ? (
          <>
            <WaitingContext.Provider
              value={{
                roomCode: roomCodeButton,
                invite: () => setShowInvite(true),
                players: info.players,
              }}
            >
              <GameClient
                key={`board:${seat.playerID}`}
                matchID={room.matchID}
                playerID={seat.playerID}
                credentials={seat.credentials}
                journalOwner={journalOwner}
                onWaitingChange={setWaiting}
                fullscreen={fullscreen}
                onCancelAutoPlay={async () => {
                  try {
                    await request(roomPath(room) + '/cancel-autoplay', {
                      playerID: seat.playerID,
                      credentials: seat.credentials,
                    });
                  } catch (cause) {
                    setError(cause.message);
                  }
                }}
                onRematch={rematch}
                rematchBusy={rematchBusy}
                rematchError={rematchError}
                {...(room.game === 'splendor'
                  ? {
                      onSelectSeat: canChangeSeat ? changeSeat : undefined,
                      onShuffleSeats:
                        waiting && seat.playerID === '0'
                          ? shuffleSeats
                          : undefined,
                      onAcceptSwap: waiting ? acceptSwap : undefined,
                      onSeatSwapped: handleSeatSwapped,
                      onVoteAbandon: voteAbandon,
                      onPauseAction: changePause,
                      onRename: renamePlayer,
                      onRefreshRoom: () => setRetry((value) => value + 1),
                      serverPlayers: info?.players,
                      seatBusy: busy,
                    }
                  : {})}
                {...(seat.playerID === '0'
                  ? { onStartWithAI: startWithAI, startingWithAI }
                  : {})}
              />
            </WaitingContext.Provider>
          </>
        ) : (
          <>
            {seatingOpen && info.players.some((p) => !p.name) ? (
              <form className="tt-panel tt-join" onSubmit={join}>
                <h2>在这张桌上入座</h2>
                <p>{info.players.length} 人房间</p>
                {seatingOpen && (
                  <SeatChoices
                    players={info.players}
                    selectedID={selectedSeat}
                    disabled={busy}
                    onSelect={(id) =>
                      setSelectedSeat((current) => (current === id ? null : id))
                    }
                  />
                )}
                <label>
                  你的昵称
                  <span className="tt-nickname-row">
                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="请输入昵称"
                      autoComplete="nickname"
                      maxLength={20}
                      required
                    />
                    <button
                      type="button"
                      className="tt-random-name-btn"
                      onClick={() =>
                        setName((prev) => randomChineseNickname(prev))
                      }
                      title="随机生成 2–6 个汉字的昵称"
                    >
                      🎲 随机
                    </button>
                  </span>
                </label>
                <button
                  className="tt-button tt-primary"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? '正在加入…' : '加入房间'}
                </button>
              </form>
            ) : (
              <p role="status" className="tt-notice">
                {info.gameover
                  ? '这场对局已结束。'
                  : '该房间已满或已经开局，原玩家可以回座。'}
              </p>
            )}
            <form
              className="tt-panel tt-seat-recovery tt-join-recovery"
              onSubmit={recoverSeat}
            >
              <h2>已有{games[room.game]?.title ?? ''}座位？</h2>
              <p>输入当前设备生成的一次性回座码，恢复原来的座位与游戏进度。</p>
              <label>
                一次性回座码
                <input
                  value={recoveryCode}
                  onChange={(event) =>
                    setRecoveryCode(
                      event.target.value.replace(/\D/g, '').slice(0, 4),
                    )
                  }
                  placeholder="输入 4 位数字回座密码"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={4}
                  pattern="[0-9]{4}"
                  required
                />
              </label>
              <button
                type="button"
                className="tt-button tt-secondary"
                disabled={recoveryBusy}
                onClick={async () => {
                  try {
                    const pasted = await navigator.clipboard.readText();
                    if (pasted) {
                      setRecoveryCode(pasted.replace(/\D/g, '').slice(0, 4));
                    }
                  } catch {
                    setRecoveryError('无法读取剪贴板，请手动输入回座密码。');
                  }
                }}
              >
                从剪贴板粘贴
              </button>
              <button
                type="submit"
                className="tt-button tt-secondary"
                disabled={recoveryBusy || recoveryCode.trim().length !== 4}
              >
                {recoveryBusy ? '正在恢复…' : '恢复我的座位'}
              </button>
              {recoveryError && (
                <p className="tt-notice tt-error" role="alert">
                  {recoveryError}
                </p>
              )}
            </form>
          </>
        ))}

      {seat && waiting && showInvite && (
        <React.Suspense fallback={null}>
          <Invitation
            room={room}
            url={inviteUrl}
            close={() => setShowInvite(false)}
          />
        </React.Suspense>
      )}
    </>
  );
}
