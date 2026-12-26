<template>
  <v-btn ref="trigger" color="info" @click="openOptions">
    <template #prepend
      ><span class="material-icons" aria-hidden="true">{{ sectionIcon }}</span></template
    >
    {{ buttonText }}
  </v-btn>
  <v-dialog
    v-model="overlay"
    max-width="620"
    :aria-label="section === 'custom' ? customRulesTitle : $t(section ? `options.${section}` : 'options.title')"
    @after-leave="restoreTriggerFocus"
  >
    <v-card class="options">
      <header class="options-header">
        <h2>{{ section === 'custom' ? customRulesTitle : $t(section ? `options.${section}` : 'options.title') }}</h2>
        <v-btn
          icon="close"
          variant="text"
          color="text-primary"
          :aria-label="$t('options.done')"
          @click="overlay = false"
        />
      </header>
      <v-tabs
        v-if="!section && (settings.addons || settings.features)"
        v-model="type"
        class="options-tabs"
        color="text-primary"
        height="40"
        grow
      >
        <v-tab value="roles">{{ $t('options.roles') }}</v-tab>
        <v-tab v-if="settings.addons" value="addons">{{ $t('options.addons') }}</v-tab>
        <v-tab v-if="settings.features" value="features">{{ $t('options.features') }}</v-tab>
        <v-tab v-if="customRulesAvailable" value="custom">{{ customRulesTitle }}</v-tab>
      </v-tabs>
      <RoleRosterPreview
        v-if="type === 'roles' && playerCount !== undefined"
        class="options-roster"
        :roles="settings.roles"
        :wtf-mode="settings.features?.wtfMode"
        :player-count="playerCount"
      />
      <RulePresets
        v-if="overlay && type === 'roles' && presetOwner"
        :key="presetOwner"
        :owner="presetOwner"
        :settings="settings"
        :player-count="playerCount ?? 0"
        @apply="loadPreset"
      />
      <div class="options-body">
        <div v-if="autoChanged.length" class="settings-notice" role="status">
          <p>
            {{ $t('options.relatedChanged', { roles: autoChanged.map((role) => $t(`roles.${role}`)).join(', ') }) }}
          </p>
          <v-btn variant="text" color="text-primary" @click="undoRoleChange">{{ $t('options.undo') }}</v-btn>
        </div>
        <template v-if="type === 'roles'">
          <div class="role-filters" :aria-label="$t('options.roles')">
            <button
              v-for="category in categories"
              :key="category.value"
              type="button"
              :class="{ active: roleTypes === category.value }"
              :aria-pressed="roleTypes === category.value"
              :aria-label="$t(category.label)"
              @click="roleTypes = category.value"
            >
              <span class="category-full">{{ $t(category.label) }}</span>
              <span class="category-short">{{ $t(category.shortLabel) }}</span>
            </button>
          </div>
          <div class="roles-grid" :class="{ 'with-counters': settings.features?.wtfMode }">
            <div
              v-for="role in rolesSettings"
              :key="role.role"
              class="option-row"
              :class="{ selected: settings.roles[role.role] }"
              :title="requirement(role.role) ? $t(`options.${requirement(role.role)}`) : undefined"
            >
              <OptionHelp
                :label="role.label"
                :route="'route' in role ? role.route : role.role"
                :content="rolesShortInfo[role.role].info"
                :hint="requirement(role.role) ? $t(`options.${requirement(role.role)}`) : undefined"
              >
                <PlayerIcon class="role-portrait" :icon="role.role" :class="rolesShortInfo[role.role].loyalty" />
              </OptionHelp>
              <v-checkbox
                :model-value="Boolean(settings.roles[role.role])"
                :disabled="Boolean(requirement(role.role))"
                :color="role.color"
                hide-details
                density="compact"
                :aria-describedby="requirement(role.role) ? `requirement-${role.role}` : undefined"
                @update:model-value="changeRole(role.role, $event ? 1 : 0)"
              >
                <template #label>
                  <span
                    >{{ role.label
                    }}<span class="sr-only"> — {{ $t(`game.${rolesShortInfo[role.role].loyalty}`) }}</span></span
                  >
                </template>
              </v-checkbox>
              <span v-if="requirement(role.role)" :id="`requirement-${role.role}`" class="sr-only">{{
                $t(`options.${requirement(role.role)}`)
              }}</span>
              <div
                v-if="
                  settings.features?.wtfMode && !disabledForDuplication.includes(role.role) && settings.roles[role.role]
                "
                class="role-counter"
                :aria-label="role.label"
              >
                <v-btn
                  icon="remove"
                  variant="text"
                  color="text-primary"
                  size="small"
                  :aria-label="$t('options.decreaseRole', { role: role.label })"
                  @click="changeRole(role.role, (settings.roles[role.role] || 0) - 1)"
                />
                <span class="role-count" aria-live="polite">{{ settings.roles[role.role] }}</span>
                <v-btn
                  icon="add"
                  variant="text"
                  color="text-primary"
                  size="small"
                  :aria-label="$t('options.increaseRole', { role: role.label })"
                  @click="changeRole(role.role, (settings.roles[role.role] || 0) + 1)"
                />
              </div>
            </div>
          </div>
          <p class="help-hint">{{ $t('options.portraitHelp') }}</p>
        </template>
        <template v-if="type === 'addons' && settings.addons">
          <div
            v-for="addon in addonsSettings"
            :key="addon.name"
            class="option-row"
            :class="{ selected: settings.addons[addon.name] }"
          >
            <OptionHelp
              :label="addon.label"
              :route="addon.route"
              :content="addon.hint"
              :hint="
                addon.name === 'trapper'
                  ? $t('trapper.players')
                  : addon.name === 'ladyOfLake' || addon.name === 'ladyOfSea'
                    ? $t('options.ladyExclusive')
                    : undefined
              "
            >
              <AddonIcon class="addon-icon" :addon="addon.name" aria-hidden="true" />
            </OptionHelp>
            <v-checkbox
              :model-value="settings.addons[addon.name]"
              :disabled="
                addon.name === 'trapper' &&
                !settings.addons.trapper &&
                playerCount !== undefined &&
                (playerCount < 8 || playerCount > 10)
              "
              :label="addon.label"
              hide-details
              color="info"
              density="compact"
              @update:model-value="changeAddon(addon.name, Boolean($event))"
            />
          </div>
        </template>
        <template v-if="type === 'features' && settings.features">
          <div
            v-for="feature in featuresSettings"
            :key="feature.name"
            class="option-row feature-row"
            :class="{ selected: settings.features[feature.name] }"
          >
            <OptionHelp :label="feature.label" :content="feature.hint">
              <span class="material-icons feature-icon" aria-hidden="true">{{ feature.icon }}</span>
            </OptionHelp>
            <v-checkbox
              :disabled="settings.features.inPerson && feature.name === 'displayIndex'"
              :model-value="settings.features[feature.name]"
              @update:model-value="changeFeature(feature.name, Boolean($event))"
              :label="feature.label"
              hide-details
              color="info"
              density="compact"
            />
          </div>
        </template>
        <template v-if="type === 'custom' && customRulesAvailable">
          <div class="custom-rule-presets" role="group" aria-label="本局玩法预设">
            <v-btn
              v-for="mode in playModes"
              :key="mode.value"
              :variant="playMode === mode.value ? 'tonal' : 'outlined'"
              :aria-pressed="playMode === mode.value"
              @click="applyPlayMode(mode.value)"
            >{{ mode.label }}</v-btn>
          </div>
          <div class="custom-rules-intro">
            <span class="material-icons" aria-hidden="true">tune</span>
            <p>{{ customRulesHint }}</p>
          </div>
          <div class="option-row feature-row custom-rule-row">
            <v-checkbox
              :model-value="Boolean(settings.roles.goodLancelot && settings.roles.evilLancelot)"
              label="启用善恶双兰"
              hide-details
              color="info"
              density="compact"
              @update:model-value="changeRole('goodLancelot', $event ? 1 : 0)"
            />
          </div>
          <div v-if="settings.addons" class="option-row feature-row custom-rule-row">
            <v-checkbox
              :model-value="Boolean(settings.addons.ladyOfLake)"
              label="启用湖中仙女"
              hide-details
              color="info"
              density="compact"
              @update:model-value="changeAddon('ladyOfLake', Boolean($event))"
            />
          </div>
          <div
            v-for="rule in customRuleEntries"
            :key="rule.key"
            class="option-row feature-row custom-rule-row"
            :class="{ selected: rule.enabled }"
          >
            <OptionHelp :label="rule.label" :content="rule.hint">
              <span class="material-icons feature-icon" aria-hidden="true">{{ rule.icon }}</span>
            </OptionHelp>
            <v-select
              v-if="rule.key === 'lancelotSwitchRounds'"
              :model-value="rule.rounds"
              :items="questRoundOptions"
              item-title="label"
              item-value="value"
              :label="rule.label"
              multiple
              chips
              hide-details
              density="compact"
              class="custom-rule-rounds"
              @update:model-value="changeCustomRuleRounds(rule.key, $event)"
            />
            <v-checkbox
              v-else
              :disabled="settings.features?.inPerson && rule.key === 'hideQuestCards'"
              :model-value="rule.enabled"
              @update:model-value="changeCustomRule(rule.key, Boolean($event))"
              :label="rule.label"
              hide-details
              color="info"
              density="compact"
            />
          </div>
        </template>
      </div>
      <footer class="options-footer">
        <span
          v-if="type === 'roles'"
          class="selection-count"
          role="status"
          :aria-label="`${$t('options.selectedRoles')}: ${selectedCount}`"
          :title="selectedRoles.map((role) => `${$t(`roles.${role.name}`)} ×${role.count}`).join(', ')"
          >{{ $t('options.selectedRoles') }}: {{ selectedCount }}</span
        >
        <div class="footer-actions">
          <v-btn color="primary" @click="overlay = false">{{ $t('options.done') }}</v-btn>
        </div>
      </footer>
    </v-card>
  </v-dialog>
