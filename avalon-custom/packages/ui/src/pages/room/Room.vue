<template>
  <div
    class="room d-flex align-center justify-space-around"
    :data-orientation="orientationMode"
    :class="{ 'in-person-room': inPerson }"
  >
    <span v-if="!inPerson" class="online">{{ $t('mainPage.online', { count: online }) }}</span>
    <div v-if="errorMessage" class="room-connection-actions">
      <h1>{{ $t(errorMessage.error === 'errorNotFound' ? 'room.errorNotFound' : 'room.connectionFailed') }}</h1>
      <v-btn v-if="errorMessage.error !== 'errorNotFound'" :loading="loadingRoom" color="primary" @click="refreshRoom">
        {{ $t('room.reconnect') }}
      </v-btn>
      <LocaleLink :to="{ name: 'lobby' }"
        ><v-btn variant="text">{{ $t('room.backToLobby') }}</v-btn></LocaleLink
      >
    </div>
    <!-- Keep an empty loading snapshot out of the room branch. Without the
         truthy room id, undefined === undefined can render a partial room in
         SSR/test harnesses while reconnect is still pending. -->
    <template v-else-if="roomState?.roomID && roomState.roomID === uuid">
      <FullscreenButton v-if="roomState" class="room-fullscreen-control" />
      <div v-if="roomState" class="room-menu-dock">
        <button
          class="room-menu-toggle"
          type="button"
          :aria-expanded="roomMenuOpen"
          aria-controls="room-menu-panel"
          aria-label="打开房间菜单"
          @click="roomMenuOpen = !roomMenuOpen"
        >
          <span aria-hidden="true">☰</span>
        </button>
        <nav v-if="roomMenuOpen" id="room-menu-panel" class="room-menu-panel" aria-label="房间菜单">
          <slot name="roomTools" />
          <button type="button" @click="copyRoomId">
            <span aria-hidden="true">⧉</span>
            复制房间号
          </button>
          <button type="button" title="从服务器重新获取当前房间状态，适合网络断线后恢复" @click="refreshRoom">
            <span aria-hidden="true">↻</span>
            同步房间信息
          </button>
          <div class="room-menu-section" aria-label="屏幕方向">
            <div class="room-menu-section-title">屏幕方向</div>
            <div class="room-orientation-options" role="radiogroup" aria-label="选择屏幕方向">
              <button
                v-for="option in orientationOptions"
                :key="option.value"
                type="button"
                class="room-orientation-option"
                :class="{ selected: orientationMode === option.value }"
                :aria-checked="orientationMode === option.value"
                role="radio"
                @click="setOrientationMode(option.value)"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
          <div class="room-menu-info">
            <span aria-hidden="true">⌂</span>
            <span>
              <strong>回座说明</strong>
              <small>本机回座无需密码，重新打开本房间链接即可。</small>
            </span>
          </div>
          <button type="button" @click="leaveRoom">
            <span aria-hidden="true">↪</span>
            退出游戏
          </button>
          <button type="button" class="room-menu-home" @click="backToLobby">
            <span aria-hidden="true">←</span>
            返回游戏大厅
          </button>
        </nav>
        <span v-if="menuNotice" class="room-menu-notice" role="status">{{ menuNotice }}</span>
      </div>
      <p v-if="loadingRoom" class="room-reconnecting" role="status">{{ $t('room.reconnecting') }}</p>
      <BeginnerTips
        v-if="
          tipsSession.available &&
          roomState.stage === 'started' &&
          roomState.game.stage !== 'end' &&
          (!compactViewport || !chatOpen)
        "
        :game="roomState.game"
        :ai="roomState.ai"
        :userID="userID"
        :live="stateManager.viewMode.value === 'live'"
        :spoilers-hidden="$store.state.hideSpoilers"
      />
      <BeginnerReview
        v-if="tipsSession.available && roomState.ai && roomState.stage === 'started' && roomState.game.stage === 'end'"
        v-show="
          !assassinationActive &&
          (!chatOpen || reviewBesideChat) &&
          !$store.state.hideSpoilers &&
          stateManager.viewMode.value === 'live'
        "
        :key="roomState.game.uuid"
        :roomID="roomState.roomID"
        :game="roomState.game"
        :ai="roomState.ai"
        :userID="userID"
      />
      <AiRoomPanel
        v-if="roomState.ai && !(roomState.ai.publicBotGame && roomState.ai.status === 'ready')"
        class="ai-room-status"
        :ai="roomState.ai"
        :roomID="roomState.roomID"
        :player-count="roomState.players.length"
        :is-human-player="!!userID && (roomState.ai?.humanPlayerIDs ?? [roomState.ai?.humanPlayerID]).includes(userID)"
        :is-discussion-player="(roomState.ai?.discussionPlayerID ?? roomState.ai?.humanPlayerID) === userID"
        :canReveal="canRevealRoles"
        :canJoin="canJoinAi"
        :rolesShown="rolesShown"
        @roles="spectatorRoles = $event"
        @decisions="spectatorDecisions = $event"
      />
      <Board
        :key="uuid"
        :room-state="roomState"
        :room-sync-pending="loadingRoom"
        :spectator-roles="rolesShown ? spectatorRoles : {}"
        :spectator-decisions="rolesShown ? spectatorDecisions : []"
        @assassination-active="assassinationActive = $event"
        @refresh-room="refreshRoom"
      >
        <template v-if="roomState.vote" v-slot:content>
          <RoomVote v-if="roomState.vote" :roomUuid="roomState.roomID" :vote="roomState.vote" />
        </template>
        <template v-slot:restart>
          <Teleport
            v-if="roomState.stage === 'started' && game.stage === 'end' && !assassinationActive && stateManager.viewMode.value === 'live'"
            to="body"
            :disabled="!portraitRematch"
          >
            <div class="rematch-actions" :class="{ 'portrait-rematch': portraitRematch }">
            <v-btn
              v-if="roomState.nextRoomID"
              :to="{ name: 'room', params: { uuid: roomState.nextRoomID } }"
              color="primary"
              class="restart-button"
              >{{ $t('room.goToNextGame') }}</v-btn
            >
            <BotRematchButton
              v-else-if="roomState.ai"
              :key="roomState.roomID"
              :room="roomState"
            />
            <v-btn v-else-if="displayRestartButton" class="restart-button" rounded="pill"
              :loading="rematchBusy" :disabled="requestedRematch" @click="restartGame">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 7M4 4v7h7" /></svg>
              {{ $t(requestedRematch ? 'room.waitForHost' : 'room.restartGame') }}
              <span v-if="roomState.rematchRequests?.length && roomState.leaderID === userID" class="rematch-count">
                {{ $t('room.rematchCount', { count: roomState.rematchRequests.length }) }}
              </span>
            </v-btn>
            </div>
          </Teleport>
        </template>
      </Board>
      <div class="info-container">
        <div class="room-side-tools">
          <RolesInfo
            v-if="roomState.stage === 'started'"
            :game-roles="game.settings.roles"
            :visible-roles="visibleRoles"
          />
          <HostPanel
            v-if="displayHostPanel && roomState.stage === 'started'"
            :roomState="roomState"
            :gameEnded="game.stage === 'end'"
          />
        </div>
        <CardsInfo
          v-if="roomState.stage === 'started' && game.addonsData.plotCards"
          :data="game.addonsData.plotCards.cardsState"
        />
      </div>
      <Chat v-if="!inPerson" v-model:open="chatOpen" :messages="roomState.chat" :roomUuid="roomState.roomID" :seats="chatSeats">
        <template #guidance>
          <BeginnerTips
            v-if="
              compactViewport &&
              chatOpen &&
              tipsSession.available &&
              roomState.stage === 'started' &&
              roomState.game.stage !== 'end'
            "
            :game="roomState.game"
            :ai="roomState.ai"
            :userID="userID"
            :live="stateManager.viewMode.value === 'live'"
            :spoilers-hidden="$store.state.hideSpoilers"
            embedded
          />
        </template>
        <template v-if="!roomState.ai?.beginner" #stickers>
          <StickerPicker :roomID="roomState.roomID" @hide-on-board="hideStickers = $event" />
        </template>
      </Chat>
      <VoicePanel
        v-if="!inPerson && userID && !roomState.archived && !roomState.ai?.beginner"
        :roomUuid="uuid"
        :seatIds="roomState.players.map((player) => player.id).join(',')"
        :roomStage="roomState.stage"
      >
        <template #tools><PlaygroundLauncher :turn-active="playgroundTurnActive" /></template>
      </VoicePanel>
      <div v-else-if="!inPerson" class="room-playground-dock"><PlaygroundLauncher :turn-active="playgroundTurnActive" /></div>
    </template>
    <p v-else role="status">{{ $t('mainPage.loading') }}</p>
  </div>
