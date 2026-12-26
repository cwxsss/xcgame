const { gzipSync } = require('node:zlib');

class GzipBudgetWebpackPlugin {
  constructor({ pattern, maxBytes, label }) {
    this.pattern = pattern;
    this.maxBytes = maxBytes;
    this.label = label;
  }

  apply(compiler) {
    compiler.hooks.thisCompilation.tap('gzip-budget', (compilation) => {
      const { Compilation } = compiler.webpack;
      compilation.hooks.processAssets.tap(
        { name: 'gzip-budget', stage: Compilation.PROCESS_ASSETS_STAGE_REPORT },
        (assets) => {
          for (const [filename, asset] of Object.entries(assets)) {
            if (!this.pattern.test(filename)) continue;
            const gzipBytes = gzipSync(Buffer.from(asset.source())).length;
            if (gzipBytes > this.maxBytes) {
              compilation.errors.push(
                new Error(
                  `${this.label} exceeds gzip budget: ${filename} is ${gzipBytes} bytes, limit is ${this.maxBytes} bytes`,
                ),
              );
            }
          }
        },
      );
    });
  }
}

module.exports = GzipBudgetWebpackPlugin;
