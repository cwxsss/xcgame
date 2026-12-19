<template>
  <div class="game-container">
    <div class="history-actions mb-4 d-flex flex-column justify-end">
      <div
        class="d-flex flex-column align-center justify-end"
        v-if="
          (!gameState.features.hiddenHistory && gameState.history.length) ||
          gameState.stage === 'end' ||
          stateManager.viewMode.value === 'history'
        "
      >
        <Spoiler :size="{ width: '250px', height: '40px' }">
          <div class="mb-1" v-if="stateManager.viewMode.value === 'live'">
            <History
              :history="gameState.history"
              :game-ended="gameState.stage === 'end'"
              :players="gameState.players"
              :display-index="gameState.features.displayIndex"
            />
            <v-btn
              @click="() => stateManager.toggleViewMode()"
              class="action-icon"
              density="comfortable"
              icon="pause_circle_outline"
              variant="plain"
              color="white"
            ></v-btn>
          </div>
          <template v-else>
            <div class="d-flex align-center justify-center w-100">
              <div class="history-text left-text text-grey">{{ historyTextArray[0] }}</div>
              <div class="history-text">{{ historyTextArray[1] }}</div>
              <div class="history-text right-text text-grey">{{ historyTextArray[2] }}</div>
            </div>
            <div class="d-flex flex-row justify-center align-center">
              <v-btn
                @click="stateManager.moveToPrevStage()"
                :disabled="roomState.pointer === 0"
                class="action-icon navigate-icon"
                density="comfortable"
                icon="navigate_before"
                size="large"
                variant="text"
                color="yellow"
              ></v-btn>
              <div class="history-hint">{{ $t('game.historyMode') }}</div>
              <v-btn
                @click="stateManager.moveToNextStage()"
                :disabled="roomState.pointer === roomState.gameStates.length - 1"
                class="action-icon navigate-icon"
                density="comfortable"
                icon="navigate_next"
                size="large"
                variant="text"
                color="yellow"
              ></v-btn>
              <v-btn
                @click="() => stateManager.toggleViewMode()"
                class="action-icon"
                density="comfortable"
                icon="play_circle_outline"
                variant="plain"
                color="white"
              ></v-btn>
            </div>
          </template>
        </Spoiler>
      </div>
    </div>
    <div class="d-flex flex-row mb-4">
      <Mission
        v-for="(mission, index) in displayMissions"
        :key="index"
        :mission="mission"
        :index="index"
        :conceal-result="pendingMission === index"
      />
    </div>
    <div class="vote-stage mb-4">{{ $t('game.voteStage') }}: {{ gameState.vote + 1 }} / 5</div>
    <div
      class="button-panel actions-or-info mb-4 d-flex flex-column align-center"
      :class="{ 'trapper-action': gameState.stage === 'discardMissionCard' }"
    >
        <div
          v-if="actionStatus"
          class="action-status"
          data-testid="action-status"
          :class="{ 'action-status-mine': actionStatus.isMine }"
          role="status"
          aria-live="polite"
        >
          <span class="material-icons action-status-icon" aria-hidden="true">
            {{ actionStatus.isMine ? 'touch_app' : 'hourglass_top' }}
          </span>
          <span class="action-status-text">{{ actionStatus.text }}</span>
          <span v-if="actionStatus.waiting > 1" class="action-status-count">
            {{ $t('game.actionWaitingCount', { count: actionStatus.waiting }) }}
          </span>
        </div>
      <PlotCardsPanel v-if="!visibleHistory" :data="gameState.addonsData.plotCards?.activeCards" :game="gameState" />
      <template v-if="inGamePanel && !visibleHistory && stateManager.viewMode.value === 'live'">
        <Teleport v-if="gameState.features.inPerson" to="body">
          <div class="in-person-actions">
            <InGamePanel :game="gameState" />
          </div>
        </Teleport>
        <InGamePanel v-else :game="gameState" :team-discussion-pending="roomState.ai?.discussionPending" />
      </template>
      <div
        class="d-flex flex-row align-center justify-center"
        v-if="visibleHistory?.type === 'mission' && !missionAnimationActive"
      >
        <template v-for="i in visibleHistory.settings.players - (visibleHistory.excludedPlayerID ? 1 : 0)">
          <div
            v-if="visibleHistory.fails !== undefined"
            class="mission-result-element"
            :class="'icon-loyalty-' + (i <= visibleHistory.fails ? 'evil' : 'good')"
          ></div>
          <div v-else class="mission-result-element icon-witch-hidden" :class="computedStyles()"></div>
        </template>
      </div>
      <div class="vote-container" v-if="visibleHistory?.type === 'vote' && visibleHistory.anonymous">
        <template v-for="i in gameState.players.length">
          <i class="material-icons icon-result" :class="i <= visibleHistory.votes.approve ? 'check' : 'close'"></i>
        </template>
      </div>
      <DiscardMissionCard
        v-if="visibleHistory?.type === 'discardMissionCard'"
        :data="visibleHistory"
        :player-names="playerNames"
      />
      <p v-if="!inGamePanel && !visibleHistory && gameState.stage === 'discardMissionCard'" role="status">
        {{ $t('trapper.waiting') }}
      </p>
      <LancelotsView v-if="visibleHistory?.type === 'switchLancelots'" :data="visibleHistory"></LancelotsView>
      <div v-if="gameState.result && stateManager.viewMode.value === 'live'" class="game-result">
        <div v-if="gameState.result.winner">
          {{ $t('game.winner') }}:
          <span :class="gameState.result.winner === 'evil' ? 'text-error' : 'text-info'" class="winner-text"
            ><b>{{ $t('game.' + gameState.result.winner) }}</b></span
          >
        </div>
        <div v-else>{{ $t('game.gameIsEnded') }}.</div>
        <div>
          {{ endReason }}
        </div>
      </div>
      <slot name="restart"></slot>
    </div>
    <div class="meta-info font-weight-bold d-flex justify-space-between">
      <div>
        <span>{{
          $t('game.stage') + ': ' + $t(gameState.stage === 'discardMissionCard' ? 'trapper.name' : 'game.' + stageText)
        }}</span>
      </div>
      <div>
        <span class="text-info">{{ gameState.settings.players.good }}</span> vs
        <span class="text-error">{{ gameState.settings.players.evil }}</span>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { useUserProfile } from '@/helpers/composables/useUserProfile';