</template>
<script lang="ts">
import { defineComponent, PropType } from 'vue';
import AddonIcon from '@/components/view/information/AddonIcon.vue';
import PlayerIcon from '@/components/view/information/PlayerIcon.vue';
import RoleRosterPreview from '@/components/view/information/RoleRosterPreview.vue';
import OptionHelp from './OptionHelp.vue';
import RulePresets from './RulePresets.vue';
import { rolesShortInfo } from '@/components/view/information/const';
import { copyOptions, setRoleCount, roleRequirement } from './options-state';
import type { OptionsDraft } from './options-state';
import type { GameOptionsRoles, GameOptionsAddons, GameOptionsFeatures, TAddonsName } from '@avalon/types';
import { playModeRules, type PlayMode } from '@avalon/types/game/play-mode';
type RoleName = keyof GameOptionsRoles;
type CustomRuleBag = Record<string, boolean | number[]>;
type CustomRuleOption = {
  key: string;
  enabled: boolean;
  label: string;
  hint: string;
  icon: string;
  rounds?: number[];
};

const customRuleLabels: Record<string, { label: string; hint: string; icon: string }> = {
  leaderOnTeam: { label: '队长必须加入远征队', hint: '队长不能把自己排除在本轮远征队之外。', icon: 'group_add' },
  twoFailsOnRounds4And5: {
    label: '后两轮需要两张失败票',
    hint: '第四、第五轮至少出现两张失败票才判定任务失败。',
    icon: 'layers',
  },
  lancelotSwitchRounds: {
    label: '兰斯洛特命运牌轮次',
    hint: '选择在哪些远征轮次抽取命运牌；不选择则沿用默认规则。',
    icon: 'swap_horiz',
  },
  hideQuestCards: {
    label: '隐藏任务失败票详情',
    hint: '远征记录只显示任务结果和失败票数。',
    icon: 'visibility_off',
  },
  hideLancelotIdentities: {
    label: '隐藏交换后的兰斯洛特身份',
    hint: '交换后保持开局阵营视野，只公布是否发生交换。',
    icon: 'visibility_off',
  },
};

