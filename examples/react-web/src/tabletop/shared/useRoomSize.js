import { useLayoutEffect } from 'react';

// 只在可用视口变化时测量。牌数、消息和按钮变化都不能重新缩放牌桌。
export function useRoomSize(active, game) {
  useLayoutEffect(() => {
    // 这些桌面已按容器尺寸固定分区，发牌动画不参与缩放测量。
    if (!active || ['doudizhu', 'paodekuai', 'guandan'].includes(game)) return;
    const area = document.querySelector('.tt-main > .bgio-client');
    if (!area) return;
    let last = '';
    function fit() {
      const board = area.querySelector(
        ':scope > :is(.cr-table,.tabletop-shell,.mg-board-wrap)',
      );
      if (!board || !area.clientHeight) return;
      const key = [
        area.clientWidth,
        area.clientHeight,
        board.classList.contains('gm-opening'),
      ].join('/');
      if (last === key) return;
      last = key;
      area.style.removeProperty('--room-scale');
      const width = area.clientWidth;
      const height = area.clientHeight;
      // 旧游戏含固定像素的棋盘或手牌。以实际需要的空间计算缩放，
      // 很小的屏幕保留区内滚动，避免把操作缩小到不可点击。
      const minimum = document.body.classList.contains('tt-force-portrait')
        ? 0.52
        : 0.6;
      if (game === 'colorcards' || board.classList.contains('cr-table')) {
        // 固定分区的牌桌只测外框。发牌动画、亮牌和结算弹层会改变滚动范围。
        const boardWidth = game === 'colorcards' ? 360 : board.offsetWidth;
        const scale = Math.max(
          minimum,
          Math.min(1, width / boardWidth, height / board.offsetHeight),
        );
        area.style.setProperty('--room-scale', String(scale));
        return;
      }
      let scale = 1;
      for (let i = 0; i < 3; i++) {
        const ratio = Math.min(
          width / area.scrollWidth,
          height / area.scrollHeight,
        );
        if (ratio >= 0.998 || scale <= minimum) break;
        scale = Math.max(minimum, scale * ratio - 0.002);
        area.style.setProperty('--room-scale', String(scale));
      }
    }
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    // 五子棋从先手选择进入棋盘时更换了布局。
    const mount = new MutationObserver(fit);
    mount.observe(area, { childList: true });
    const opening = area.querySelector('.gm-opening');
    if (opening)
      mount.observe(opening, { attributes: true, attributeFilter: ['class'] });
    fit();
    return () => {
      observer.disconnect();
      mount.disconnect();
      area.style.removeProperty('--room-scale');
    };
  }, [active, game]);
}