</template>

<script lang="ts">
import { localizedPath } from '@/router/paths';
import { i18n } from '@/plugins/i18n';
import { useRouter } from 'vue-router';
import { defineComponent, ref, computed, watch, provide, shallowRef, onMounted, onUnmounted } from 'vue';
import { createRoomSession } from '@/helpers/room-session';
import { trackRoomAcquisition } from '@/helpers/acquisition';
import Board from '@/components/view/board/Board.vue';
import type { TVisibleRole, AiSpectatorDecision, TRoles, ISocketError } from '@avalon/types';
import { socket } from '@/api/socket';
import { useStore } from '@/store';
import { GameStateManager } from '@/helpers/game-state-manager';
import RolesInfo from '@/components/view/information/RolesInfo.vue';
import CardsInfo from '@/components/view/information/CardsInfo.vue';
import AiRoomPanel from '@/components/view/panels/AiRoomPanel.vue';
import HostPanel from '@/components/view/panels/HostPanel.vue';
import RoomVote from '@/components/view/panels/RoomVote.vue';
import StickerPicker from '@/components/stickers/StickerPicker.vue';
import { roomChatKey } from '@/helpers/room-chat-context';
import { useRoomStickers } from '@/helpers/composables/useRoomStickers';
import Chat from '@/components/feedback/Chat.vue';
import { roomVoiceKey } from '@/helpers/room-voice-context';
import type { createRoomVoice } from '@/helpers/composables/useRoomVoice';
import VoicePanel from '@/components/voice/VoicePanel.vue';
import PlaygroundLauncher from '@/components/playground/PlaygroundLauncher.vue';
import { useWindowSize } from '@vueuse/core';
import BeginnerReview from '@/components/view/information/BeginnerReview.vue';
import BotRematchButton from '@/components/view/board/modules/BotRematchButton.vue';
import BeginnerTips from '@/components/view/information/BeginnerTips.vue';
import { beginnerTipsSession as tipsSession, startBeginnerTips } from '@/helpers/beginner-tips-session';
import FullscreenButton from '@/components/feedback/FullscreenButton.vue';
import { createRoomFullscreen } from '@/helpers/fullscreen';