const playModes: { value: PlayMode; label: string }[] = [
  { value: 'classic', label: '经典玩法' },
  { value: 'custom', label: '小褚自定义' },
];

function customRulesOf(options: OptionsDraft): CustomRuleBag | undefined {
  const value = options as OptionsDraft & {
    customRules?: CustomRuleBag;
    features?: GameOptionsFeatures & { customRules?: CustomRuleBag };
  };
  return value.customRules || value.features?.customRules;
}

export default defineComponent({
  components: { PlayerIcon, AddonIcon, OptionHelp, RoleRosterPreview, RulePresets },
  emits: { apply: (_options: OptionsDraft) => true },
  props: {
    roles: { required: true, type: Object as PropType<GameOptionsRoles> },
    addons: { type: Object as PropType<GameOptionsAddons> },
    features: { type: Object as PropType<GameOptionsFeatures> },
    customRules: { type: Object as PropType<CustomRuleBag> },
    playerCount: { type: Number },
    presetOwner: { type: String },
    buttonText: { required: true, type: String },
    section: { type: String as PropType<'roles' | 'addons' | 'features' | 'custom'> },
  },
  data() {
    return {
      playModes,
      overlay: false,
      type: 'roles',
      roleTypes: 'core' as 'core' | 'extra' | 'experimental',
      settings: { roles: {} } as OptionsDraft,
      previousRoles: null as GameOptionsRoles | null,
      autoChanged: [] as RoleName[],
      rolesShortInfo,
      disabledForDuplication: ['assassin', 'witch', 'goodLancelot', 'evilLancelot'] as RoleName[],
      categories: [
        { value: 'core', label: 'options.coreRoles', shortLabel: 'options.coreRoles' },
        { value: 'extra', label: 'options.extraRoles', shortLabel: 'options.extraRolesShort' },
        { value: 'experimental', label: 'options.experimentalRoles', shortLabel: 'options.experimentalRolesShort' },
      ] as const,
    };
  },
  computed: {
    sectionIcon(): string {
      return this.section
        ? { roles: 'groups', addons: 'layers', features: 'tune', custom: 'tune' }[this.section]
        : 'settings';
    },
    currentOptions(): OptionsDraft {
      const features = this.features
        ? ({ ...this.features } as GameOptionsFeatures & { customRules?: CustomRuleBag })
        : this.features;
      const value = { roles: this.roles, addons: this.addons, features } as OptionsDraft;
      // Preserve the server's storage location. A nested `features.customRules` bag
      // must stay nested so updateOptions does not silently ignore the toggle.
      const nestedRules = features?.customRules;
      if (!nestedRules && this.customRules) {
        if (features) features.customRules = this.customRules;
        else value.customRules = this.customRules;
      }
      return value;
    },
    customRulesAvailable(): boolean {
      return Boolean(customRulesOf(this.settings));
    },
    playMode(): PlayMode {
      const rules = customRulesOf(this.settings);
      return rules &&
        (rules.leaderOnTeam ||
          rules.twoFailsOnRounds4And5 || Array.isArray(rules.lancelotSwitchRounds) && rules.lancelotSwitchRounds.length)
        ? 'custom'
        : 'classic';
    },
    customRulesTitle(): string {
      return '自定义规则';
    },
    customRulesHint(): string {
      return '这些规则只影响当前房间，修改后会通过房主设置同步给所有玩家。';
    },
    customRuleEntries(): CustomRuleOption[] {
      const bag = customRulesOf(this.settings);
      if (!bag) return [];
      return Object.entries(customRuleLabels).map(([key, copy]) => {
        const value = bag[key];
        return {
          key,
          enabled: typeof value === 'boolean' ? value : false,
          rounds: key === 'lancelotSwitchRounds' ? (Array.isArray(value) ? value : []) : undefined,
          ...copy,
        };
      });
    },
    questRoundOptions() {
      return [1, 2, 3, 4, 5].map((value) => ({ value, label: `第 ${value} 轮` }));
    },
    selectedRoles() {
      return (Object.keys(this.settings.roles) as RoleName[])
        .filter((name) => (this.settings.roles[name] || 0) > 0)
        .map((name) => ({ name, count: this.settings.roles[name] || 0 }));
    },
    selectedCount(): number {
      return this.selectedRoles.reduce((total, role) => total + role.count, 0);
    },
    coreRolesSettings() {
      return [
        {
          role: 'merlin',
          label: this.$t('roles.merlin'),

          color: 'info',
        },
        {
          role: 'merlinPure',
          label: this.$t('roles.merlinPure'),

          color: 'info',
          route: 'merlin_pure',
        },
        {
          role: 'percival',
          label: this.$t('roles.percival'),

          color: 'info',
        },
        { role: 'cleric', label: this.$t('roles.cleric'), color: 'info', route: 'cleric' },
        { role: 'assassin', label: this.$t('roles.assassin'), color: 'error', route: undefined },
        {
          role: 'morgana',
          label: this.$t('roles.morgana'),

          color: 'error',
        },
        {
          role: 'mordred',
          label: this.$t('roles.mordred'),

          color: 'error',
        },
        { role: 'oberon', label: this.$t('roles.oberon'), color: 'error' },
      ] as const;
    },
    extraRolesSettings() {
      return [
        { role: 'troublemaker', label: this.$t('roles.troublemaker'), color: 'info' },
        { role: 'tristan', label: this.$t('roles.tristan'), color: 'info', route: 'lovers' },
        { role: 'isolde', label: this.$t('roles.isolde'), color: 'info', route: 'lovers' },
        {
          role: 'guinevere',
          label: this.$t('roles.guinevere'),

          color: 'info',
          route: 'guinevere',
        },
        {
          role: 'goodLancelot',
          label: this.$t('roles.goodLancelot'),

          color: 'info',
          route: 'lancelots',
        },
        {
          role: 'evilLancelot',
          label: this.$t('roles.evilLancelot'),

          color: 'error',
          route: 'lancelots',
        },
        { role: 'trickster', label: this.$t('roles.trickster'), color: 'error', route: 'trickster' },
        { role: 'lunatic', label: this.$t('roles.lunatic'), color: 'error', route: 'lunatic' },
        { role: 'brute', label: this.$t('roles.brute'), color: 'error', route: 'brute' },
        { role: 'witch', label: this.$t('roles.witch'), color: 'error', route: 'witch' },
      ] as const;
    },
    experimentalRolesSettings() {
      return [
        { role: 'revealer', label: this.$t('roles.revealer'), color: 'error', route: 'revealer' },
        { role: 'wraith', label: this.$t('roles.wraith'), color: 'error', route: 'oberon' },
      ] as const;
    },
    addonsSettings() {
      return [
        {
          name: 'ladyOfLake',
          label: this.$t('addons.ladyOfLake'),
          route: 'lady_of_lake',
          hint: this.$t('options.ladyHint'),
        },
        {
          name: 'excalibur',
          label: this.$t('addons.excalibur'),
          route: 'excalibur',
          hint: this.$t('options.excaliburHint'),
        },
        { name: 'trapper', label: this.$t('trapper.name'), route: 'trapper', hint: this.$t('trapper.hint') },
        {
          name: 'plotCards',
          label: this.$t('addons.plotCards'),
          route: 'plot_cards',
          hint: this.$t('options.plotCardsHint'),
        },
        {
          name: 'ladyOfSea',
          label: this.$t('addons.ladyOfSea'),
          route: 'lady_of_sea',
          hint: this.$t('options.ladySeaHint'),
        },
      ] as const;
    },
    featuresSettings() {
      return [
        {
          name: 'displayIndex',
          icon: 'format_list_numbered',
          label: this.$t('options.displayIndex'),
          hint: this.$t('options.displayIndexHint'),
        },
        {
          name: 'anonymousVoting',
          icon: 'how_to_vote',
          label: this.$t('options.anonymousVoting'),
          hint: this.$t('options.anonymousVotingHint'),
        },
        {
          name: 'hiddenHistory',
          icon: 'visibility_off',
          label: this.$t('options.hiddenHistory'),
          hint: this.$t('options.hiddenHistoryHint'),
        },
        {
          name: 'lookingForPlayers',
          icon: 'group_add',
          label: this.$t('mainPage.lookingForPlayers'),
          hint: this.$t('options.lookingForPlayersHint'),
        },
        {
          name: 'wtfMode',
          icon: 'content_copy',
          label: this.$t('options.wtfMode'),
          hint: this.$t('options.wtfModeHint'),
        },
      ] as const;
    },

    rolesSettings() {
      return this[`${this.roleTypes}RolesSettings`];
    },
  },
  watch: {
    currentOptions: {
      deep: true,
      handler(value: OptionsDraft) {
        // Own updates are echoed by the parent. Only replace local state for a different external update.
        if (JSON.stringify(value) === JSON.stringify(this.settings)) return;
        this.settings = copyOptions(value);
        this.previousRoles = null;
        this.autoChanged = [];
      },
    },
  },
  methods: {
    restoreTriggerFocus() {
      (this.$refs.trigger as { $el: HTMLElement } | undefined)?.$el.focus();
    },
    openOptions() {
      this.type = this.section || (this.customRulesAvailable ? 'custom' : 'roles');
      this.settings = copyOptions(this.currentOptions);
      this.previousRoles = null;
      this.autoChanged = [];
      this.overlay = true;
    },
    publishChanges() {
      this.$emit('apply', copyOptions(this.settings));
    },
    loadPreset(options: OptionsDraft) {
      this.settings = copyOptions(options);
      this.previousRoles = null;
      this.autoChanged = [];
      this.publishChanges();
    },
    requirement(role: RoleName) {
      return roleRequirement(role, this.settings.roles);
    },
    changeRole(role: RoleName, count: number) {
      this.previousRoles = copyOptions(this.settings.roles);
      setRoleCount(this.settings.roles, role, count);
      this.autoChanged = (Object.keys(this.settings.roles) as RoleName[]).filter(
        (name) => name !== role && (this.previousRoles![name] || 0) !== (this.settings.roles[name] || 0),
      );
      this.publishChanges();
    },
    undoRoleChange() {
      if (!this.previousRoles) return;
      this.settings.roles = this.previousRoles;
      this.previousRoles = null;
      this.autoChanged = [];
      this.publishChanges();
    },
    changeFeature(name: keyof Omit<GameOptionsFeatures, 'timerDurations'>, enabled: boolean) {
      if (!this.settings.features) return;
      this.settings.features[name] = enabled;
      this.publishChanges();
    },
    changeCustomRule(key: string, enabled: boolean) {
      const bag = customRulesOf(this.settings);
      if (!bag) return;
      bag[key] = enabled;
      this.publishChanges();
    },
    applyPlayMode(mode: PlayMode) {
      if (mode === this.playMode || !this.settings.features) return;
      this.settings.features.customRules = playModeRules(mode);
      delete this.settings.customRules;
      this.publishChanges();
    },
    changeCustomRuleRounds(key: string, values: unknown) {
      const bag = customRulesOf(this.settings);
      if (!bag) return;
      const rounds = Array.isArray(values)
        ? values.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value >= 1 && value <= 5)
        : [];
      bag[key] = [...new Set(rounds)].sort((a, b) => a - b);
      this.publishChanges();
    },
    changeAddon(name: TAddonsName, enabled: boolean) {
      if (!this.settings.addons) return;
      if (
        enabled &&
        name === 'trapper' &&
        this.playerCount !== undefined &&
        (this.playerCount < 8 || this.playerCount > 10)
      )
        return;
      this.settings.addons[name] = enabled;
      if (enabled && name === 'trapper') this.settings.addons.plotCards = false;
      if (enabled && name === 'plotCards') this.settings.addons.trapper = false;
      if (enabled && name === 'ladyOfLake') this.settings.addons.ladyOfSea = false;
      if (enabled && name === 'ladyOfSea') this.settings.addons.ladyOfLake = false;
      this.publishChanges();
    },
  },
});
</script>

