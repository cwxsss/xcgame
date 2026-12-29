<template>
  <aside class="room-voice" :aria-label="$t('voice.title')">
    <div class="voice-dock" :class="{ 'is-connected': isConnected }">
      <button
        ref="launcher"
        class="voice-launcher"
        type="button"
        :aria-expanded="open"
        :aria-controls="panelID"
        @click="open = !open"
      >
        <VoiceIcon name="headphones" />
        <span class="voice-dock-label">{{ $t('voice.shortTitle') }}</span>
        <span
          v-if="voice.state.value.available"
          class="voice-count"
          :class="{ 'is-empty': participantCount === 0 }"
          :aria-label="`${$t('voice.participants')}: ${participantCount}`"
          aria-live="polite"
          aria-atomic="true"
        >
          <i class="voice-dot" aria-hidden="true" />{{ participantCount }}
        </span>
        <VoiceIcon :name="open ? 'chevronDown' : 'chevronUp'" class="voice-chevron" />
      </button>
      <span
        v-if="voice.status.value !== 'idle'"
        class="voice-dock-state"
        role="status"
        aria-live="polite"
      >{{ voiceDockLabel }}</span>
      <button
        v-if="isConnected"
        type="button"
        class="voice-dock-mode"
        :class="{ 'is-hold-mode': talkMode === 'pushToTalk' }"
        :aria-label="talkModeLabel"
        :title="talkModeLabel"
        @click="toggleTalkMode"
      >
        {{ talkModeLabel }}
      </button>
      <button
        v-if="isConnected"
        type="button"
        class="voice-quick-mic"
        :class="{
          'is-muted': !voice.microphoneEnabled.value,
          'is-hold-mode': talkMode === 'pushToTalk',
          'is-pressed': pushToTalkActive,
        }"
        :title="talkMode === 'pushToTalk' ? $t('voice.talkModeHold') : micLabel"
        :aria-label="talkMode === 'pushToTalk' ? $t('voice.talkModeHold') : micLabel"
        :aria-pressed="talkMode === 'pushToTalk' ? pushToTalkActive : voice.microphoneEnabled.value"
        :disabled="voice.reconnecting.value || (talkMode === 'toggle' && voice.microphonePending.value)"
        @click="talkMode === 'toggle' ? toggleMic() : undefined"
        @pointerdown="beginPushToTalk"
        @pointerup="endPushToTalk"
        @pointercancel="endPushToTalk"
        @pointerleave="endPushToTalk"
        @lostpointercapture="endPushToTalk"
        @keydown="handlePushToTalkKeyDown"
        @keyup="handlePushToTalkKeyUp"
        @blur="endPushToTalk"
        @contextmenu.prevent
      >
        <VoiceIcon :name="talkMode === 'pushToTalk' ? 'mic' : voice.microphoneEnabled.value ? 'mic' : 'micOff'" />
      </button>
      <button
        v-if="isConnected || voice.status.value === 'connecting' || voice.reconnecting.value"
        type="button"
        class="voice-dock-close"
        :aria-label="$t('voice.closeVoice')"
        :title="$t('voice.closeVoice')"
        @click="closeVoice"
      >
        <VoiceIcon name="leave" />
      </button>
      <div v-if="$slots.tools" class="voice-dock-tools"><slot name="tools" /></div>
    </div>
    <Transition name="voice-toast">
      <div v-if="voiceToast" class="voice-toast" role="status" aria-live="polite">{{ voiceToast }}</div>
    </Transition>
    <Transition name="voice-reveal">
      <section
        v-if="open"
        :id="panelID"
        ref="panel"
        class="voice-panel"
        tabindex="-1"
        :aria-label="$t('voice.title')"
        @keydown.esc.stop.prevent="closePanel"
      >
        <header class="voice-heading">
          <div class="voice-heading-copy">
            <div class="voice-title">
              <h2>{{ $t('voice.panelTitle') }}</h2>
            </div>
            <p class="voice-status" role="status"><i v-if="isConnected" class="voice-dot" />{{ connectionLabel }}</p>
            <p v-if="isConnected" class="voice-activity-status" role="status" aria-live="polite">
              <i class="voice-activity-dot" :class="{ 'is-live': voice.speaking.value }" aria-hidden="true" />
              {{ voiceActivityLabel }}
            </p>
          </div>
          <button
            type="button"
            class="voice-icon-button"
            :aria-label="$t('voice.close')"
            :title="$t('voice.close')"
            @click="closePanel"
          >
            <VoiceIcon name="close" />
          </button>
        </header>
        <div class="voice-body">
          <p v-if="voice.error.value" class="voice-error" role="alert"><VoiceIcon name="info" />{{ errorText }}</p>
          <template v-if="voice.state.value.available && voice.state.value.canJoin">
            <template v-if="isConnected">
              <button
                v-if="talkMode === 'pushToTalk'"
                type="button"
                class="voice-microphone voice-hold"
                :class="{ 'is-muted': !pushToTalkActive }"
                :aria-pressed="pushToTalkActive"
                :disabled="voice.reconnecting.value"
                @pointerdown="beginPushToTalk"
                @pointerup="endPushToTalk"
                @pointercancel="endPushToTalk"
                @lostpointercapture="endPushToTalk"
                @keydown="handlePushToTalkKeyDown"
                @keyup="handlePushToTalkKeyUp"
                @blur="endPushToTalk"
                @contextmenu.prevent
              >
                <VoiceIcon name="mic" />{{ $t(pushToTalkActive ? 'voice.releaseToMute' : 'voice.talkModeHold') }}
              </button>
              <button
                v-else
                type="button"
                class="voice-microphone"
                :class="{ 'is-muted': !voice.microphoneEnabled.value }"
                :aria-label="micLabel"
                :aria-pressed="voice.microphoneEnabled.value"
                :disabled="voice.reconnecting.value || voice.microphonePending.value"
                @click="toggleMic"
              >
                <span class="voice-microphone-icon"
                  ><VoiceIcon :name="voice.microphoneEnabled.value ? 'mic' : 'micOff'"
                /></span>
                <span class="voice-microphone-copy"
                  ><strong>{{ $t('voice.microphone') }}</strong
                  ><span>{{ $t(voice.microphoneEnabled.value ? 'voice.micOn' : 'voice.micOff') }}</span></span
                >
                <span class="voice-microphone-action">{{
                  $t(voice.microphoneEnabled.value ? 'voice.turnOff' : 'voice.turnOn')
                }}</span>
              </button>
              <div
                v-if="micHelpOpen || voice.microphoneError.value || voice.microphonePending.value"
                class="voice-mic-help"
                aria-live="polite"
                :aria-busy="voice.microphonePending.value"
              >
                <strong>{{
                  $t(
                    voice.microphonePending.value
                      ? 'voice.micWaiting'
                      : voice.microphoneError.value
                        ? 'voice.micNeedsAttention'
                        : 'voice.micPermissionTitle',
                  )
                }}</strong>
                <p>{{ micHelpText }}</p>
                <p v-if="voice.microphoneError.value === 'permission'" class="voice-hint">
                  {{ $t('voice.micSystemHelp') }}
                </p>
                <div v-if="talkMode === 'toggle'" class="voice-mic-help-actions">
                  <button
                    type="button"
                    class="voice-primary"
                    :disabled="voice.microphonePending.value"
                    @click="requestMicrophone"
                  >
                    {{
                      $t(
                        voice.microphonePending.value
                          ? 'voice.micWaiting'
                          : voice.microphoneError.value
                            ? 'voice.micRetry'
                            : 'voice.micRequest',
                      )
                    }}
                  </button>
                  <button
                    v-if="!voice.microphonePending.value && !voice.microphoneError.value"
                    type="button"
                    class="voice-icon-button voice-listen-only"
                    @click="micHelpOpen = false"
                  >
                    {{ $t('voice.micListenOnly') }}
                  </button>
                </div>
              </div>
              <div class="voice-roster-heading">
                <h3>{{ $t('voice.participants') }}</h3>
                <span>{{ voice.participants.value.length + 1 }}</span>
              </div>
              <ul class="voice-roster">
                <li class="voice-person voice-self">
                  <span class="voice-avatar">
                    <Avatar v-if="avatarID(ownUserID)" :avatarID="avatarID(ownUserID)!" alt="" />
                    <VoiceIcon v-else name="person" />
                    <VoiceStatus :status="userStatus(ownUserID)" :name="$t('voice.you')" own />
                  </span>
                  <div class="voice-person-controls">
                    <strong>{{ $t('voice.you') }}</strong>
                    <span class="voice-person-state">{{
                      $t(
                        userStatus(ownUserID) === 'selfMuted'
                          ? 'voice.statusSelfMutedOwn'
                          : `voice.status_${userStatus(ownUserID)}`,
                      )
                    }}</span>
                  </div>
                </li>
                <li
                  v-for="participant in voice.participants.value"
                  :key="participant.sessionID"
                  class="voice-person"
                  :class="{ 'is-muted': participant.muted }"
                >
                  <span class="voice-avatar">
                    <Avatar v-if="avatarID(participant.userID)" :avatarID="avatarID(participant.userID)!" alt="" />
                    <VoiceIcon v-else name="person" />
                    <VoiceStatus :status="userStatus(participant.userID)" :name="displayName(participant.userID)" />
                  </span>
                  <div class="voice-person-controls">
                    <div class="voice-person-label">
                      <strong :title="displayName(participant.userID)">{{ displayName(participant.userID) }}</strong
                      ><span>{{ participant.volume }}%</span>
                    </div>
                    <span class="voice-person-state">{{ $t(`voice.status_${userStatus(participant.userID)}`) }}</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      :value="participant.volume"
                      :disabled="participant.muted"
                      :aria-label="$t('voice.personVolume', { name: displayName(participant.userID) })"
                      @input="setUserVolume(participant.userID, $event)"
                    />
                  </div>
                  <button
                    type="button"
                    class="voice-icon-button"
                    :aria-label="`${$t(participant.muted ? 'voice.unmutePerson' : 'voice.mutePerson')}: ${displayName(participant.userID)}`"
                    :title="$t(participant.muted ? 'voice.unmutePerson' : 'voice.mutePerson')"
                    :aria-pressed="participant.muted"
                    @click="voice.setUserMuted(participant.userID, !participant.muted)"
                  >
                    <VoiceIcon :name="participant.muted ? 'volumeOff' : 'volume'" />
                  </button>
                </li>
              </ul>
              <p class="voice-hint">{{ $t(voice.participants.value.length ? 'voice.localOnly' : 'voice.noOthers') }}</p>
            </template>
            <div v-else class="voice-welcome">
              <span class="voice-welcome-icon"><VoiceIcon name="headphones" /></span>
              <p>{{ $t('voice.privacy') }}</p>
              <button
                type="button"
                class="voice-primary"
                :disabled="voice.status.value === 'connecting'"
                @click="joinVoice"
              >
                <VoiceIcon name="headphones" />{{
                  $t(
                    voice.status.value === 'connecting'
                      ? 'voice.connecting'
                      : voice.status.value === 'error'
                        ? 'voice.retry'
                        : 'voice.join',
                  )
                }}
              </button>
              <p class="voice-hint">{{ $t('voice.listenHint') }}</p>
            </div>
          </template>
          <div v-else class="voice-empty">
            <VoiceIcon name="headphones" />
            <p>
              {{ $t(!voice.state.value.available ? 'voice.unavailable' : 'voice.spectator') }}
            </p>
          </div>
          <button v-if="voice.playbackBlocked.value" type="button" class="voice-primary" @click="voice.startAudio">
            <VoiceIcon name="volume" />{{ $t('voice.resumeAudio') }}
          </button>
        </div>
        <footer v-if="isConnected" class="voice-footer">
          <label class="voice-master"
            ><span><VoiceIcon name="volume" />{{ $t('voice.masterVolume') }}</span
            ><output>{{ voice.masterVolume.value }}%</output
            ><input
              type="range"
              min="0"
              max="100"
              :value="voice.masterVolume.value"
              :aria-label="$t('voice.masterVolume')"
              @input="setMasterVolume"
          /></label>
          <button type="button" class="voice-leave" @click="closeVoice">
            <VoiceIcon name="leave" />{{ $t('voice.closeVoice') }}
          </button>
        </footer>
      </section>
    </Transition>
  </aside>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import VoiceIcon from './VoiceIcon.vue';