import { gameStageLabel } from '@/helpers/game-stage-label';
import last from 'lodash/last';
import { useI18n } from 'vue-i18n';
import type { THistoryResults } from '@avalon/types';
import { defineComponent, PropType, computed, inject } from 'vue';
import Mission from '@/components/view/board/game/modules/Mission.vue';
import DiscardMissionCard from '@/components/view/information/history/DiscardMissionCard.vue';
import History from '@/components/view/information/History.vue';
import InGamePanel from '@/components/view/panels/InGamePanel.vue';
import Spoiler from '@/components/feedback/Spoiler.vue';
import { gameStateKey, stateManagerKey } from '@/helpers/game-state-manager';
import LancelotsView from '@/components/view/board/game/modules/LancelotsView.vue';
import PlotCardsPanel from '@/components/view/board/game/modules/PlotCardsPanel.vue';
import { computedStyles } from '@/helpers/styles';
import { socket } from '@/api/socket';
import { useStore } from '@/store';

export default defineComponent({
  name: 'Game',
  components: {
    Mission,
    History,
    DiscardMissionCard,
    InGamePanel,
    Spoiler,
    LancelotsView,
    PlotCardsPanel,
  },
  props: {
    missionAnimationActive: Boolean,
    pendingMission: Number,
    inGamePanel: {
      required: true,
      type: Boolean,
    },
    visibleHistory: {
      type: Object as PropType<THistoryResults>,
    },
  },
  setup(props) {
    const { t } = useI18n();
    const gameState = inject(gameStateKey)!;
    const stateManager = inject(stateManagerKey)!;
    const store = useStore();
    const roomState = stateManager.startedRoomState;
    const names = gameState.value.players.map((player) => [player.id, useUserProfile(player.id).userName] as const);
    const playerNames = computed(() => Object.fromEntries(names.map(([id, name]) => [id, name.value])));

    // The replay snapshot advances after the history timer, so land the public
    // result on its token without advancing any other part of the game.
    const displayMissions = computed(() =>
      gameState.value.missionState.map((mission, index) => {
        const event = props.visibleHistory;
        return props.missionAnimationActive &&
          props.pendingMission === undefined &&
          event?.type === 'mission' &&
          event.index === index
          ? {
              ...mission,
              hidden: event.hidden,
              result: event.hidden ? undefined : event.result,
              fails: event.hidden ? undefined : event.fails,
            }
          : mission;
      }),
    );

    const endReason = computed(() => {
      if (gameState.value.result) {
        return t('endReason.' + gameState.value.result.reason);
      }
    });

    const historyTextArray = computed(() => {
      const roomState = stateManager.startedRoomState;

      function calculateTextFromPointer(pointer: number): string | undefined {
        if (pointer > roomState.value.gameStates.length - 1 || pointer < 0) {
          return;
        }

        if (pointer === roomState.value.gameStates.length - 1) {
          return t('history.live');
        }

        const lastElement = last(roomState.value.gameStates[pointer].history)!;

        return lastElement.type === 'discardMissionCard' ? t('trapper.name') : t(`history.${lastElement.type}`);
      }

      return [
        calculateTextFromPointer(roomState.value.pointer - 1),
        calculateTextFromPointer(roomState.value.pointer),
        calculateTextFromPointer(roomState.value.pointer + 1),
      ];
    });

    const stageText = computed(() => {
      return gameStageLabel(gameState.value.stage);
    });

    const actionStatus = computed(() => {
      if (
        stateManager.viewMode.value !== 'live' ||
        gameState.value.stage === 'end' ||
        props.visibleHistory
      ) {
        return undefined;
      }

      const ownPlayer = gameState.value.players.find((player) => player.id === store.state.profile?.id);
      const isMine = ownPlayer?.features.waitForAction === true;
      const waiting = gameState.value.players.filter((player) => player.features.waitForAction === true).length;
      const key = isMine ? `game.actionMine.${gameState.value.stage}` : `game.actionOther.${gameState.value.stage}`;
      const translated = t(key);
      const text = translated === key
        ? t(isMine ? 'game.actionMine.default' : 'game.actionOther.default')
        : translated;

      return { isMine, text, waiting };
    });

    return {
      gameState,
      playerNames,
      displayMissions,
      stateManager,
      endReason,
      stageText,
      roomState,
      historyTextArray,
      computedStyles,
      actionStatus,
    };
  },
});
</script>

