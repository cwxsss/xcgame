<template>
  <aside class="in-person-table">
    <div class="in-person-note">
      <strong>{{ $t('room.inPerson') }}</strong>
      <div>
        <div v-if="!revealing && teamInfo" class="team-info">{{ teamInfo }}</div>
        <span>{{ $t(revealing ? 'room.talkInPerson' : hint) }}</span>
      </div>
    </div>
    <div v-if="me && game?.stage !== 'end'" class="personal-seat">
      <strong>{{ seat(me.index) }}</strong>
      <PrivateCard :key="me.id" :label="$t('room.showSeatRole')">
        <h2>{{ seat(me.index) }} · {{ role(me.role) }}</h2>
        <p v-if="me.features.isAssassin && me.role !== 'assassin'">{{ $t('roles.assassin') }}</p>
        <p class="my-3">{{ $t('rolesInfo.' + me.role + 'Info') }}</p>
        <p v-if="!clues.length">{{ $t('room.noClues') }}</p>
        <p v-for="player in clues" :key="player.id">
          {{ seat(player.index) }} · {{ role(player.role) }}
        </p>
      </PrivateCard>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TVisibleRole, VisualGameState } from '@avalon/types';
import PrivateCard from './PrivateCard.vue';

const props = defineProps<{ game?: VisualGameState; userId?: string; revealing: boolean }>();
const { t } = useI18n();
const seat = (seat: number) => t('room.seatNumber', { seat });
const role = (id: TVisibleRole) => t((id === 'evil' || id === 'good' ? 'game.' : 'roles.') + id);
const me = computed(() => props.game?.players.find((player) => player.id === props.userId));
const clues = computed(() => props.game?.players.filter((p) => p.id !== props.userId && p.role !== 'unknown') ?? []);
const teamInfo = computed(() => {
  const game = props.game;
  if (!game || !['selectTeam', 'preVote', 'votingForTeam', 'onMission'].includes(game.stage)) return;
  const leader = game.players.find((p) => p.features.isLeader);
  if (!leader) return;
  const team = game.players
    .filter((p) => (game.stage === 'selectTeam' ? p.features.isSelected : p.features.isSent))
    .map((p) => p.index)
    .sort((a, b) => a - b);
  return t('room.teamSeats', {
    leader: leader.index,
    team: team.join(' · ') || '—',
    size: game.settings.missions[game.mission].players,
  });
});
const hint = computed(() => {
  switch (props.game?.stage) {
    case undefined:
      return 'room.sitInOrder';
    case 'selectTeam':
      return 'room.discuss';
    case 'votingForTeam':
    case 'preVote':
      return 'room.voteOnPhone';
    case 'onMission':
      return 'room.secretMission';
    case 'end':
      return 'game.end';
    default:
      return 'room.talkInPerson';
  }
});
</script>

<style scoped>
.in-person-note,
.personal-seat {
  position: fixed;
  inset-inline: 0;
  margin: auto;
  width: fit-content;
  max-width: calc(100vw - 24px);
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  border: 1px solid rgb(var(--v-theme-surface-border));
  border-radius: 14px;
  box-shadow: 0 3px 14px #0002;
  padding: 8px 14px;
  z-index: 12;
}
.in-person-note {
  top: 62px;
  font-size: 14px;
  pointer-events: none;
}
.team-info {
  font-weight: 700;
}
.in-person-note strong {
  white-space: nowrap;
  color: rgb(var(--v-theme-primary));
}
.personal-seat {
  bottom: calc(12px + env(safe-area-inset-bottom));
}
@media (min-width: 1000px) {
  .personal-seat { left: auto; right: 12px; }
  .in-person-note { right: auto; left: 12px; max-width: 30vw; }
}
@media (max-height: 580px) {
  .in-person-note span { display: none; }
  .in-person-note { inset-inline-end: auto; }
  .personal-seat { inset-inline-start: auto; right: 4px; bottom: 4px; padding: 4px; }
}
</style>
