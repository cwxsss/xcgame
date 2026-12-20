<template>
  <v-btn color="primary" @click="open = true">{{ label }}</v-btn>
  <v-dialog v-model="open" max-width="360" :transition="false" :aria-label="label">
    <v-card v-if="open" class="private-card pa-5 text-center">
      <p class="text-body-2 mb-3">{{ $t('room.privacyHint') }}</p>
      <div class="d-flex flex-column align-center"><slot /></div>
      <v-btn class="mt-4" variant="tonal" @click="hide">{{ $t('room.hideCard') }}</v-btn>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
import { defineComponent, ref, watch } from 'vue';

export default defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, required: true } },
  setup() {
    const open = ref(false);
    const hide = () => (open.value = false);

    watch(open, (visible, _, cleanup) => {
      if (!visible) return;
      const timer = window.setTimeout(hide, 15000);
      window.addEventListener('blur', hide);
      window.addEventListener('pagehide', hide);
      document.addEventListener('visibilitychange', hide);
      cleanup(() => {
        window.clearTimeout(timer);
        window.removeEventListener('blur', hide);
        window.removeEventListener('pagehide', hide);
        document.removeEventListener('visibilitychange', hide);
      });
    });

    return { open, hide };
  },
});
</script>
