import React from 'react';
import { createRoot } from 'react-dom/client';
import { TabletopApp } from './TabletopApp';
import { EntryGate } from './EntryGate';

// 桌面清单和图标由 copy-tabletop-assets.cjs 按固定路径发布。
const manifest = document.createElement('link');
manifest.rel = 'manifest';
manifest.href = './manifest.json';
document.head.appendChild(manifest);

createRoot(document.getElementById('tabletop-root')).render(
  <EntryGate>
    <TabletopApp />
  </EntryGate>,
);
