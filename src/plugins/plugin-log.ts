/*
 * Copyright 2018 The boardgame.io Authors
 *
 * Use of this source code is governed by a MIT-style
 * license that can be found in the LICENSE file or at
 * https://opensource.org/licenses/MIT.
 */

import type { Plugin } from '../types';

export interface LogAPI {
  setMetadata(metadata: any): void;
}

interface PrivateLogAPI {
  _private: { getMetadata(): any };
}

/**
 * Plugin that makes it possible to add metadata to log entries.
 * Each action and its hooks share a buffer. Keep it out of the previous
 * state's plugin data so rejected actions cannot affect later entries.
 */
const LogPlugin: Plugin<LogAPI & PrivateLogAPI> = {
  name: 'log',

  flush: () => ({}),

  api: () => {
    let metadata: any;
    return {
      setMetadata: (value) => {
        metadata = value;
      },
      _private: { getMetadata: () => metadata },
    };
  },

  setup: () => ({}),
};

export default LogPlugin;
