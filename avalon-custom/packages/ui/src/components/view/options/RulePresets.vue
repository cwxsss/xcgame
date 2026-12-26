<template>
  <div class="preset-bar">
    <button type="button" class="preset-list" :disabled="!entries.length" @click="open('list')">
      <span class="material-icons" aria-hidden="true">{{ match?.isDefault ? 'star' : 'collections_bookmark' }}</span>
      <span>{{ match?.name || $t('rulePresets.mine') }}</span>
      <span v-if="entries.length" class="material-icons" aria-hidden="true">expand_more</span>
    </button>
    <button type="button" class="preset-save" @click="open('save')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1zM9 10h6m-3-3v6" />
      </svg>{{ $t('rulePresets.save') }}
    </button>
  </div>
  <v-dialog v-model="visible" max-width="420" :aria-label="title">
    <v-card class="preset-dialog">
      <header>
        <h3>{{ title }}</h3>
        <v-btn icon="close" variant="text" color="text-primary" :aria-label="$t('hostMenu.close')" @click="visible = false" />
      </header>
      <p>{{ $t('rulePresets.hint') }}</p>
      <form v-if="mode === 'save'" @submit.prevent="save">
        <input v-model="name" autofocus maxlength="32" :placeholder="$t('rulePresets.example')"
          :aria-label="$t('rulePresets.name')" @input="error = false" />
        <label><input v-model="makeDefault" type="checkbox" />{{ $t('rulePresets.auto') }}</label>
        <v-btn type="submit" block color="primary" :disabled="!name.trim()">
          {{ $t(duplicate ? 'rulePresets.overwrite' : 'rulePresets.save') }}
        </v-btn>
      </form>
      <template v-else>
        <section v-for="entry in entries" :key="entry.name" class="preset-row">
          <strong>{{ entry.name }}</strong>
          <span v-if="entry.isDefault" class="preset-star">★ {{ $t('rulePresets.default') }}</span>
          <div v-if="deleting === entry.name" class="preset-actions">
            <v-btn size="small" color="error" @click="remove(entry)">{{ $t('rulePresets.confirm') }}</v-btn>
            <v-btn size="small" variant="text" color="text-primary" @click="deleting = ''">{{ $t('rulePresets.cancel') }}</v-btn>
          </div>
          <div v-else class="preset-actions">
            <v-btn size="small" color="primary" @click="apply(entry)">{{ $t('rulePresets.apply') }}</v-btn>
            <v-btn size="small" variant="tonal" color="primary" @click="toggle(entry)">
              {{ $t(entry.isDefault ? 'rulePresets.unset' : 'rulePresets.set') }}
            </v-btn>
            <v-btn size="small" variant="text" color="error" @click="deleting = entry.name">
              {{ $t('rulePresets.remove') }}
            </v-btn>
          </div>
        </section>
      </template>
      <p v-if="error" role="alert">{{ $t('rulePresets.error') }}</p>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { OptionsDraft } from './options-state';
import { applyPreset, presetKey, presetOptions, readPresets, savePreset, type RulePreset } from './rule-presets';

const props = defineProps<{ owner: string; settings: OptionsDraft; playerCount: number }>();
const emit = defineEmits<{ (event: 'apply', options: OptionsDraft): void }>();
const { t } = useI18n();
const key = presetKey(props.owner, !!props.settings.features?.inPerson);
const entries = ref(readPresets(key));
const mode = ref<'save' | 'list'>('save');
const visible = ref(false);
const name = ref('');
const deleting = ref('');
const error = ref(false);
const makeDefault = ref(false);
const title = computed(() => t(mode.value === 'save' ? 'rulePresets.save' : 'rulePresets.mine'));
const duplicate = computed(() => entries.value.some((entry) => entry.name === name.value.trim()));
const match = computed(() => {
  const current = JSON.stringify(presetOptions(props.settings));
  return entries.value.find((entry) => JSON.stringify(entry.options) === current);
});

function open(view: 'save' | 'list') {
  entries.value = readPresets(key);
  mode.value = view;
  deleting.value = '';
  error.value = false;
  const roles = props.settings.roles;
  const classic = props.playerCount <= 5 && roles.merlin && roles.percival && roles.assassin && roles.morgana &&
    Object.values(roles).reduce((count, n) => count + n, 0) === 4;
  name.value = match.value?.name ?? (classic ? t('rulePresets.classic') : '');
  makeDefault.value = !!match.value?.isDefault || !entries.value.some((entry) => entry.isDefault);
  visible.value = true;
}

function persist(next: RulePreset[]) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    entries.value = next;
    error.value = false;
    return true;
  } catch {
    error.value = true;
    return false;
  }
}

function save() {
  if (!name.value.trim()) return;
  if (persist(savePreset(readPresets(key), name.value, props.settings, makeDefault.value))) visible.value = false;
}
function toggle(selected: RulePreset) {
  persist(readPresets(key).map((entry) => ({
    ...entry, isDefault: entry.name === selected.name && !selected.isDefault,
  })));
}
function remove(selected: RulePreset) {
  const remaining = readPresets(key).filter((entry) => entry.name !== selected.name);
  if (persist(remaining) && !remaining.length) visible.value = false;
}
function apply(selected: RulePreset) {
  emit('apply', applyPreset(selected, props.settings));
  visible.value = false;
}
</script>

<style scoped>
.preset-bar, .preset-dialog header, .preset-actions, .preset-dialog label, .preset-bar button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.preset-bar, .preset-dialog header { justify-content: space-between; }
.preset-bar {
  flex: none;
  margin: 2px 10px 0;
  font-size: 14px;
  font-weight: 600;
}
.preset-bar button { min-height: 36px; border-radius: 8px; padding: 4px 8px; }
.preset-bar button:disabled { opacity: .62; }
.preset-list { min-width: 0; }
.preset-list span:nth-child(2) { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.preset-bar .material-icons { font-size: 19px; }
.preset-save, .preset-star {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), .1);
  flex: none;
}
.preset-dialog { padding: 8px 16px 18px; overflow-y: auto; }
.preset-dialog h3 { font-size: 18px; }
.preset-dialog p { font-size: 13px; opacity: .82; line-height: 1.6; margin-bottom: 12px; }
.preset-dialog [role="alert"] { color: rgb(var(--v-theme-error)); margin-top: 8px; }
.preset-dialog form > input {
  width: 100%;
  border: 1px solid rgba(var(--v-theme-on-surface), .4);
  border-radius: 8px;
  padding: 10px;
  color: inherit;
  font-size: 16px;
}
.preset-dialog label { min-height: 50px; font-size: 14px; cursor: pointer; }
.preset-dialog label input { width: 18px; height: 18px; accent-color: rgb(var(--v-theme-primary)); }
.preset-row { padding: 12px 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); overflow-wrap: anywhere; }
.preset-star { margin-left: 8px; padding: 3px 6px; border-radius: 6px; font-size: 12px; }
.preset-actions { flex-wrap: wrap; margin-top: 8px; }
.preset-actions .v-btn { letter-spacing: 0; min-height: 34px; padding: 0 10px; }
</style>
