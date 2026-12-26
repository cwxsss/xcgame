import type { GameOptions } from '@avalon/types';
import { copyOptions, type OptionsDraft } from './options-state';

export interface RulePreset {
  name: string;
  options: GameOptions;
  isDefault: boolean;
}

export function presetKey(owner: string, inPerson: boolean) {
  return 'avalon:rules:v1:' + (inPerson ? 'table:' : 'online:') + owner;
}

// Access, seats and room type belong to the table, not to a named rule set.
export function presetOptions(draft: OptionsDraft): GameOptions {
  const features = copyOptions(draft.features ?? {});
  delete features.inPerson;
  delete features.lookingForPlayers;
  return { roles: copyOptions(draft.roles), addons: copyOptions(draft.addons ?? {}), features };
}

export function applyPreset(preset: RulePreset, current: OptionsDraft): GameOptions {
  const next = presetOptions(preset.options);
  if (current.features?.inPerson) next.features.inPerson = true;
  if (current.features?.lookingForPlayers !== undefined)
    next.features.lookingForPlayers = current.features.lookingForPlayers;
  return next;
}

export function readPresets(key: string): RulePreset[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(entries)) return [];
    return entries.filter(
      (item) =>
        typeof item?.name === 'string' &&
        item.name.trim() &&
        item.name.length <= 32 &&
        typeof item.isDefault === 'boolean' &&
        [item.options?.roles, item.options?.addons, item.options?.features].every(
          (value) => value && typeof value === 'object' && !Array.isArray(value),
        ),
    );
  } catch {
    return [];
  }
}

export function savePreset(entries: RulePreset[], name: string, draft: OptionsDraft, isDefault: boolean) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 32) throw Error('Invalid preset name');
  const rest = entries.filter((entry) => entry.name !== trimmed);
  return [
    { name: trimmed, options: presetOptions(draft), isDefault },
    ...rest.map((entry) => (isDefault ? { ...entry, isDefault: false } : entry)),
  ];
}

export function createRoomRequest(requestID: string, inPerson: boolean, owner: string) {
  const preset = readPresets(presetKey(owner, inPerson)).find((entry) => entry.isDefault);
  if (preset) return { requestID, inPerson, options: presetOptions(preset.options) };
  return inPerson ? { requestID, inPerson: true as const } : requestID;
}
