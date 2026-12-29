import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createVoiceRelay } from './voice-relay';
import { useVoiceDrag } from './useVoiceDrag';
import { setGameAudioMix } from './gameAudioMix';
import { io } from 'socket.io-client';
import './voice.css';

const VOICE_NAMESPACE = '/tabletop-voice';
const preferenceKey = 'tt.voice.settings.v1';
function readPreferences() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(preferenceKey));
  } catch {}
  const volume = (value, fallback) =>
    Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  return {
    mode: saved?.mode === 'push' ? 'push' : 'toggle',
    volume: volume(saved?.volume, 1),
    music: volume(saved?.music, 0.4),
    effects: volume(saved?.effects, 0.7),
    duck: saved?.duck !== false,
    noise: saved?.noise !== false,
  };
}

function getErrorMessage(error) {
  if (!error) return '语音服务暂时不可用，文字游戏不受影响。';
  if (
    error.name === 'NotAllowedError' ||
    error.name === 'PermissionDeniedError'
  ) {
    return '浏览器没有麦克风权限，请在地址栏允许后重试。';
  }
  if (error.name === 'NotFoundError') {
    return '没有检测到麦克风，请连接麦克风后重试。';
  }
  if (error.name === 'NotReadableError') {
    return '麦克风正在被其他应用占用，请关闭占用它的应用后重试。';
  }
  return error.message || '无法打开麦克风，请稍后重试。';
}

function isDescription(value) {
  return value && typeof value.type === 'string';
}

function isCandidate(value) {
  return (
    value && (typeof value.candidate === 'string' || value.candidate === null)
  );
}

/**
 * Small WebRTC mesh client for a tabletop room.
 *
 * The server only relays signaling messages. Each browser connects directly to
 * every other voice participant, so the component stays usable on the same
 * board-game server without an audio media server.
 */