import VoiceStatus from './VoiceStatus.vue';
import Avatar from '@/components/user/Avatar.vue';
import { roomVoiceKey } from '@/helpers/room-voice-context';
import { useI18n } from 'vue-i18n';
import { socket } from '@/api/socket';
import { useStore } from '@/store';
import {
  canAutoEnableRoomVoiceMicrophone,
  createRoomVoice,
  isPushToTalkKey,
  shouldAutoJoinRoomVoice,
} from '@/helpers/composables/useRoomVoice';
import { loadLiveKitVoiceClient } from '@/helpers/composables/liveKitVoiceClient';

const props = defineProps<{ roomUuid: string; seatIds: string; roomStage?: 'created' | 'locked' | 'started' }>();
const store = useStore();
const { t } = useI18n();
const open = ref(false);
const launcher = ref<HTMLButtonElement>();
const panel = ref<HTMLElement>();
const panelID = computed(() => `voice-panel-${props.roomUuid}`);
const closePanel = () => {
  open.value = false;
  void nextTick(() => launcher.value?.focus());
};
watch(open, (value) => {
  if (value) void nextTick(() => panel.value?.focus());
});
const preferenceStore = (() => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
})();
const voice = createRoomVoice(
  props.roomUuid,
  {
    getVoiceState: (roomID) => socket.timeout(10000).emitWithAck('getVoiceState', roomID),
    joinVoice: (roomID) => socket.timeout(10000).emitWithAck('joinVoice', roomID),
    leaveVoice: (sessionID) => socket.timeout(10000).emitWithAck('leaveVoice', sessionID),
  },
  loadLiveKitVoiceClient,
  preferenceStore,
);
const voiceContext = inject(roomVoiceKey, undefined);
if (voiceContext) voiceContext.value = voice;
onUnmounted(() => {
  if (voiceContext?.value === voice) voiceContext.value = undefined;
});
const ownUserID = computed(() => store.state.profile?.id ?? '');
const isSeatedPlayer = computed(() =>
  Boolean(ownUserID.value && props.seatIds.split(',').filter(Boolean).includes(ownUserID.value)),
);
const shouldAutoJoin = computed(() => shouldAutoJoinRoomVoice(props.roomStage, isSeatedPlayer.value));
const autoJoinAttempted = ref(false);
const isVoiceClosed = (roomID: string) => {
  try {
    return sessionStorage.getItem('avalon.voice.closed:' + roomID) === '1';
  } catch {
    return false;
  }
};
const voiceClosed = ref(isVoiceClosed(props.roomUuid));
const pageHidden = ref(typeof document !== 'undefined' && document.hidden);
const userStatus = (id: string) => voice.userStatus(id, ownUserID.value);
const isConnected = computed(() => voice.status.value === 'connected');
const participantCount = computed(() =>
  isConnected.value ? voice.participants.value.length + 1 : (voice.state.value.participantCount ?? 0),
);
const remoteSpeakingCount = computed(() => voice.participants.value.filter((participant) => participant.speaking).length);
const voiceActivityLabel = computed(() => {
  if (voice.reconnecting.value) return t('voice.statusReconnecting');
  if (voice.microphonePending.value) return t('voice.micWaiting');
  if (voice.speaking.value) return t('voice.statusSpeakingYou');
  if (remoteSpeakingCount.value > 0)
    return t('voice.statusRemoteSpeaking', { count: remoteSpeakingCount.value });
  if (voice.microphoneEnabled.value) return t('voice.statusMicOn');
  return t('voice.statusListening');
});
const voiceDockLabel = computed(() => {
  if (voice.reconnecting.value) return t('voice.statusReconnecting');
  if (voice.status.value === 'connecting') return t('voice.connecting');
  if (!isConnected.value) return t('voice.notConnected');
  return voiceActivityLabel.value;
});
const micLabel = computed(() => t(voice.microphoneEnabled.value ? 'voice.disableMic' : 'voice.enableMic'));
type VoiceTalkMode = 'toggle' | 'pushToTalk';
const talkModePreferenceKey = 'avalon.voice.talk-mode.v1';
const talkMode = ref<VoiceTalkMode>(
  preferenceStore?.getItem(talkModePreferenceKey) === 'pushToTalk' ? 'pushToTalk' : 'toggle',
);
const talkModeLabel = computed(() =>
  t(talkMode.value === 'pushToTalk' ? 'voice.talkModeDisableHold' : 'voice.talkModeEnableHold'),
);
const micHelpOpen = ref(false);
const autoMicrophonePending = ref(false);
const microphoneWasEnabled = ref(false);
const micHelpText = computed(() => {
  const failure = voice.microphoneError.value;
  return t(
    failure === 'permission'
      ? 'voice.micPermissionHelp'
      : failure === 'missing'
        ? 'voice.micMissingHelp'
        : failure === 'busy'
          ? 'voice.micBusyHelp'
          : failure
            ? 'voice.micFailedHelp'
            : 'voice.micPermissionIntro',
  );
});
const requestMicrophone = async () => {
  await voice.setMicrophoneEnabled(true);
  if (voice.microphoneEnabled.value) {
    microphoneWasEnabled.value = true;
    micHelpOpen.value = false;
  }
};
const joinVoice = async () => {
  voiceClosed.value = false;
  try {
    sessionStorage.removeItem('avalon.voice.closed:' + props.roomUuid);
  } catch {}
  autoJoinAttempted.value = true;
  await voice.join();
};
const closeVoice = () => {
  voiceClosed.value = true;
  try {
    sessionStorage.setItem('avalon.voice.closed:' + props.roomUuid, '1');
  } catch {}
  endPushToTalk();
  void voice.leave();
  open.value = false;
  showVoiceToast(t('voice.closed'));
};
const toggleMic = () => {
  if (voice.microphoneEnabled.value) {
    void voice.setMicrophoneEnabled(false);
  } else if (!microphoneWasEnabled.value || voice.microphoneError.value) {
    open.value = true;
    micHelpOpen.value = true;
  } else {
    void requestMicrophone();
  }
};
let pushToTalkPointerID: number | undefined;
let pushToTalkStartedMic = false;
const pushToTalkActive = ref(false);
const endPushToTalk = (event?: Event) => {
  const pointerID = event && 'pointerId' in event ? (event as PointerEvent).pointerId : undefined;
  if (pointerID !== undefined && pushToTalkPointerID !== undefined && pointerID !== pushToTalkPointerID) return;
  if (event?.currentTarget instanceof HTMLElement && pointerID !== undefined && pushToTalkPointerID === pointerID) {
    if (event.currentTarget.hasPointerCapture(pointerID)) event.currentTarget.releasePointerCapture(pointerID);
  }
  pushToTalkPointerID = undefined;
  if (!pushToTalkActive.value) return;
  pushToTalkActive.value = false;
  const shouldStopMicrophone = pushToTalkStartedMic;
  pushToTalkStartedMic = false;
  if (shouldStopMicrophone) void voice.setMicrophoneEnabled(false);
};
const beginPushToTalk = (event?: PointerEvent) => {
  if (talkMode.value !== 'pushToTalk' || !isConnected.value || voice.reconnecting.value || voice.microphonePending.value) return;
  if (event && !event.isPrimary) return;
  if (event && event.currentTarget instanceof HTMLElement) {
    pushToTalkPointerID = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  if (pushToTalkActive.value) return;
  pushToTalkActive.value = true;
  pushToTalkStartedMic = !voice.microphoneEnabled.value;
  if (!pushToTalkStartedMic) return;
  void voice.setMicrophoneEnabled(true).then(() => {
    if (voice.microphoneEnabled.value) microphoneWasEnabled.value = true;
    if (!pushToTalkActive.value && voice.microphoneEnabled.value) void voice.setMicrophoneEnabled(false);
  });
};
const handlePushToTalkKeyDown = (event: KeyboardEvent) => {
  if (talkMode.value !== 'pushToTalk' || !isPushToTalkKey(event)) return;
  event.preventDefault();
  if (event.repeat || pushToTalkActive.value) return;
  beginPushToTalk();
};
const handlePushToTalkKeyUp = (event: KeyboardEvent) => {
  if (talkMode.value !== 'pushToTalk' || !isPushToTalkKey(event)) return;
  event.preventDefault();
  endPushToTalk();
};
const toggleTalkMode = () => {
  const nextMode: VoiceTalkMode = talkMode.value === 'pushToTalk' ? 'toggle' : 'pushToTalk';
  if (nextMode === 'toggle') endPushToTalk();
  if (nextMode === 'pushToTalk' && (voice.microphoneEnabled.value || voice.microphonePending.value))
    void voice.setMicrophoneEnabled(false);
  talkMode.value = nextMode;
  try {
    preferenceStore?.setItem(talkModePreferenceKey, nextMode);
  } catch {
    /* voice mode persistence is optional */
  }
};
watch(voice.reconnecting, (reconnecting) => {
  if (reconnecting) endPushToTalk();
});
watch(voice.microphoneError, (failure) => {
  if (failure) {
    if (autoMicrophonePending.value) showVoiceToast(t('voice.micNeedsAttention'));
    else {
      open.value = true;
      micHelpOpen.value = true;
    }
  }
});
const voiceToast = ref('');
let voiceToastTimer: ReturnType<typeof setTimeout> | undefined;
const showVoiceToast = (message: string) => {
  voiceToast.value = message;
  clearTimeout(voiceToastTimer);
  voiceToastTimer = setTimeout(() => {
    voiceToast.value = '';
    voiceToastTimer = undefined;
  }, 3000);
};
const hadVoiceConnection = ref(false);
watch(isConnected, (connected) => {
  if (!connected) micHelpOpen.value = false;
  if (!connected) {
    endPushToTalk();
    if (hadVoiceConnection.value && !voiceClosed.value) showVoiceToast(t('voice.left'));
    return;
  }
  hadVoiceConnection.value = true;
  showVoiceToast(t('voice.joined'));
});
const connectionLabel = computed(() => {
  if (!voice.state.value.available) return t('voice.unavailable');
  if (voice.reconnecting.value) return t('voice.statusReconnecting');
  if (isConnected.value) return t('voice.connected');
  if (voice.status.value === 'connecting') return t('voice.connecting');
  return t('voice.notConnected');
});
const errorText = computed(() => {
  const code = voice.error.value;
  if (code === 'disconnected') return t('voice.disconnected');
  if (code === 'forbidden') return t('voice.forbidden');
  if (code === 'unavailable') return t('voice.unavailable');
  if (code === 'rateLimited') return t('voice.rateLimited');
  return t('voice.failed');
});
const displayName = (userID: string) => {
  const user = store.state.users[userID];
  return user?.status === 'ready' ? user.profile.name : userID.slice(0, 8);
};
const avatarID = (userID: string) => {
  if (userID === ownUserID.value) return store.state.profile?.avatar;
  const user = store.state.users[userID];
  return user?.status === 'ready' ? user.profile.avatar : undefined;
};
const setMasterVolume = (event: Event) => voice.setMasterVolume(Number((event.target as HTMLInputElement).value));
const setUserVolume = (userID: string, event: Event) =>
  voice.setUserVolume(userID, Number((event.target as HTMLInputElement).value));
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let lastRefresh = 0;
const refresh = () => {
  lastRefresh = Date.now();
  void voice.refresh();
};
const scheduleRefresh = () => {
  if (refreshTimer) return;
  refreshTimer = setTimeout(
    () => {
      refreshTimer = undefined;
      refresh();
    },
    Math.max(0, 2000 - (Date.now() - lastRefresh)),
  );
};
const stateChanged = (roomID: string) => {
  if (roomID === props.roomUuid) scheduleRefresh();
};
const revoked = (sessionID: string) => void voice.revoke(sessionID);
const disconnected = () => voice.disconnected();
const connected = () => scheduleRefresh();
const handleWindowBlur = () => endPushToTalk();
const handlePointerCancel = () => endPushToTalk();
const handleVisibilityChange = () => {
  pageHidden.value = document.visibilityState === 'hidden';
  if (pageHidden.value) endPushToTalk();
};
const handlePageHide = () => {
  pageHidden.value = true;
  endPushToTalk();
};
watch(
  () => props.roomUuid,
  (roomID) => {
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    lastRefresh = Date.now();
    autoJoinAttempted.value = false;
    voiceClosed.value = isVoiceClosed(roomID);
    void voice.setRoom(roomID);
  },
  { flush: 'sync' },
);
watch(() => props.seatIds, scheduleRefresh);
watch(isSeatedPlayer, (seated, wasSeated) => {
  if (wasSeated && !seated) {
    endPushToTalk();
    void voice.leave();
    autoJoinAttempted.value = false;
  }
});

// Use the same server permission check as the manual join button. Do not
// repeat the microphone request on every roster update or reconnect.
watch(
  [shouldAutoJoin, pageHidden, () => voice.state.value.available, () => voice.state.value.canJoin, () => props.roomUuid],
  async ([eligible, hidden, available, canJoin], _, onCleanup) => {
    if (!eligible || hidden || !available || !canJoin || voiceClosed.value || autoJoinAttempted.value) return;
    if (voice.status.value === 'connecting' || isConnected.value) return;
    let current = true;
    onCleanup(() => {
      current = false;
      if (autoMicrophonePending.value) void voice.setMicrophoneEnabled(false);
    });
    autoJoinAttempted.value = true;
    await voice.join();
    if (!current) return;
    if (!isConnected.value) {
      autoJoinAttempted.value = false;
      return;
    }
    if (!canAutoEnableRoomVoiceMicrophone({
      eligible: shouldAutoJoin.value,
      connected: isConnected.value,
      hidden: pageHidden.value,
      closed: voiceClosed.value,
      mode: talkMode.value,
    })) return;
    autoMicrophonePending.value = true;
    await requestMicrophone();
    autoMicrophonePending.value = false;
  },
);
watch(
  () => voice.participants.value.map((participant) => participant.userID).join(','),
  () => {
    for (const participant of voice.participants.value)
      void store.dispatch('getUserPublicProfile', { uuid: participant.userID });
  },
);
onMounted(() => {
  socket.on('voiceStateChanged', stateChanged);
  socket.on('voiceRevoked', revoked);
  socket.on('disconnect', disconnected);
  socket.on('connect', connected);
  window.addEventListener('blur', handleWindowBlur);
  window.addEventListener('pointercancel', handlePointerCancel, true);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  refresh();
});
onUnmounted(() => {
  socket.off('voiceStateChanged', stateChanged);
  socket.off('voiceRevoked', revoked);
  socket.off('disconnect', disconnected);
  socket.off('connect', connected);
  window.removeEventListener('blur', handleWindowBlur);
  window.removeEventListener('pointercancel', handlePointerCancel, true);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('pagehide', handlePageHide);
  endPushToTalk();
  clearTimeout(voiceToastTimer);
  clearTimeout(refreshTimer);
  voice.dispose();
});
</script>

<style scoped lang="scss">
.voice-mic-help {
  margin-top: 12px;
  padding: 14px;
  border: 1px solid rgba(var(--v-theme-primary), 0.3);
  border-radius: 12px;
  background: rgba(var(--v-theme-primary), 0.06);
  font-size: 13px;
  line-height: 1.5;
  p {
    margin: 8px 0 12px;
  }
}
.voice-mic-help-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.voice-listen-only {
  width: auto !important;
  padding: 0 10px;
  font-size: 12px;
}

.room-voice {
  position: fixed;
  left: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 15;
  color: rgb(var(--v-theme-text-primary));
  text-align: left;
  font-size: 14px;
  line-height: 1.45;
}
.room-voice button {
  cursor: pointer;
  transition:
    background-color 140ms ease,
    box-shadow 140ms ease;
}
.room-voice svg {
  flex-shrink: 0;
}
.voice-dock {
  display: flex;
  align-items: center;
  background: rgb(var(--v-theme-inset));
  border: 1px solid rgba(var(--v-theme-text-primary), 0.14);
  border-radius: 16px;
  box-shadow: 0 4px 18px #0002;
  padding: 4px;
}
.voice-dock-mode {
  display: grid;
  place-items: center;
  min-width: 42px;
  height: 44px;
  padding: 0 7px;
  border-radius: 12px;
  color: rgb(var(--v-theme-text-primary));
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.voice-dock-mode:hover,
.voice-dock-mode.is-hold-mode {
  background: rgba(var(--v-theme-primary), 0.12);
}
.voice-dock-tools {
  margin-inline-start: 4px;
  padding-inline-start: 4px;
  border-inline-start: 1px solid rgba(var(--v-theme-text-primary), 0.12);
}
.voice-launcher {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: 12px;
}
.voice-dock-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
}
.voice-dock-state {
  max-width: 148px;
  overflow: hidden;
  color: rgba(var(--v-theme-text-primary), 0.72);
  font-size: 11px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.voice-count {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  min-width: 32px;
  justify-content: center;
  padding: 2px 7px;
  border-radius: 10px;
  background: rgba(var(--v-theme-success), 0.12);
}
.voice-count.is-empty {
  background: rgba(var(--v-theme-text-primary), 0.06);
}
.voice-count.is-empty .voice-dot {
  background: rgba(var(--v-theme-text-primary), 0.4);
}
.voice-dot {
  display: inline-block;
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  background: rgb(var(--v-theme-success));
  border-radius: 50%;
}
.voice-chevron {
  width: 16px;
  height: 16px;
}
.voice-hold,
.voice-quick-mic {
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.voice-quick-mic {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(var(--v-theme-success), 0.12);
}
.voice-quick-mic.is-muted {
  background: rgba(var(--v-theme-text-primary), 0.09);
}
.voice-quick-mic.is-hold-mode {
  background: rgba(var(--v-theme-primary), 0.12);
}
.voice-quick-mic.is-hold-mode.is-pressed {
  background: rgb(var(--v-theme-primary));
  color: white;
  transform: scale(0.94);
}
.voice-dock-close {
  display: grid;
  place-items: center;
  width: 40px;
  height: 44px;
  margin-inline-start: 2px;
  border-radius: 12px;
  color: rgba(var(--v-theme-text-primary), 0.72);
}
.voice-dock-close:hover {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
}
.voice-toast {
  position: absolute;
  left: 0;
  bottom: 58px;
  max-width: min(300px, calc(100vw - 32px));
  padding: 9px 13px;
  border: 1px solid rgba(var(--v-theme-text-primary), 0.14);
  border-radius: 10px;
  background: rgb(var(--v-theme-inset));
  box-shadow: 0 8px 24px #0003;
  font-size: 13px;
  white-space: nowrap;
}
.voice-panel {
  position: absolute;
  bottom: 64px;
  left: 0;
  width: min(384px, calc(100vw - 32px));
  max-height: min(76dvh, 680px);
  display: flex;
  flex-direction: column;
  background: rgb(var(--v-theme-inset));
  border: 1px solid rgba(var(--v-theme-text-primary), 0.16);
  border-radius: 20px;
  box-shadow: 0 16px 56px #0003;
  overflow: hidden;
  outline: none;
}
.voice-heading {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 16px 12px 14px 20px;
}
.voice-heading-copy {
  flex: 1;
  min-width: 0;
}
.voice-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.voice-title h2 {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  margin: 0;
}
.voice-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  margin: 5px 0 0;
}
.voice-activity-status {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 17px;
  margin: 3px 0 0;
  color: rgba(var(--v-theme-text-primary), 0.72);
  font-size: 11px;
}
.voice-activity-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(var(--v-theme-text-primary), 0.35);
}
.voice-activity-dot.is-live {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 0 4px rgba(var(--v-theme-success), 0.16);
}
.voice-icon-button {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 12px;
}
.voice-icon-button:hover,
.voice-launcher:hover,
.voice-leave:hover {
  background: rgba(var(--v-theme-text-primary), 0.08);
}
.voice-body {
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
  padding: 0 20px 16px;
}
.voice-microphone {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 12px;
  padding: 12px;
  min-height: 76px;
  border: 1px solid rgba(var(--v-theme-success), 0.55);
  border-radius: 14px;
  background: rgba(var(--v-theme-success), 0.09);
  text-align: left;
}
.voice-microphone.is-muted {
  background: rgba(var(--v-theme-text-primary), 0.045);
  border-color: rgba(var(--v-theme-text-primary), 0.18);
}
.voice-microphone:hover {
  box-shadow: inset 0 0 0 1px currentColor;
}
.voice-microphone-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  background: rgb(var(--v-theme-inset));
}
.voice-microphone-copy {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.voice-microphone-copy strong {
  font-size: 14px;
}
.voice-microphone-copy > span {
  font-size: 12px;
}
.voice-microphone-action {
  font-size: 12px;
  font-weight: 650;
}
.voice-roster-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22px;
  margin-bottom: 8px;
}
.voice-roster-heading h3 {
  font-size: 12px;
  font-weight: 650;
  margin: 0;
  text-transform: uppercase;
  letter-spacing: 0.065em;
}
.voice-roster-heading > span {
  font-size: 12px;
  padding: 1px 7px;
  background: rgba(var(--v-theme-text-primary), 0.07);
  border-radius: 6px;
}
.voice-roster {
  list-style: none;
  padding: 0;
  margin: 0;
}
.voice-person {
  display: flex;
  gap: 10px;
  align-items: center;
  min-height: 72px;
  padding: 8px 0;
  border-top: 1px solid rgba(var(--v-theme-text-primary), 0.1);
}
.voice-person:first-child {
  border: 0;
}
.voice-self {
  min-height: 44px;
}
.voice-avatar {
  position: relative;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-right: 4px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(var(--v-theme-text-primary), 0.08);
  font-size: 13px;
  font-weight: 700;
}
.voice-avatar > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}
.voice-avatar > svg {
  width: 18px;
}
.voice-avatar :deep(.voice-status-anchor) {
  position: absolute;
  right: -5px;
  bottom: -3px;
}
.voice-avatar :deep(.voice-status-mark) {
  width: 22px;
  height: 22px;
  flex-basis: 22px;
}
.voice-avatar :deep(.voice-status-mark svg) {
  width: 14px;
  height: 14px;
}
.voice-person-name {
  flex: 1;
  font-weight: 600;
}
.voice-person-controls {
  flex: 1;
  min-width: 0;
}
.voice-person-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.voice-person-label strong {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.voice-person-label > span {
  font-size: 12px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.voice-person.is-muted .voice-avatar {
  opacity: 0.55;
}
.voice-person.is-muted .voice-icon-button {
  background: rgba(var(--v-theme-text-primary), 0.1);
}
.room-voice input[type='range'] {
  width: 100%;
  display: block;
  min-width: 0;
  height: 32px;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
}
.voice-hint {
  font-size: 12px;
  line-height: 1.5;
  margin: 10px 0 0;
}
.voice-footer {
  flex-shrink: 0;
  border-top: 1px solid rgba(var(--v-theme-text-primary), 0.12);
  padding: 16px 20px 8px;
}
.voice-master {
  display: grid;
  grid-template-columns: 1fr auto;
  column-gap: 12px;
  align-items: center;
  font-size: 13px;
}
.voice-master > span {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}
.voice-master svg {
  width: 18px;
}
.voice-master output {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.voice-master input {
  grid-column: 1 / -1;
}
.voice-leave {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  border-radius: 10px;
  font-size: 13px;
  margin-top: 6px;
}
.voice-leave svg {
  width: 18px;
}
.voice-primary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 48px;
  padding: 10px 16px;
  width: 100%;
  border-radius: 12px;
  background: rgb(var(--v-theme-primary));
  color: white;
  font-size: 14px;
  font-weight: 650;
}
.voice-primary:hover {
  filter: brightness(0.93);
}
.voice-welcome,
.voice-empty {
  display: grid;
  justify-items: center;
  gap: 16px;
  padding: 20px 0 8px;
  text-align: center;
}
.voice-welcome p,
.voice-empty p {
  margin: 0;
}
.voice-welcome-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  background: rgba(var(--v-theme-primary), 0.09);
  border-radius: 20px;
}
.voice-welcome-icon svg {
  width: 30px;
  height: 30px;
}
.voice-empty > svg {
  width: 32px;
  height: 32px;
}
.voice-error {
  display: flex;
  gap: 8px;
  padding: 12px;
  border: 1px solid rgba(var(--v-theme-error), 0.5);
  border-radius: 10px;
  margin: 0 0 12px;
}
.room-voice button:focus-visible,
.room-voice input:focus-visible {
  outline: 3px solid rgb(var(--v-theme-primary));
  outline-offset: 3px;
}
.room-voice button:disabled,
.room-voice input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.voice-reveal-enter-active,
.voice-reveal-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.voice-reveal-enter-from,
.voice-reveal-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
.voice-toast-enter-active,
.voice-toast-leave-active {
  transition:
    opacity 140ms ease,
    transform 140ms ease;
}
.voice-toast-enter-from,
.voice-toast-leave-to {
  opacity: 0;
  transform: translateY(5px);
}
@media (max-width: 600px) {
  .room-voice {
    left: 8px;
    bottom: calc(8px + env(safe-area-inset-bottom));
  }
  .voice-launcher {
    gap: 6px;
    padding: 0 8px;
  }
  .voice-dock-mode {
    min-width: 38px;
    padding: 0 5px;
  }
  .voice-dock-label {
    font-size: 13px;
  }
  .voice-dock-state {
    position: absolute;
    bottom: calc(100% + 5px);
    left: 0;
    max-width: min(180px, calc(100vw - 20px));
    padding: 5px 8px;
    border-radius: 7px;
    background: rgb(var(--v-theme-inset));
    box-shadow: 0 2px 8px #0002;
    white-space: normal;
    pointer-events: none;
  }
  .voice-chevron {
    display: none;
  }
  .voice-panel {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(72px + env(safe-area-inset-bottom));
    width: auto;
    max-height: calc(100dvh - 148px - env(safe-area-inset-bottom));
    border-radius: 20px;
  }
  .voice-heading {
    padding-left: 16px;
  }
  .voice-body,
  .voice-footer {
    padding-left: 16px;
    padding-right: 16px;
  }
}
@media (max-width: 380px) {
  .voice-dock.is-connected .voice-dock-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
@media (max-height: 500px) {
  .voice-panel {
    max-height: calc(100dvh - 88px - env(safe-area-inset-bottom));
    overflow-y: auto;
  }
  .voice-body {
    overflow: visible;
    flex-shrink: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .room-voice *,
  .voice-reveal-enter-active,
  .voice-reveal-leave-active {
    transition: none !important;
  }
}
</style>

<style scoped>
.voice-person-state {
  display: block;
  font-size: 11px;
  line-height: 1.4;
  margin-top: 2px;
  color: rgb(var(--v-theme-text-primary));
  opacity: 0.8;
}
</style>