type OrientationMode = 'auto' | 'landscape' | 'portrait';

export default defineComponent({
  name: 'Room',
  components: {
    BeginnerTips,
    BeginnerReview,
    BotRematchButton,
    Board,
    AiRoomPanel,
    RolesInfo,
    CardsInfo,
    HostPanel,
    RoomVote,
    Chat,
    StickerPicker,
    VoicePanel,
    PlaygroundLauncher,
    FullscreenButton,
  },
  props: {
    uuid: {
      required: true,
      type: String,
    },
  },
  setup(props) {
    const voiceContext = shallowRef<ReturnType<typeof createRoomVoice>>();
    provide(roomVoiceKey, voiceContext);
    const stateManager = new GameStateManager();
    const { width, height } = useWindowSize();
    const compactViewport = computed(() => width.value < 960);
    const reviewBesideChat = computed(() => width.value >= 1280);
    const alert = ref<boolean>(true);
    const errorMessage = ref<ISocketError>();
    const loadingRoom = ref(true);
    const store = useStore();
    const router = useRouter();
    const online = ref<number>();
    const userID = computed(() => store.state.profile?.id);

    const roomState = stateManager.state;
    const inPerson = computed(() => roomState.value?.options?.features?.inPerson === true);
    watch(
      () =>
        [
          roomState.value?.roomID,
          userID.value,
          roomState.value?.stage === 'started' &&
            roomState.value.ai?.beginner &&
            roomState.value.game.players.some((p) => p.id === userID.value),
        ] as const,
      ([roomID, id, available]) => startBeginnerTips(roomID || '', id || '', Boolean(available)),
      { immediate: true },
    );
    onUnmounted(() => {
      tipsSession.available = false;
    });
    const hideStickers = ref(false);
    const chatOpen = ref(false);
    const roomMenuOpen = ref(false);
    const menuNotice = ref('');
    const orientationOptions: ReadonlyArray<{ value: OrientationMode; label: string }> = [
      { value: 'auto', label: '自动' },
      { value: 'landscape', label: '横屏' },
      { value: 'portrait', label: '竖屏' },
    ];
    const orientationMode = ref<OrientationMode>('auto');
    provide(roomChatKey, { open: chatOpen, roomID: () => props.uuid });
    watch(
      () => props.uuid,
      () => {
        chatOpen.value = false;
      },
    );
    useRoomStickers(
      () => props.uuid,
      roomState,
      () => hideStickers.value,
    );
    // Read the live room so replaying history cannot hide an action that is due now.
    const playgroundTurnActive = computed(() =>
      Boolean(
        roomState.value?.stage === 'started' &&
        roomState.value.game.players.some((player) => player.id === userID.value && player.features.waitForAction),
      ),
    );
    const game = stateManager.game;
    let disposeFullscreen: (() => void) | undefined;
    onMounted(() => {
      const fullscreen = createRoomFullscreen();
      // Socket.IO sends the start command synchronously in the host's click handler.
      const onStart = (event: string, roomID: string, action?: string) => {
        if (roomID !== props.uuid || roomState.value?.stage === 'started') return;
        if (event === 'startGame' || event === 'startHumanAiRoom' || (event === 'controlAiRoom' && action === 'start'))
          fullscreen.begin();
      };
      socket.onAnyOutgoing(onStart);
      // Only the live game controls fullscreen, never the selected history frame.
      const stop = watch(
        () => {
          const room = roomState.value;
          const live = room?.stage === 'started' && room.roomID === props.uuid ? room.game : undefined;
          return [props.uuid, room?.roomID, live?.uuid, live?.stage === 'end'] as const;
        },
        ([route, roomID, gameID, ended], previous) => {
          if (previous && previous[0] !== route) fullscreen.leave();
          if (roomID === route) fullscreen.sync(gameID, ended);
        },
        { immediate: true },
      );
      disposeFullscreen = () => {
        stop();
        socket.offAnyOutgoing(onStart);
        fullscreen.leave();
      };
    });
    onUnmounted(() => disposeFullscreen?.());
    const assassinationActive = ref(false);
    const spectatorDecisions = ref<AiSpectatorDecision[]>([]);
    const spectatorRoles = ref<Record<string, TRoles>>({});
    const canJoinAi = computed(() =>
      Boolean(
        roomState.value?.leaderID === userID.value &&
        roomState.value?.ai?.status === 'ready' &&
        !roomState.value.ai.humanPlayerID,
      ),
    );
    const canRevealRoles = computed(() =>
      Boolean(
        roomState.value?.ai &&
        !roomState.value.ai.humanPlayerID &&
        roomState.value.stage === 'started' &&
        game.value.stage !== 'end' &&
        !game.value.players.some((p) => p.id === userID.value),
      ),
    );
    const rolesShown = computed(() => canRevealRoles.value && Object.keys(spectatorRoles.value).length > 0);
    watch([() => props.uuid, userID], () => {
      spectatorRoles.value = {};
    });

    const session = createRoomSession(
      socket,
      () => props.uuid,
      (stateFromBackend, source) => {
        errorMessage.value = undefined;
        trackRoomAcquisition(stateFromBackend, userID.value, source === 'update');
        stateManager.mutateRoomState({
          newRoomState: stateFromBackend,
          userID: userID.value,
          isLiveUpdate: source === 'update',
        });
      },
      (error) => {
        errorMessage.value = error;
      },
      () => {
        router.push(localizedPath('/', i18n.global.locale.value));
      },
      (messages) => {
        if (roomState.value?.roomID === props.uuid) roomState.value.chat = messages;
      },
      (game) => {
        if (roomState.value?.stage !== 'started' || roomState.value.archived) return;
        trackRoomAcquisition({ ...roomState.value, game }, userID.value, true);
        stateManager.mutateRoomState({ newGameState: game, userID: userID.value });
      },
      (loading) => {
        loadingRoom.value = loading;
      },
    );
    const initState = session.load;
    const refreshRoom = () => initState(props.uuid);
    let menuNoticeTimer: ReturnType<typeof setTimeout> | undefined;
    const showMenuNotice = (message: string) => {
      menuNotice.value = message;
      if (menuNoticeTimer) clearTimeout(menuNoticeTimer);
      menuNoticeTimer = setTimeout(() => (menuNotice.value = ''), 2200);
    };
    const copyRoomId = async () => {
      try {
        await navigator.clipboard.writeText(props.uuid);
        showMenuNotice('房间号已复制');
      } catch {
        showMenuNotice(`房间号：${props.uuid}`);
      }
    };
    const leaveRoom = () => {
      void router.push(localizedPath('/', i18n.global.locale.value));
    };
    const backToLobby = () => {
      if (process.env.VUE_APP_HALL_BASE === '/avalon/') window.location.assign('/');
      else void router.push(localizedPath('/', i18n.global.locale.value));
    };
    const setOrientationMode = (mode: OrientationMode) => {
      orientationMode.value = mode;
      roomMenuOpen.value = false;
    };
    onUnmounted(() => {
      if (menuNoticeTimer) clearTimeout(menuNoticeTimer);
    });
    onUnmounted(session.dispose);

    const handleRestart = (uuid: string, previousRoomID?: string) => {
      if (previousRoomID && previousRoomID !== props.uuid) return;
      if (userID.value && (roomState.value?.leaderID === userID.value || roomState.value?.players.some((player) => player.id === userID.value))) {
        void router.push({ name: 'room', params: { uuid } });
      } else {
        void refreshRoom();
      }
    };

    const handleOnlineCount = (counter: number) => {
      online.value = counter;
    };
    socket.on('restartGame', handleRestart);
    socket.on('roomOnlineUpdated', handleOnlineCount);
    onUnmounted(() => {
      socket.off('restartGame', handleRestart);
      socket.off('roomOnlineUpdated', handleOnlineCount);
    });

    watch(
      () => props.uuid,
      (newUUID) => {
        errorMessage.value = undefined;
        online.value = undefined;
        initState(newUUID);
      },
    );

    watch(userID, () => {
      initState(props.uuid);
    });

    void refreshRoom();

    const displayHostPanel = computed(() => {
      return !roomState.value.ai && !roomState.value.archived && roomState.value.leaderID === userID.value;
    });

    const portraitRematch = computed(() =>
      orientationMode.value !== 'landscape' && width.value <= 600 && height.value >= Math.max(600, width.value * 1.5),
    );
    const displayRestartButton = computed(() => {
      const room = roomState.value;
      return Boolean(userID.value && room?.stage === 'started' && !room.ai && !room.archived && !room.nextRoomID &&
        game.value?.stage === 'end' && (room.leaderID === userID.value || room.players.some(p => p.id === userID.value)));
    });
    const requestedRematch = computed(() => Boolean(userID.value && roomState.value?.rematchRequests?.includes(userID.value)));
    const rematchBusy = ref(false);
    let rematchTimer: ReturnType<typeof setTimeout> | undefined;
    watch(() => props.uuid, () => {
      clearTimeout(rematchTimer);
      rematchBusy.value = false;
    });
    onUnmounted(() => clearTimeout(rematchTimer));
    const restartGame = async () => {
      if (!displayRestartButton.value || rematchBusy.value || requestedRematch.value) return;
      const room = roomState.value;
      const failed = () => {
        if (props.uuid !== room.roomID) return;
        rematchBusy.value = false;
        showMenuNotice(i18n.global.t('room.connectionFailed'));
        void refreshRoom();
      };
      if (!socket.connected) return failed();
      rematchBusy.value = true;
      if (room.leaderID === userID.value) {
        rematchTimer = setTimeout(failed, 8000);
        socket.emit('restartGame', room.roomID);
        return;
      }
      try {
        const response = await socket.timeout(8000).emitWithAck('requestRematch', room.roomID);
        if (response !== true) failed();
      } catch {
        failed();
      } finally {
        if (props.uuid === room.roomID) rematchBusy.value = false;
      }
    };

    const visibleRoles = computed(() => {
      if (inPerson.value && game.value?.stage !== 'end') return [];
      if (roomState.value.stage === 'started') {
        return game.value.players.reduce<TVisibleRole[]>((acc, el) => {
          const role = rolesShown.value ? spectatorRoles.value[el.id] || el.role : el.role;
          if (!acc.includes(role)) {
            acc.push(role);
          }

          return acc;
        }, []);
      }

      return [];
    });

    const chatSeats = computed(() =>
      roomState.value?.stage === 'started' && roomState.value.game.features.displayIndex
        ? Object.fromEntries(roomState.value.game.players.map((player) => [player.id, player.index]))
        : undefined,
    );
    return {
      stateManager,
      playgroundTurnActive,
      tipsSession,
      compactViewport,
      reviewBesideChat,
      chatSeats,
      inPerson,
      spectatorRoles,
      spectatorDecisions,
      canRevealRoles,
      canJoinAi,
      rolesShown,
      hideStickers,
      chatOpen,
      roomState,
      roomMenuOpen,
      menuNotice,
      orientationOptions,
      orientationMode,
      errorMessage,
      loadingRoom,
      refreshRoom,
      displayRestartButton,
      requestedRematch,
      rematchBusy,
      portraitRematch,
      displayHostPanel,
      visibleRoles,
      alert,
      game,
      assassinationActive,
      online,
      userID,
      restartGame,
      copyRoomId,
      leaveRoom,
      backToLobby,
      setOrientationMode,
    };
  },

  beforeRouteLeave() {
    socket.emit('leaveRoom', this.$props.uuid);
  },

  beforeRouteUpdate() {
    socket.emit('leaveRoom', this.$props.uuid);
  },
});
</script>