export function VoicePanel({
  gameName,
  matchID,
  playerID,
  credentials,
  waiting = false,
  onSeatReplaced,
}) {
  const closedKey = `tt.voice.closed:${gameName}:${matchID}`;
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem(closedKey) === '1';
    } catch {
      return false;
    }
  });
  const joinAttempted = useRef(false);
  // 同桌续局会更换 matchID，沿用关闭选择。换到其他房间会重新挂载。
  useEffect(() => {
    try {
      if (closed) sessionStorage.setItem(closedKey, '1');
      else sessionStorage.removeItem(closedKey);
    } catch {}
  }, [closedKey, closed]);
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const remoteStreamsRef = useRef(new Map());
  const audioElementsRef = useRef(new Map());
  const peerNamesRef = useRef(new Map());
  const iceServersRef = useRef([]);
  const micEnabledRef = useRef(false);
  const joinedRef = useRef(false);
  const [prefs, setPrefs] = useState(readPreferences);
  const modeRef = useRef(prefs.mode);
  const [listenOnly, setListenOnly] = useState(false);
  const [capacity, setCapacity] = useState(null);
  const [muted, setMuted] = useState([]);
  const [direct, setDirect] = useState([]);
  const readyRef = useRef(false);
  const retries = useRef(new Map());
  const [activeIds, setActiveIds] = useState([]);
  const relayRef = useRef(null);
  const joinAttemptRef = useRef(0);
  const joiningRef = useRef(false);
  const connectedOnceRef = useRef(false);
  const launcherRef = useRef(null);
  const speakingRef = useRef(false);
  const talkPointerIdRef = useRef(null);
  const pendingToggleRef = useRef(false);
  const toastTimer = useRef(null);
  const remoteActivityRef = useRef(new Map());
  const remoteActivityTimerRef = useRef(null);
  const remoteLevelMonitorsRef = useRef(new Map());

  const [joined, setJoined] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [connectionState, setConnectionState] = useState('idle');
  const mode = prefs.mode;
  const [quickControls, dragHandlers] = useVoiceDrag(
    joined &&
      !expanded &&
      !listenOnly &&
      mode === 'toggle' &&
      connectionState === 'connected',
  );
  const [micEnabled, setMicEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [peers, setPeers] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [localVoiceActive, setLocalVoiceActive] = useState(false);
  const remoteSpeakerCount = activeIds.length;
  const syncActivity = useCallback(() => {
    const ids = [...remoteActivityRef.current.keys()];
    setActiveIds((prev) =>
      prev.length === ids.length && prev.every((id, i) => id === ids[i])
        ? prev
        : ids,
    );
  }, []);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [toast, setToast] = useState('');

  const showVoiceToast = useCallback((message) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 3000);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);
  const audible =
    prefs.volume > 0 &&
    peers.some((p) => activeIds.includes(p.id) && !muted.includes(p.playerID));
  useEffect(() => {
    setGameAudioMix({
      music: prefs.music,
      effects: prefs.effects,
      duck: prefs.duck,
      speaking: audible || localVoiceActive,
    });
  }, [prefs, audible, localVoiceActive]);
  useEffect(
    () => () => {
      setGameAudioMix({ ...readPreferences(), speaking: false });
    },
    [],
  );
  useEffect(() => {
    const ids = peers
      .filter((p) => activeIds.includes(p.id))
      .map((p) => p.playerID);
    if (localVoiceActive && micEnabled) ids.push(String(playerID));
    window.__ttVoiceSpeakers = ids;
    window.dispatchEvent(new CustomEvent('tt-voice-speakers', { detail: ids }));
  }, [activeIds, peers, localVoiceActive, micEnabled, playerID]);
  useEffect(
    () => () => {
      window.__ttVoiceSpeakers = [];
      window.dispatchEvent(
        new CustomEvent('tt-voice-speakers', { detail: [] }),
      );
    },
    [],
  );

  const setLocalAudioEnabled = useCallback((enabled) => {
    micEnabledRef.current = enabled;
    relayRef.current?.enable(enabled);
    if (enabled) void relayRef.current?.resume().catch(() => {});
    const stream = localStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
    setMicEnabled(enabled);
    if (!enabled) setLocalVoiceActive(false);
  }, []);

  const pruneRemoteActivity = useCallback(() => {
    const now = Date.now();
    for (const [peerId, timestamp] of remoteActivityRef.current.entries()) {
      if (now - timestamp > 700) remoteActivityRef.current.delete(peerId);
    }
    syncActivity();
    if (remoteActivityRef.current.size) {
      remoteActivityTimerRef.current = window.setTimeout(
        pruneRemoteActivity,
        220,
      );
    } else {
      remoteActivityTimerRef.current = null;
    }
  }, []);

  const markRemoteActivity = useCallback(
    (peerId, active = true) => {
      if (!peerId) return;
      if (!active) return;
      const known = remoteActivityRef.current.has(peerId);
      remoteActivityRef.current.set(peerId, Date.now());
      if (!known) syncActivity();
      if (active && remoteActivityTimerRef.current === null) {
        remoteActivityTimerRef.current = window.setTimeout(
          pruneRemoteActivity,
          220,
        );
      }
    },
    [pruneRemoteActivity],
  );

  const stopRemoteLevelMonitor = useCallback((peerId) => {
    const monitor = remoteLevelMonitorsRef.current.get(peerId);
    if (!monitor) return;
    monitor.stop();
    remoteLevelMonitorsRef.current.delete(peerId);
  }, []);

  const startRemoteLevelMonitor = useCallback(
    (peerId, stream) => {
      if (!peerId || !stream?.getAudioTracks?.().length) return;
      const existing = remoteLevelMonitorsRef.current.get(peerId);
      if (existing?.stream === stream) return;
      stopRemoteLevelMonitor(peerId);
      const relay = relayRef.current;
      if (!relay) return;
      try {
        const stop = relay.monitorLevel(stream, () =>
          markRemoteActivity(peerId),
        );
        remoteLevelMonitorsRef.current.set(peerId, { stream, stop });
      } catch (_error) {
        // A relay frame can still report remote activity if the monitor fails.
      }
    },
    [markRemoteActivity, stopRemoteLevelMonitor],
  );

  const removePeer = useCallback(
    (peerId, removeRoster = false) => {
      stopRemoteLevelMonitor(peerId);
      remoteActivityRef.current.delete(peerId);
      syncActivity();
      setDirect((prev) => prev.filter((id) => id !== peerId));
      relayRef.current?.remove(peerId);
      const record = peerConnectionsRef.current.get(peerId);
      if (record) {
        clearTimeout(record.retry);
        record.pc.onicecandidate = null;
        record.pc.ontrack = null;
        record.pc.onconnectionstatechange = null;
        record.pc.close();
        peerConnectionsRef.current.delete(peerId);
      }
      pendingCandidatesRef.current.delete(peerId);
      remoteStreamsRef.current.delete(peerId);
      setRemoteStreams((current) => {
        if (!current[peerId]) return current;
        const next = { ...current };
        delete next[peerId];
        return next;
      });
      if (removeRoster) {
        setPeers((current) => current.filter((peer) => peer.id !== peerId));
      }
    },
    [markRemoteActivity, stopRemoteLevelMonitor],
  );

  const emitSignal = useCallback((to, payload) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    socket.emit('voice-signal', { to, ...payload });
  }, []);

  const flushCandidates = useCallback(async (peerId, pc) => {
    const queue = pendingCandidatesRef.current.get(peerId) || [];
    pendingCandidatesRef.current.delete(peerId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (_error) {
        // A stale candidate can arrive while a peer is leaving. It is safe to
        // discard it; the next negotiation will provide a fresh candidate.
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peer) => {
      const existing = peerConnectionsRef.current.get(peer.id);
      if (existing) {
        existing.name = peer.name;
        return existing;
      }
      if (typeof RTCPeerConnection === 'undefined') return null;

      let pc;
      try {
        pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      } catch {
        return null;
      }
      const record = { pc, name: peer.name || '玩家', offerStarted: false };
      peerConnectionsRef.current.set(peer.id, record);

      const localStream = localStreamRef.current;
      if (localStream) {
        localStream
          .getTracks()
          .forEach((track) => pc.addTrack(track, localStream));
      } else pc.addTransceiver('audio', { direction: 'recvonly' });

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        emitSignal(peer.id, {
          candidate: event.candidate.toJSON
            ? event.candidate.toJSON()
            : event.candidate,
        });
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        if (!stream) return;
        remoteStreamsRef.current.set(peer.id, stream);
        startRemoteLevelMonitor(peer.id, stream);
        setRemoteStreams((current) => ({ ...current, [peer.id]: stream }));
      };

      const retry = () => {
        if (!readyRef.current || pc.connectionState === 'connected') return;
        const tries = retries.current.get(peer.id) || 0;
        if (tries >= 4) return;
        retries.current.set(peer.id, tries + 1);
        socketRef.current?.emit('voice-retry', peer.id);
      };
      record.retry = setTimeout(retry, 12000);
      pc.onconnectionstatechange = () => {
        clearTimeout(record.retry);
        if (pc.connectionState === 'connected') {
          retries.current.delete(peer.id);
          setDirect((prev) => [...new Set([...prev, peer.id])]);
        } else {
          setDirect((prev) => prev.filter((id) => id !== peer.id));
          const delay = pc.connectionState === 'connecting' ? 12000 : 3500;
          record.retry = setTimeout(
            retry,
            delay * (1 + (retries.current.get(peer.id) || 0)),
          );
        }
      };

      // Both browsers create this record from the roster. Comparing socket
      // IDs gives one stable offer owner and prevents offer glare.
      const ownId = socketRef.current && socketRef.current.id;
      if (ownId && ownId < peer.id) {
        record.offerStarted = true;
        pc.createOffer({ offerToReceiveAudio: true })
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => emitSignal(peer.id, { description: pc.localDescription }))
          .catch(() => {
            record.offerStarted = false;
          });
      }

      return record;
    },
    [emitSignal, removePeer, startRemoteLevelMonitor],
  );

  const handleSignal = useCallback(
    async ({ from, description, candidate }) => {
      if (!from || !joinedRef.current) return;
      const peer = { id: from, name: peerNamesRef.current.get(from) || '玩家' };
      const record = createPeerConnection(peer);
      if (!record) return;
      const { pc } = record;

      try {
        if (isDescription(description)) {
          // The lower socket ID owns offers. If an offer arrives on the owner,
          // it is a glare caused by a reconnect and can be ignored safely.
          const ownId = socketRef.current && socketRef.current.id;
          if (description.type === 'offer' && ownId && ownId < from) return;

          if (description.type === 'offer') {
            if (pc.signalingState !== 'stable') return;
            await pc.setRemoteDescription(description);
            await flushCandidates(from, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            emitSignal(from, { description: pc.localDescription });
          } else if (description.type === 'answer') {
            if (pc.signalingState !== 'have-local-offer') return;
            await pc.setRemoteDescription(description);
            await flushCandidates(from, pc);
          }
        }

        if (isCandidate(candidate)) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(candidate);
          } else {
            const queue = pendingCandidatesRef.current.get(from) || [];
            queue.push(candidate);
            pendingCandidatesRef.current.set(from, queue);
          }
        }
      } catch (_error) {
        // A peer can disappear between a roster update and a signal. Keeping
        // the panel alive is preferable to surfacing a transient ICE error.
      }
    },
    [createPeerConnection, emitSignal, flushCandidates],
  );

  const handleRoster = useCallback(
    (roster) => {
      if (!Array.isArray(roster)) return;
      const ownId = socketRef.current && socketRef.current.id;
      const nextPeers = roster
        .filter((peer) => peer && peer.id && peer.id !== ownId)
        .map((peer) => ({
          id: String(peer.id),
          playerID: String(peer.playerID ?? peer.id),
          name: peer.name || '玩家',
        }));
      const nextIds = new Set(nextPeers.map((peer) => peer.id));

      peerNamesRef.current.clear();
      nextPeers.forEach((peer) => peerNamesRef.current.set(peer.id, peer.name));
      for (const peerId of peerConnectionsRef.current.keys()) {
        if (!nextIds.has(peerId)) removePeer(peerId);
      }
      nextPeers.forEach((peer) => createPeerConnection(peer));
      setPeers(nextPeers);
    },
    [createPeerConnection, removePeer],
  );

  const unlockRemoteAudio = useCallback(async () => {
    let failed = false;
    try {
      if (relayRef.current) {
        await relayRef.current.resume();
      }
    } catch (_) {
      failed = true;
    }
    for (const audio of audioElementsRef.current.values()) {
      if (!audio.srcObject || audio.muted) continue;
      try {
        await audio.play();
      } catch (_error) {
        failed = true;
      }
    }
    setAudioBlocked(failed);
  }, []);

  const disconnect = useCallback(() => {
    joinAttemptRef.current++;
    joiningRef.current = false;
    joinedRef.current = false;
    connectedOnceRef.current = false;
    setJoined(false);
    setConnectionState('idle');
    speakingRef.current = false;
    talkPointerIdRef.current = null;
    pendingToggleRef.current = false;
    setLocalAudioEnabled(false);
    setSpeaking(false);
    setLocalVoiceActive(false);

    if (remoteActivityTimerRef.current !== null) {
      window.clearTimeout(remoteActivityTimerRef.current);
      remoteActivityTimerRef.current = null;
    }
    remoteActivityRef.current.clear();
    setActiveIds([]);
    readyRef.current = false;
    retries.current.clear();
    setListenOnly(false);
    setCapacity(null);
    for (const peerId of remoteLevelMonitorsRef.current.keys())
      stopRemoteLevelMonitor(peerId);

    for (const peerId of peerConnectionsRef.current.keys()) removePeer(peerId);
    const socket = socketRef.current;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    }
    const stream = localStreamRef.current;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    relayRef.current?.close();
    relayRef.current = null;
    pendingCandidatesRef.current.clear();
    peerNamesRef.current.clear();
    remoteStreamsRef.current.clear();
    setPeers([]);
    setRemoteStreams({});
    setAudioBlocked(false);
  }, [removePeer, setLocalAudioEnabled, stopRemoteLevelMonitor]);

  const join = useCallback(
    async ({ onlyListen = false, fallbackToListen = false } = {}) => {
      if (joinedRef.current || joiningRef.current) return;
      joinAttempted.current = true;
      setErrorMessage('');
      if (
        typeof RTCPeerConnection === 'undefined' &&
        !window.AudioContext &&
        !window.webkitAudioContext
      ) {
        setErrorMessage('当前浏览器不支持实时语音，请更新浏览器后重试。');
        return;
      }

      setClosed(false);
      setConnectionState('connecting');
      setListenOnly(onlyListen);
      pendingToggleRef.current = !onlyListen && modeRef.current === 'toggle';
      joiningRef.current = true;
      const attempt = ++joinAttemptRef.current;
      try {
        const relay = createVoiceRelay(
          (frame) => {
            const socket = socketRef.current;
            if (!socket?.connected || !micEnabledRef.current) return;
            const targets = [...peerNamesRef.current.keys()].filter(
              (id) =>
                peerConnectionsRef.current.get(id)?.pc.connectionState !==
                'connected',
            );
            if (targets.length)
              socket.volatile.emit('voice-audio', { targets, frame });
          },
          (active) => setLocalVoiceActive(active),
          (peerId, active) => markRemoteActivity(peerId, active),
        );
        relayRef.current = relay;
        void relay?.resume().catch(() => setAudioBlocked(true));
        let stream;
        let micError = '';
        if (!onlyListen) {
          try {
            if (!navigator.mediaDevices?.getUserMedia)
              throw new Error(
                '当前浏览器无法使用麦克风，请检查浏览器和安全连接。',
              );
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                channelCount: { ideal: 1 },
                echoCancellation: true,
                noiseSuppression: prefs.noise,
                autoGainControl: true,
              },
            });
          } catch (error) {
            if (attempt !== joinAttemptRef.current) return;
            if (!fallbackToListen) throw error;
            micError = getErrorMessage(error);
            onlyListen = true;
            pendingToggleRef.current = false;
            setListenOnly(true);
          }
        }
        if (stream) {
          if (attempt !== joinAttemptRef.current) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          localStreamRef.current = stream;
          const track = stream.getAudioTracks()[0];
          if (track)
            track.onended = () => {
              if (localStreamRef.current !== stream) return;
              disconnect();
              setErrorMessage('麦克风连接中断，请重新加入或选择仅收听。');
              showVoiceToast('麦克风已断开');
            };
          // Keep capture muted until the server confirms our seat.
          setLocalAudioEnabled(false);
          // Wait until the relay has attached before exposing the joined controls.
          // Otherwise a fast press-and-hold can enable the track before the
          // AudioWorklet exists, losing the first (and sometimes all) frames.
          await relay?.attach(stream).catch(() => {});
          if (attempt !== joinAttemptRef.current || !joiningRef.current) {
            stream.getTracks().forEach((track) => track.stop());
            if (localStreamRef.current === stream)
              localStreamRef.current = null;
            if (relayRef.current === relay) {
              relay?.close();
              relayRef.current = null;
            }
            return;
          }
        }
        const socket = io(VOICE_NAMESPACE, {
          autoConnect: false,
          forceNew: true,
          auth: { gameName, matchID, playerID, credentials },
        });
        socketRef.current = socket;
        let announced = false;
        socket.on('voice-ready', ({ capacity }) => setCapacity(capacity));
        socket.on('voice-peers', (roster) => {
          if (!Array.isArray(roster)) return;
          handleRoster(roster);
          if (readyRef.current) return;
          readyRef.current = true;
          joinedRef.current = true;
          joiningRef.current = false;
          setJoined(true);
          connectedOnceRef.current = true;
          setConnectionState('connected');
          setErrorMessage(micError);
          if (!announced) {
            announced = true;
            showVoiceToast(
              micError
                ? '麦克风不可用，已切换为仅收听'
                : pendingToggleRef.current && !document.hidden
                  ? '已加入语音，麦克风已开启'
                  : '已加入语音',
            );
          }
          if (onlyListen || document.hidden) return;
          if (modeRef.current === 'toggle' && pendingToggleRef.current) {
            pendingToggleRef.current = false;
            setLocalAudioEnabled(true);
          }
        });
        socket.on('disconnect', (reason) => {
          readyRef.current = false;
          speakingRef.current = false;
          talkPointerIdRef.current = null;
          pendingToggleRef.current = false;
          setLocalAudioEnabled(false);
          setSpeaking(false);
          for (const id of peerConnectionsRef.current.keys()) removePeer(id);
          peerNamesRef.current.clear();
          setPeers([]);
          if (reason === 'io server disconnect') {
            disconnect();
            setErrorMessage('语音席位已断开，可以重新加入。');
          } else {
            setConnectionState(
              connectedOnceRef.current ? 'reconnecting' : 'connecting',
            );
          }
        });
        socket.on('voice-error', ({ code }) => {
          if (code === 'ROOM_FULL') {
            disconnect();
            setErrorMessage('本房间的语音席位已满。');
          }
        });
        socket.on('voice-seat-replaced', (seat) => {
          const auth = socket.auth;
          if (seat.matchID !== auth.matchID || seat.playerID !== auth.playerID)
            return;
          disconnect();
          onSeatReplaced?.(auth.matchID, auth.playerID, auth.credentials, true);
        });
        socket.on('connect_error', (error) => {
          pendingToggleRef.current = false;
          if (!socket.active) {
            disconnect();
            setConnectionState('error');
            setErrorMessage('语音连接被拒绝，请重新加入。');
            showVoiceToast('语音连接被拒绝');
          } else {
            setConnectionState('reconnecting');
            setErrorMessage('语音连接中断，正在重试，麦克风已关闭。');
          }
          if (error && error.message) console.warn('[voice]', error.message);
        });
        socket.on('voice-ice', (servers) => {
          if (Array.isArray(servers)) iceServersRef.current = servers;
        });
        socket.on('voice-retry', (id) => {
          if (!peerNamesRef.current.has(id)) return;
          removePeer(id);
          createPeerConnection({ id, name: peerNamesRef.current.get(id) });
        });
        socket.on('voice-signal', handleSignal);
        socket.on('voice-audio', ({ from, frame }) => {
          if (
            peerConnectionsRef.current.get(from)?.pc.connectionState !==
            'connected'
          ) {
            if (relayRef.current?.play(from, frame) === false)
              setAudioBlocked(true);
          }
        });
        socket.connect();
      } catch (error) {
        if (attempt !== joinAttemptRef.current) return;
        disconnect();
        setConnectionState('error');
        setErrorMessage(getErrorMessage(error));
      }
    },
    [
      credentials,
      prefs.noise,
      createPeerConnection,
      disconnect,
      gameName,
      handleRoster,
      handleSignal,
      matchID,
      onSeatReplaced,
      playerID,
      markRemoteActivity,
      removePeer,
      setLocalAudioEnabled,
      showVoiceToast,
    ],
  );

  // Only a verified seat in the waiting room can initiate automatic voice.
  // Roster updates, rematches and preference edits must not reopen a mic.
  useEffect(() => {
    if (!waiting || closed || joinAttempted.current) return;
    const start = () => {
      if (!document.hidden && !joinAttempted.current)
        void join({ fallbackToListen: true });
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => document.removeEventListener('visibilitychange', start);
  }, [waiting, closed, join]);

  const toggleMicrophone = useCallback(() => {
    if (modeRef.current !== 'toggle' || !readyRef.current || listenOnly) return;
    setLocalAudioEnabled(!micEnabledRef.current);
  }, [setLocalAudioEnabled, listenOnly]);

  const startTalking = useCallback(
    (event) => {
      if (
        !readyRef.current ||
        !localStreamRef.current ||
        modeRef.current !== 'push'
      )
        return;
      if (event) {
        event.preventDefault();
        if (
          event.type.startsWith('pointer') &&
          event.pointerType === 'mouse' &&
          event.button !== 0
        )
          return;
        if (
          event.pointerId !== undefined &&
          talkPointerIdRef.current !== null &&
          talkPointerIdRef.current !== event.pointerId
        )
          return;
        if (event.pointerId !== undefined)
          talkPointerIdRef.current = event.pointerId;
        if (
          event.currentTarget.setPointerCapture &&
          event.pointerId !== undefined
        ) {
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch (_error) {
            // Pointer capture is unavailable in some older mobile WebViews.
          }
        }
      }
      if (speakingRef.current) return;
      speakingRef.current = true;
      setLocalAudioEnabled(true);
      setSpeaking(true);
    },
    [setLocalAudioEnabled],
  );

  const stopTalking = useCallback(
    (event) => {
      event?.preventDefault();
      if (
        event?.pointerId !== undefined &&
        talkPointerIdRef.current !== null &&
        event.pointerId !== talkPointerIdRef.current
      )
        return;
      talkPointerIdRef.current = null;
      if (!speakingRef.current) return;
      speakingRef.current = false;
      setLocalAudioEnabled(false);
      setSpeaking(false);
    },
    [setLocalAudioEnabled],
  );

  useEffect(() => {
    const release = (event) => {
      if (event.pointerId === talkPointerIdRef.current) stopTalking();
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', stopTalking);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('blur', stopTalking);
    };
  }, [stopTalking]);

  const changeMode = useCallback(
    (nextMode) => {
      setPrefs((prev) => ({ ...prev, mode: nextMode }));
      modeRef.current = nextMode;
      speakingRef.current = false;
      talkPointerIdRef.current = null;
      const open = nextMode === 'toggle' && !listenOnly && !document.hidden;
      pendingToggleRef.current = open && joiningRef.current;
      setSpeaking(false);
      setLocalAudioEnabled(open && readyRef.current);
    },
    [listenOnly, setLocalAudioEnabled],
  );

  const collapsePanel = useCallback(() => {
    // Collapsing must never leave a push-to-talk press active. A toggle-mode
    // microphone keeps its existing intent while the controls are minimized.
    if (modeRef.current === 'push') {
      speakingRef.current = false;
      talkPointerIdRef.current = null;
      setLocalAudioEnabled(false);
      setSpeaking(false);
    }
    setExpanded(false);
  }, [setLocalAudioEnabled]);

  const closeVoice = () => {
    setClosed(true);
    disconnect();
    setErrorMessage('');
    collapsePanel();
    showVoiceToast('已关闭语音');
  };

  useEffect(() => {
    const collapseOnEscape = (event) => {
      if (event.key === 'Escape' && expanded) collapsePanel();
    };
    document.addEventListener('keydown', collapseOnEscape);
    return () => document.removeEventListener('keydown', collapseOnEscape);
  }, [collapsePanel, expanded]);

  useEffect(() => {
    if (!expanded || gameName !== 'splendor') return;
    // 选牌后立即让出确认栏，保留语音连接和当前模式。
    const collapseOnTableClick = (event) => {
      if (event.target.closest?.('.splendor-mobile')) collapsePanel();
    };
    document.addEventListener('click', collapseOnTableClick, true);
    return () =>
      document.removeEventListener('click', collapseOnTableClick, true);
  }, [collapsePanel, expanded, gameName]);

  useEffect(() => {
    const stopForBackground = (event) => {
      if (event.type === 'visibilitychange' && !document.hidden) {
        if (readyRef.current) void unlockRemoteAudio();
        return;
      }
      // A tab switch, app switch, or screen lock must never leave an open
      // microphone behind. The player can explicitly turn it back on.
      speakingRef.current = false;
      talkPointerIdRef.current = null;
      pendingToggleRef.current = false;
      setLocalAudioEnabled(false);
      setSpeaking(false);
    };
    document.addEventListener('visibilitychange', stopForBackground);
    window.addEventListener('pagehide', stopForBackground);
    return () => {
      document.removeEventListener('visibilitychange', stopForBackground);
      window.removeEventListener('pagehide', stopForBackground);
    };
  }, [setLocalAudioEnabled, unlockRemoteAudio]);

  useEffect(() => {
    const recover = () => {
      if (document.hidden) return;
      // Socket.IO owns transport reconnection. A second connect while the
      // namespace is authenticating would replace our own seat.
      if (!readyRef.current) return;
      retries.current.clear();
      for (const [id, { pc }] of peerConnectionsRef.current)
        if (pc.connectionState !== 'connected')
          socketRef.current?.emit('voice-retry', id);
      void unlockRemoteAudio();
    };
    window.addEventListener('online', recover);
    navigator.connection?.addEventListener?.('change', recover);
    navigator.mediaDevices?.addEventListener?.('devicechange', recover);
    return () => {
      window.removeEventListener('online', recover);
      navigator.connection?.removeEventListener?.('change', recover);
      navigator.mediaDevices?.removeEventListener?.('devicechange', recover);
    };
  }, [unlockRemoteAudio]);

  useEffect(() => {
    const excluded = new Set(
      peers.filter((peer) => muted.includes(peer.playerID)).map((p) => p.id),
    );
    relayRef.current?.setMix(prefs.volume, excluded);
    for (const [id, audio] of audioElementsRef.current) {
      audio.muted = excluded.has(id) || prefs.volume === 0;
      audio.volume = prefs.volume;
    }
  }, [muted, peers, prefs.volume, remoteStreams]);

  useEffect(() => {
    for (const [peerId, stream] of Object.entries(remoteStreams)) {
      const audio = audioElementsRef.current.get(peerId);
      if (!audio) continue;
      if (audio.srcObject !== stream) audio.srcObject = stream;
      audio.play().catch(() => setAudioBlocked(true));
    }
  }, [remoteStreams, peers]);

  // 同桌续局复用音轨。先离开旧频道，新座位通过验证后才恢复之前的开麦状态。
  React.useLayoutEffect(() => {
    const socket = socketRef.current;
    if (!socket) {
      if (joiningRef.current) disconnect();
      return;
    }
    if (
      socket.auth.matchID === matchID &&
      socket.auth.credentials === credentials
    )
      return;
    const resume =
      modeRef.current === 'toggle' && micEnabledRef.current && !document.hidden;
    socket.disconnect();
    socket.auth = { gameName, matchID, playerID, credentials };
    pendingToggleRef.current = resume;
    setConnectionState('connecting');
    socket.connect();
  }, [gameName, matchID, playerID, credentials, disconnect]);

  useEffect(() => disconnect, [disconnect]);

  const connecting = ['connecting', 'reconnecting'].includes(connectionState);
  const connectionLabel =
    connectionState === 'connected'
      ? '已连接'
      : connectionState === 'reconnecting'
        ? '语音重连中'
        : connectionState === 'connecting'
          ? '连接中'
          : connectionState === 'error'
            ? '连接异常'
            : '未加入';
  const voiceActivityLabel =
    connectionState === 'reconnecting'
      ? '语音重连中'
      : connectionState === 'connecting'
        ? '正在连接'
        : connectionState === 'error'
          ? '语音连接失败'
          : !joined
            ? '未加入'
            : listenOnly
              ? '仅收听 · 麦克风未启用'
              : localVoiceActive
                ? '你正在说话'
                : remoteSpeakerCount > 0
                  ? `${remoteSpeakerCount} 人正在说话`
                  : mode === 'push'
                    ? speaking
                      ? '按住中，未检测到声音'
                      : '按住说话'
                    : micEnabled
                      ? '已开麦，等待说话'
                      : '已静音';

  return (
    <section
      className={`voice-panel ${expanded ? 'is-expanded' : 'is-collapsed'}`}
      aria-label="房间语音"
    >
      {!expanded ? (
        <>
          {joined && (
            <div
              ref={quickControls}
              className="voice-quick-controls is-floating-talk"
              aria-label="快速开麦控制"
            >
              {connectionState !== 'connected' ||
              listenOnly ||
              mode === 'toggle' ? (
                <button
                  type="button"
                  {...dragHandlers}
                  className={`voice-quick-talk ${micEnabled ? 'is-live' : ''}`}
                  onClick={
                    listenOnly || connectionState !== 'connected'
                      ? () => setExpanded(true)
                      : toggleMicrophone
                  }
                >
                  {connectionState !== 'connected'
                    ? connectionLabel
                    : listenOnly
                      ? '仅收听'
                      : micEnabled
                        ? '🎙️ 开麦中 · 点击闭麦'
                        : '🔇 已闭麦'}
                </button>
              ) : (
                <button
                  className={`voice-quick-talk ${speaking || micEnabled ? 'is-live' : ''}`}
                  type="button"
                  aria-label="按住说话，松开结束"
                  onPointerDown={startTalking}
                  onPointerUp={stopTalking}
                  onPointerCancel={stopTalking}
                  onLostPointerCapture={(event) => {
                    if (event.pointerId === talkPointerIdRef.current)
                      stopTalking();
                  }}
                  onKeyDown={(event) => {
                    if (
                      (event.key === ' ' || event.key === 'Enter') &&
                      !event.repeat
                    )
                      startTalking(event);
                  }}
                  onKeyUp={(event) => {
                    if (event.key === ' ' || event.key === 'Enter')
                      stopTalking(event);
                  }}
                  onBlur={stopTalking}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  {speaking ? '🎙️ 松开闭麦' : '🎙️ 按住说话'}
                </button>
              )}
              {audioBlocked && (
                <button
                  className="voice-quick-join"
                  type="button"
                  onClick={unlockRemoteAudio}
                >
                  恢复收听
                </button>
              )}
            </div>
          )}
          <button
            ref={launcherRef}
            className={`voice-launcher is-icon-only ${micEnabled || speaking ? 'is-live' : ''}`}
            type="button"
            title={
              closed
                ? '语音已关闭，点击重新加入'
                : `房间语音（${connectionLabel}）`
            }
            aria-label="打开房间语音控制"
            aria-expanded={false}
            onClick={() => setExpanded(true)}
          >
            <span className="voice-launcher-icon" aria-hidden="true">
              {closed ? '🔇' : micEnabled || speaking ? '🎙️' : '🔊'}
            </span>
            <span
              className={`voice-launcher-status voice-status-${connectionState}`}
              aria-hidden="true"
            />
          </button>
        </>
      ) : (
        <div className="voice-panel-content">
          <div className="voice-heading">
            <div>
              <h3>房间语音</h3>
              <p className="voice-subtitle">
                {closed
                  ? '本房间语音已关闭'
                  : mode === 'push'
                    ? '按住发言，松开闭麦'
                    : '闭麦后仍可收听'}
              </p>
            </div>
            <div className="voice-heading-actions">
              <span
                className={`voice-status voice-status-${connectionState}`}
                role="status"
              >
                {connectionLabel}
              </span>
              <button
                className="voice-collapse-button"
                type="button"
                aria-label="收起语音面板"
                aria-expanded={true}
                onClick={collapsePanel}
              >
                <span aria-hidden="true">⌄</span>
              </button>
            </div>
          </div>
          <p
            className="voice-activity-summary"
            role="status"
            aria-live="polite"
          >
            <span
              className={`voice-activity-dot ${localVoiceActive ? 'is-live' : ''}`}
              aria-hidden="true"
            />
            {voiceActivityLabel}
          </p>

          {joined || connecting ? (
            <div className="voice-room-actions">
              <button
                className="voice-leave-button"
                type="button"
                onClick={closeVoice}
              >
                关闭语音
              </button>
              <button
                type="button"
                className="voice-listen"
                disabled={connecting && listenOnly}
                onClick={() => {
                  changeMode(mode === 'push' ? 'toggle' : 'push');
                  if (listenOnly) {
                    disconnect();
                    void join({ fallbackToListen: true });
                  }
                }}
              >
                {mode === 'push' ? '开启自由说话' : '开启按住说话'}
              </button>
            </div>
          ) : (
            <div className="voice-toolbar">
              <label className="voice-mode-label" htmlFor="voice-mode">
                说话方式
              </label>
              <select
                id="voice-mode"
                className="voice-mode-select"
                value={mode}
                onChange={(event) => changeMode(event.target.value)}
              >
                <option value="toggle">自由说话</option>
                <option value="push">按住说话</option>
              </select>
            </div>
          )}

          {connecting ? null : !joined ? (
            <div className="voice-join-options">
              <button
                type="button"
                className="voice-listen"
                onClick={() => join({ onlyListen: true })}
              >
                仅收听
              </button>
              <button
                className="voice-primary-button"
                type="button"
                onClick={() => join()}
              >
                {mode === 'toggle' ? '加入开麦' : '加入语音'}
              </button>
            </div>
          ) : (
            <>
              {listenOnly ? (
                <button
                  className="voice-primary-button"
                  type="button"
                  onClick={() => {
                    disconnect();
                    void join({ fallbackToListen: true });
                  }}
                >
                  {mode === 'toggle' ? '开启麦克风' : '切换到按住说话'}
                </button>
              ) : mode === 'toggle' ? (
                <button
                  className={`voice-mic-button ${micEnabled ? 'is-live' : ''}`}
                  type="button"
                  aria-pressed={micEnabled}
                  onClick={toggleMicrophone}
                >
                  <span aria-hidden="true">{micEnabled ? '🎙️' : '🔇'}</span>
                  {micEnabled ? '麦克风已开启' : '麦克风已关闭'}
                </button>
              ) : (
                <button
                  className={`voice-talk-button ${speaking ? 'is-live' : ''}`}
                  type="button"
                  aria-label="按住说话，松开结束"
                  onPointerDown={startTalking}
                  onPointerUp={stopTalking}
                  onPointerCancel={stopTalking}
                  onLostPointerCapture={(event) => {
                    if (event.pointerId === talkPointerIdRef.current)
                      stopTalking();
                  }}
                  onKeyDown={(event) => {
                    if (
                      (event.key === ' ' || event.key === 'Enter') &&
                      !event.repeat
                    )
                      startTalking(event);
                  }}
                  onKeyUp={(event) => {
                    if (event.key === ' ' || event.key === 'Enter')
                      stopTalking(event);
                  }}
                  onBlur={stopTalking}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  <span aria-hidden="true">{speaking ? '🎙️' : '👆'}</span>
                  {speaking ? '正在说话，松开结束' : '按住说话'}
                </button>
              )}

              <div className="voice-peer-summary">
                <span>
                  语音成员 {peers.length + 1}
                  {capacity ? '/' + capacity : ''}
                </span>
                {remoteSpeakerCount > 0 ? (
                  <span
                    className="voice-remote-speaking"
                    role="status"
                    aria-live="polite"
                  >
                    {remoteSpeakerCount} 人正在说话
                  </span>
                ) : peers.length === 0 ? (
                  <span>等待其他玩家加入</span>
                ) : null}
              </div>
              {peers.length > 0 ? (
                <ul className="voice-peer-list">
                  {peers.map((peer) => (
                    <li key={peer.id}>
                      <span
                        className={`voice-peer-dot ${activeIds.includes(peer.id) ? 'speaking' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="voice-peer-name">{peer.name}</span>
                      <small>
                        {direct.includes(peer.id) ? '直连' : '中转'}
                      </small>
                      <button
                        type="button"
                        aria-label={
                          peer.name +
                          (muted.includes(peer.playerID) ? '取消屏蔽' : '屏蔽')
                        }
                        onClick={() =>
                          setMuted((prev) =>
                            prev.includes(peer.playerID)
                              ? prev.filter((id) => id !== peer.playerID)
                              : [...prev, peer.playerID],
                          )
                        }
                      >
                        {muted.includes(peer.playerID) ? '取消屏蔽' : '屏蔽'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {audioBlocked ? (
                <button
                  className="voice-recovery-button"
                  type="button"
                  onClick={unlockRemoteAudio}
                >
                  点击播放其他玩家的语音
                </button>
              ) : null}
            </>
          )}

          <details className="voice-prefs">
            <summary>音量与降噪</summary>
            {[
              ['volume', '玩家语音'],
              ['effects', '游戏音效'],
              ['music', '背景音乐'],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(prefs[key] * 100)}
                  onChange={(event) =>
                    setPrefs({
                      ...prefs,
                      [key]: Number(event.target.value) / 100,
                    })
                  }
                />
                <output>{Math.round(prefs[key] * 100)}%</output>
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={prefs.duck}
                onChange={(e) => setPrefs({ ...prefs, duck: e.target.checked })}
              />
              说话时自动降低音乐
            </label>
            <label>
              <input
                type="checkbox"
                checked={prefs.noise}
                onChange={(e) => {
                  const noise = e.target.checked;
                  setPrefs({ ...prefs, noise });
                  localStreamRef.current
                    ?.getAudioTracks()[0]
                    ?.applyConstraints?.({
                      noiseSuppression: noise,
                      echoCancellation: true,
                      autoGainControl: true,
                    })
                    .catch(() => showVoiceToast('此设备暂不支持切换降噪'));
                }}
              />
              麦克风降噪
            </label>
          </details>
          {errorMessage ? (
            <p className="voice-error" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      )}

      <div className="voice-audio-elements" aria-hidden="true">
        {peers.map((peer) => (
          <audio
            key={peer.id}
            autoPlay
            playsInline
            ref={(node) => {
              if (node) audioElementsRef.current.set(peer.id, node);
              else audioElementsRef.current.delete(peer.id);
            }}
          />
        ))}
      </div>
      {createPortal(
        <div className="voice-toast" role="status">
          {toast}
        </div>,
        document.body,
      )}
    </section>
  );
}

export default VoicePanel;
