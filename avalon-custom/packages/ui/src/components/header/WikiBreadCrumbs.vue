<template>
  <nav class="wiki-breadcrumbs" :aria-label="$t('wiki.title')">
    <router-link
      class="bread-crumb"
      v-for="(item, index) in items"
      :key="item.to"
      :to="item.to"
      :aria-current="index === items.length - 1 ? 'page' : undefined"
    >
      <span>{{ item.title }}</span>
      <span class="divider" aria-hidden="true" v-if="index !== items.length - 1">/</span>
    </router-link>
  </nav>
</template>

<script lang="ts">
import { defineComponent, unref } from 'vue';
import { wikiBreadcrumbs } from '@/router/breadcrumbs';

export default defineComponent({
  computed: {
    items() {
      return wikiBreadcrumbs(this.$route.path, unref(this.$i18n.locale), (key) => this.$t(key));
    },
  },
});
</script>