<style scoped lang="scss">
.options {
  color: rgb(var(--v-theme-text-primary));
}
.options-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px 2px 16px;
}
.options-header h2 {
  font-size: 20px;
  line-height: 1.3;
}
.options-tabs {
  flex: 0 0 auto;
  border-bottom: 1px solid rgba(var(--v-theme-text-primary), 0.12);
}
.options-tabs :deep(.v-btn) {
  font-size: 13px;
  letter-spacing: 0;
  text-transform: none;
}
.options-roster {
  flex: none;
  margin: 4px 10px;
  max-height: 26dvh;
  overflow-y: auto;
}
.options-body {
  min-height: 90px;
  overflow-y: auto;
  padding: 8px 12px;
}
.role-filters {
  display: flex;
  gap: 4px;
  margin-bottom: 8px;
}
.role-filters button {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 4px;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  line-height: 1.25;
  color: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.category-short {
  display: none;
}
.role-filters button:hover,
.role-filters button.active {
  background: rgb(var(--v-theme-inset));
}
.role-filters button.active {
  font-weight: 600;
  box-shadow: inset 0 -2px rgb(var(--v-theme-primary));
}
.role-filters button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.roles-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 12px;
}
.roles-grid.with-counters {
  grid-template-columns: minmax(0, 1fr);
}
.option-row {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 44px;
  border-radius: 5px;
}
.option-row.selected {
  background: rgba(var(--v-theme-info), 0.06);
}
.option-row :deep(.v-input) {
  flex: 1;
  min-width: 0;
}
.option-row :deep(.v-label) {
  font-size: 14px;
  line-height: 1.3;
  opacity: 1;
  white-space: normal;
}
.option-row :deep(.v-selection-control) {
  min-height: 44px;
}
.feature-icon {
  font-size: 24px;
  color: rgb(var(--v-theme-text-primary));
}
.feature-row.selected .feature-icon {
  color: rgb(var(--v-theme-info));
}
.role-portrait,
.addon-icon {
  display: block;
  width: 32px;
  height: 32px;
  border-radius: 4px;
}
.role-portrait {
  border: 2px solid rgb(var(--v-theme-info));
}
.role-portrait.evil {
  border-color: rgb(var(--v-theme-error));
}
.addon-icon {
  background-size: contain;
  background-repeat: no-repeat;
}
.role-counter {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.role-counter :deep(.v-btn) {
  width: 44px;
  height: 44px;
}
.role-count {
  min-width: 16px;
  text-align: center;
  font-size: 14px;
  font-weight: 600;
}
.help-hint {
  margin: 8px 4px 0;
  font-size: 12px;
  line-height: 1.4;
}
.settings-notice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  padding: 6px 8px;
  margin-bottom: 8px;
  background: rgb(var(--v-theme-inset));
  border-radius: 5px;
  font-size: 13px;
}
.settings-notice p {
  flex: 1;
  margin: 0;
}
.custom-rule-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.custom-rules-intro {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border: 1px solid rgba(var(--v-theme-info), 0.28);
  border-radius: 8px;
  background: rgba(var(--v-theme-info), 0.06);
  color: rgb(var(--v-theme-text-primary));
}
.custom-rules-intro .material-icons {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-info));
}
.custom-rules-intro p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}
.custom-rule-row {
  padding: 2px 4px;
}
.options-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid rgba(var(--v-theme-text-primary), 0.12);
}
.selection-count {
  font-size: 13px;
  white-space: nowrap;
}
.footer-actions {
  margin-left: auto;
  display: flex;
  gap: 4px;
}
.footer-actions :deep(.v-btn) {
  min-height: 40px;
  text-transform: none;
  letter-spacing: 0;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (max-width: 599px) {
  .category-full {
    display: none;
  }
  .category-short {
    display: inline;
  }
  .roles-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .options-body {
    padding: 4px 8px 8px;
  }
  .options-header {
    padding-left: 12px;
  }
  .options-header h2 {
    font-size: 18px;
  }
  .options-footer {
    padding: 8px;
  }
  .role-filters button {
    font-size: 12px;
  }
}
</style>