<style lang="scss">
.room-connection-actions {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 16px;
  text-align: center;
}
.room-connection-actions h1 {
  font-size: clamp(1rem, 4vw, 1.5rem);
}
.room-reconnecting {
  position: fixed;
  z-index: 13;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 6px 12px;
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 2px 8px #0002;
  font-size: 14px;
  pointer-events: none;
}
.room-menu-dock {
  position: fixed;
  z-index: 30;
  left: max(12px, env(safe-area-inset-left));
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  gap: 8px;
  justify-items: start;
}

.room-fullscreen-control {
  position: fixed;
  z-index: 31;
  top: max(10px, env(safe-area-inset-top));
  right: max(10px, env(safe-area-inset-right));
}
.room-menu-toggle,
.room-menu-panel button {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.18);
  color: rgb(var(--v-theme-on-surface));
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 5px 18px rgba(0, 0, 0, 0.14);
}
.room-menu-toggle {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.room-menu-toggle:hover,
.room-menu-toggle:focus-visible,
.room-menu-panel button:not(:disabled):hover,
.room-menu-panel button:not(:disabled):focus-visible {
  border-color: rgb(var(--v-theme-primary));
  outline: 2px solid rgba(var(--v-theme-primary), 0.22);
  outline-offset: 2px;
}
.room-menu-panel {
  width: min(236px, calc(100vw - 80px));
  padding: 8px;
  display: grid;
  gap: 6px;
  border-radius: 14px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.22);
}
.room-menu-heading {
  padding: 6px 10px 4px;
  font-weight: 700;
  font-size: 0.9rem;
}
.room-menu-panel button {
  min-height: 38px;
  padding: 7px 10px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
}
.room-menu-panel button small {
  margin-left: auto;
  opacity: 0.6;
}
.room-menu-section {
  padding: 6px 4px 4px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.room-menu-section-title {
  padding: 2px 6px 6px;
  font-size: 0.78rem;
  opacity: 0.7;
}
.room-orientation-options {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.room-menu-panel .room-orientation-option {
  min-height: 32px;
  padding: 4px 5px;
  justify-content: center;
  border-color: rgba(var(--v-theme-on-surface), 0.14);
  box-shadow: none;
  font-size: 0.8rem;
  text-align: center;
}
.room-menu-panel .room-orientation-option.selected {
  color: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
  font-weight: 700;
}
.room-menu-panel .room-orientation-option:disabled {
  cursor: wait;
  opacity: 0.6;
}
.room-menu-info {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  color: rgba(var(--v-theme-on-surface), 0.8);
  font-size: 0.78rem;
  line-height: 1.35;
}
.room-menu-info > .material-icons {
  flex: 0 0 auto;
  font-size: 18px;
  opacity: 0.72;
}
.room-menu-info strong,
.room-menu-info small {
  display: block;
}
.room-menu-info small {
  margin-top: 2px;
  opacity: 0.68;
}
.room-menu-panel .room-menu-home {
  color: rgb(var(--v-theme-primary));
  border-color: rgba(var(--v-theme-primary), 0.3);
}
.room-menu-notice {
  position: absolute;
  left: 0;
  top: calc(100% + 8px);
  width: max-content;
  max-width: 240px;
  padding: 7px 10px;
  border-radius: 8px;
  color: rgb(var(--v-theme-on-surface));
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
  font-size: 0.8rem;
}
@media (max-width: 600px) {
  .room-menu-dock {
    top: auto;
    bottom: max(76px, calc(env(safe-area-inset-bottom) + 64px));
    transform: none;
  }
  .room-menu-panel {
    width: min(236px, calc(100vw - 72px));
  }
}
.ai-room-status {
  position: fixed;
  top: 65px;
  left: 12px;
  z-index: 12;
  max-width: 330px;
}
@media (max-width: 600px) {
  .ai-room-status {
    top: 55px;
    left: 8px;
    max-width: calc(100vw - 16px);
    font-size: 12px;
  }
}

.room > .online {
  opacity: 30%;
  font-size: large;
  position: fixed;
  top: 60px;
  right: 10px;
}

.game-stage {
  width: 500px;
  background-color: white;
  font-size: 18px;
}

.info-container {
  position: fixed;
  left: 0;
  top: 50%;
  display: flex;
  flex-direction: column;
  gap: 60px;
  transform: translateY(-50%);
}

.info-container > :not(.room-side-tools) {
  transform-origin: left center;
  transform: rotate(90deg) translateX(-50%);
  margin-left: 10px;
}

.rematch-actions {
  display: flex;
  justify-content: center;
  margin-top: 5px;
}
.rematch-actions .restart-button.v-btn {
  width: auto;
  min-width: 168px;
  min-height: 36px;
  padding-inline: 20px;
  border-radius: 22px;
  background: linear-gradient(#ffdf94, #efb750) !important;
  color: #362307 !important;
  font-weight: 800;
  font-size: 16px;
  letter-spacing: .025em;
  text-transform: none;
  box-shadow: 0 2px 0 #936222, 0 4px 12px #08192240;
}
.rematch-actions > .restart-button.v-btn:disabled:not(.v-btn--loading) {
  opacity: 1;
  background: #27435b !important;
  color: #fff4d5 !important;
  box-shadow: inset 0 0 0 1px #c2d6de;
}
.restart-button svg {
  width: 19px;
  margin-inline-end: 6px;
  stroke: currentColor;
  stroke-width: 2.4;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rematch-count {
  font-size: 12px;
  margin-inline-start: 8px;
  padding-inline-start: 8px;
  border-inline-start: 1px solid #83550880;
}
.portrait-rematch {
  position: fixed;
  z-index: 12;
  inset-inline: 0;
  top: max(88px, calc(50dvh - 55vw - 82px));
  width: fit-content;
  margin: auto;
}
.portrait-rematch .restart-button.v-btn {
  min-height: 46px;
  min-width: 200px;
}

.room {
  width: 100vw;
  height: 100dvh;
  padding-top: 0;
  box-sizing: border-box;
  overflow: clip;
}

@media (orientation: portrait) {
  .room[data-orientation='landscape'] {
    position: fixed;
    inset: 0 auto auto 100dvw;
    width: 100dvh;
    height: 100dvw;
    transform: rotate(90deg);
    transform-origin: top left;
  }
}
@media (orientation: landscape) {
  .room[data-orientation='portrait'] {
    position: fixed;
    inset: 100dvh auto auto 0;
    width: 100dvh;
    height: 100dvw;
    transform: rotate(-90deg);
    transform-origin: top left;
  }
}
.room-menu-panel {
  max-height: calc(100vmin - 110px);
  max-height: max(180px, calc(100cqh - 145px));
  overflow: auto;
}
.room {
  container-type: size;
}
.room-menu-dock {
  top: auto;
  bottom: max(76px, calc(env(safe-area-inset-bottom) + 64px));
  transform: none;
}
.room-menu-toggle {
  order: 2;
}
</style>

<style lang="scss">
.room-side-tools {
  margin-left: -8px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.room-side-tools .roles {
  writing-mode: vertical-rl;
  min-width: 44px;
  width: 44px;
  height: 88px;
  padding: 8px 0;
  border-radius: 0 6px 0 0;
}
.in-person-room .game-container {
  height: 340px;
}
.in-person-room .action-status {
  color: #f1f5ff;
  background: #30495a;
  font-size: 17px;
}
.in-person-room .action-status-mine {
  color: #13283a;
  background: #ffdc96;
}
@media (max-width: 600px) and (min-height: 581px) {
  .in-person-room .info-container {
    top: auto;
    bottom: calc(16px + env(safe-area-inset-bottom));
    transform: none;
  }
  .in-person-room .room-side-tools {
    flex-direction: row;
    margin: 0;
    width: 100vw;
    justify-content: space-between;
    pointer-events: none;
  }
  .in-person-room .room-side-tools .v-btn {
    pointer-events: auto;
    border-radius: 8px;
  }
  .in-person-room .room-side-tools .roles {
    height: 44px;
    writing-mode: horizontal-tb;
  }
}
.room-side-tools .host-trigger--game {
  border-radius: 0 0 6px 0;
  background: rgb(var(--v-theme-info));
  color: white !important;
}
@media (max-width: 600px) and (orientation: portrait) {
  .room:not(.in-person-room):not([data-orientation='landscape']) .info-container {
    top: calc(12px + env(safe-area-inset-top));
    left: 12px;
    transform: none;
  }
  .room:not(.in-person-room):not([data-orientation='landscape']) .room-side-tools {
    flex-direction: row;
    gap: 6px;
    margin: 0;
  }
  .room:not(.in-person-room):not([data-orientation='landscape']) .room-side-tools .v-btn {
    height: 44px;
    border-radius: 10px;
    writing-mode: horizontal-tb;
  }
  .room:not(.in-person-room):not([data-orientation='landscape']) .room-side-tools .roles {
    width: auto;
    padding: 0 12px;
  }
}
</style>

<style scoped>
.room-playground-dock {
  position: fixed;
  left: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 15;
  padding: 4px;
  border: 1px solid rgb(var(--v-theme-surface-border));
  border-radius: 16px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 4px 18px #0002;
}
@media (max-width: 600px) {
  .room-playground-dock {
    left: 8px;
    bottom: calc(8px + env(safe-area-inset-bottom));
  }
}
</style>