<style scoped lang="scss">


.in-person-actions {
  position: fixed;
  z-index: 12;
  bottom: calc(78px + env(safe-area-inset-bottom));
  inset-inline: 0;
  margin: auto;
  width: fit-content;
  max-width: calc(100vw - 20px);
  max-height: 112px;
  overflow: auto;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.in-person-actions :deep(.v-btn) {
  min-width: 96px;
  min-height: 44px;
  margin: 0 !important;
}
@media (min-width: 1000px), (max-height: 580px) {
  .in-person-actions {
    left: auto;
    right: 12px;
    max-width: 220px;
  }
}
.meta-info {
  margin: 0 12px;
  font-size: larger;
}

.game-container {
  max-height: 340px;
  max-width: 380px;
}

.actions-or-info {
  min-height: 84px;
  height: auto;
}
.actions-or-info.trapper-action {
  height: auto;
  min-height: 84px;
  gap: 8px;
  text-align: center;
}

.action-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: min(100%, calc(100vw - 32px));
  min-height: 26px;
  margin: -3px 0 6px;
  padding: 4px 9px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 999px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  background: rgba(var(--v-theme-surface), 0.76);
  font-size: 12px;
  line-height: 1.25;
  text-align: center;
}

.action-status-mine {
  border-color: rgba(var(--v-theme-primary), 0.65);
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
  font-weight: 700;
}

.action-status-icon {
  flex: 0 0 auto;
  font-size: 16px;
}

.action-status-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.action-status-count {
  flex: 0 0 auto;
  opacity: 0.78;
}

@media (max-width: 600px) {
  .action-status {
    width: min(100%, calc(100vw - 24px));
    margin-bottom: 4px;
    font-size: 11px;
  }
}

.action-icon {
  font-size: 24px;
}

.navigate-icon {
  font-size: 30px;
}

.history-hint {
  width: 100px;
  text-align: center;
}

.history-actions {
  height: 74px;
}

.history-text {
  flex: 1;
  text-align: center;
  font-size: 20px;
  display: inline-block;
}

.left-text {
  text-align: end;
}

.right-text {
  text-align: start;
}

.mission-result-element {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  margin-right: 4px;
}

.game-result {
  font-size: 18px;
}

.icon-loyalty-good {
  background: radial-gradient(circle, #5d8cba 0 28%, #244966 30%);
  border: 2px solid rgb(var(--v-theme-info));
  background-size: contain;
}

.icon-loyalty-evil {
  background: radial-gradient(circle, #b95e66 0 28%, #6e3445 30%);
  border: 2px solid rgb(var(--v-theme-error));
  background-size: contain;
}

.anime-style.icon-witch-hidden {
  background: #693e74;
}

.icon-witch-hidden {
  background: #693e74;
  border: 2px solid rgb(var(--v-theme-warning));
  background-size: contain;
}

.vote-container {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 220px;
  flex-wrap: wrap;
}

.winner-text {
  text-transform: uppercase;
}

.icon-result {
  font-size: 35px;
  border-radius: 50%;
  border: 2px solid white;

  &.check {
    color: rgb(var(--v-theme-success));
    border-color: rgb(var(--v-theme-success));
  }

  &.close {
    color: rgb(var(--v-theme-error));
    border-color: rgb(var(--v-theme-error));
  }
}
</style>
