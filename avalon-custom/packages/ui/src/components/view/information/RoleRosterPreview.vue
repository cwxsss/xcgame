<template>
  <section class="role-roster" :class="{ 'role-roster--table': floating }" :aria-label="$t('roleRoster.title')">
    <component
      :type="floating ? 'button' : undefined"
      :is="floating ? 'button' : 'div'"
      class="roster-heading"
      :aria-expanded="floating ? !collapsed : undefined"
      @click="floating && (collapsed = !collapsed)"
    >
      <strong
        >{{ $t('roleRoster.title') }}<small v-if="inPerson"> · {{ $t('room.inPerson') }}</small></strong
      >
      <span>{{ $t(playerCount < 5 ? 'roleRoster.preview' : 'roleRoster.count', { count: playerCount }) }}</span>
      <span v-if="floating" class="material-icons" aria-hidden="true">{{
        collapsed ? 'expand_more' : 'expand_less'
      }}</span>
    </component>
    <div v-show="!collapsed" class="roster-body" aria-live="polite">
      <div v-for="group in roster.groups" :key="group.loyalty" class="roster-group" :class="group.loyalty">
        <b>{{ $t('game.' + group.loyalty) }} {{ group.capacity }}</b>
        <div class="roster-roles">
          <span v-for="entry in group.entries" :key="entry.role" :data-role="entry.role">
            {{ $t('roles.' + entry.role) }}<strong>×{{ entry.count }}</strong
            ><small v-if="entry.automatic">{{ $t('roleRoster.auto') }}</small>
          </span>
          <em v-if="group.excess">{{ $t('roleRoster.excess', { count: group.excess }) }}</em>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { GameOptionsRoles } from '@avalon/types';
import { calculateRoleRoster } from '@/helpers/role-roster';

const props = defineProps<{
  roles: GameOptionsRoles;
  playerCount: number;
  wtfMode?: boolean;
  floating?: boolean;
  inPerson?: boolean;
}>();
const roster = computed(() => calculateRoleRoster(props.roles, props.playerCount, props.wtfMode));
const collapsed = ref(false);
</script>

<style scoped>
.role-roster {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  color: rgb(var(--v-theme-on-surface));
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.45;
  overflow: hidden;
  text-align: left;
}
.roster-heading {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  min-height: 32px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  font-size: 12px;
}
.roster-heading small {
  font-weight: 500;
}
.roster-heading strong {
  margin-right: auto;
  font-size: 14px;
}
.material-icons {
  font-size: 18px;
}
.roster-body {
  padding: 6px 10px;
  overflow: auto;
  overscroll-behavior: contain;
}
.roster-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.roster-group + .roster-group {
  margin-top: 5px;
}
.roster-group b {
  white-space: nowrap;
}
.good b {
  color: #1565ad;
}
.evil b,
em {
  color: #b43137;
}
:is(.v-theme--dark) .good b {
  color: #86c7ff;
}
:is(.v-theme--dark) .evil b,
:is(.v-theme--dark) em {
  color: #ffa19d;
}
.roster-roles {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 9px;
}
.roster-roles span {
  white-space: nowrap;
}
.roster-roles strong {
  margin-left: 2px;
}
.roster-roles small {
  margin-left: 4px;
  font-size: 11px;
  opacity: 0.78;
}
em {
  font-weight: 700;
  font-style: normal;
}
.role-roster--table {
  position: fixed;
  z-index: 13;
  top: max(56px, calc(env(safe-area-inset-top) + 8px));
  left: 50%;
  transform: translateX(-50%);
  width: min(380px, 100cqw - 16px);
  max-width: calc(100vw - 16px);
  box-shadow: 0 3px 14px #0002;
}
.role-roster--table .roster-body {
  max-height: clamp(60px, 50cqh - 50cqw - 76px, 160px);
}
@media (min-aspect-ratio: 6/5) {
  .role-roster--table {
    left: 10px;
    transform: none;
    width: clamp(172px, 50cqw - 46cqh, 340px);
  }
  .role-roster--table .roster-body {
    max-height: min(32cqh, 210px);
  }
}
</style>
