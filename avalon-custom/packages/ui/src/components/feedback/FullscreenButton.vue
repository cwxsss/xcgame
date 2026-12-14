<template>
  <div class="fullscreen-control">
    <button
      type="button"
      class="fullscreen-button"
      :aria-label="isFullscreen ? '退出全屏' : '进入全屏'"
      :title="isFullscreen ? '退出全屏' : '进入全屏'"
      :aria-pressed="isFullscreen"
      @click="toggleFullscreen"
    >
      <svg class="fullscreen-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        <path
          v-if="isFullscreen"
          fill="currentColor"
          d="M5 16h4v-2H3v6h2v-4zm4-8H5V4H3v6h6V8zm6 6v2h4v4h2v-6h-6zm4-10h-4v2h4v4h2V4h-2z"
        />
        <path
          v-else
          fill="currentColor"
          d="M3 9h2V5h4V3H3v6zm16-4h-4v2h4v4h2V3h-6v2h4zm0 14h-4v2h6v-6h-2v4zM5 15H3v6h6v-2H5v-4z"
        />
      </svg>
      <span class="sr-only">{{ isFullscreen ? '退出全屏' : '进入全屏' }}</span>
    </button>
    <Teleport to="body">
      <div v-if="notice" class="fullscreen-notice" role="status" aria-live="polite">{{ notice }}</div>
    </Teleport>
  </div>
</template>

<script lang="ts">
import { defineComponent, onMounted, onUnmounted, ref } from 'vue';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export default defineComponent({
  setup() {
    const isFullscreen = ref(false);
    const notice = ref('');
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;

    const currentDocument = () => document as FullscreenDocument;
    const syncFullscreenState = () => {
      const doc = currentDocument();
      isFullscreen.value = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    };
    const showNotice = (message: string) => {
      notice.value = message;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice.value = '';
      }, 5200);
    };
    const toggleFullscreen = async () => {
      const doc = currentDocument();
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        try {
          if (doc.exitFullscreen) await doc.exitFullscreen();
          else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        } catch {
          showNotice('退出全屏失败，请使用浏览器返回键或系统手势。');
        }
        return;
      }

      const root = doc.documentElement as FullscreenElement;
      const requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
      if (!requestFullscreen) {
        showNotice('当前浏览器不支持网页全屏。iPhone 可用 Safari 的“添加到主屏幕”后以网页 App 打开。');
        return;
      }
      try {
        await requestFullscreen.call(root);
      } catch {
        showNotice('全屏未开启，请再次点击按钮。iPhone 可用 Safari 的“添加到主屏幕”后以网页 App 打开。');
      }
    };

    onMounted(() => document.addEventListener('fullscreenchange', syncFullscreenState));
    onMounted(() => document.addEventListener('webkitfullscreenchange', syncFullscreenState));
    onMounted(syncFullscreenState);
    onUnmounted(() => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
      if (noticeTimer) clearTimeout(noticeTimer);
    });

    return { isFullscreen, notice, toggleFullscreen };
  },
});
</script>

<style scoped lang="scss">
.fullscreen-control {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
}

.fullscreen-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 10px;
  color: inherit;
  background: transparent;
  cursor: pointer;
}

.fullscreen-button:hover,
.fullscreen-button:focus-visible {
  border-color: rgb(var(--v-theme-surface-border));
  background: rgb(var(--v-theme-inset));
}

.fullscreen-notice {
  position: fixed;
  z-index: 1200;
  top: max(12px, env(safe-area-inset-top));
  left: 50%;
  width: max-content;
  max-width: min(92vw, 480px);
  padding: 9px 13px;
  border: 1px solid rgb(var(--v-theme-surface-border));
  border-radius: 9px;
  color: rgb(var(--v-theme-on-surface));
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 5px 20px rgba(0, 0, 0, 0.2);
  font-size: 13px;
  line-height: 1.35;
  text-align: center;
  transform: translateX(-50%);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
