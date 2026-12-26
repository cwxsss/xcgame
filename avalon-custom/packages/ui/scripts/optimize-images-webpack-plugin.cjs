const path = require('node:path');
const sharp = require('sharp');

const TARGET_BYTES = 244 * 1024;

/**
 * Re-encodes only emitted oversized images. Source artwork stays untouched,
 * while the deployed asset gets a deterministic transfer-sized representation.
 * Animated WebP is handled with `animated: true` so avatar motion is retained.
 */
class OptimizeImagesWebpackPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('optimize-images', (compilation) => {
      const { Compilation, sources } = compiler.webpack;
      compilation.hooks.processAssets.tapPromise(
        {
          name: 'optimize-images',
          stage: Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_TRANSFER,
        },
        async (assets) => {
          await Promise.all(
            Object.entries(assets).map(async ([filename, asset]) => {
              const extension = path.extname(filename).toLowerCase();
              if (!['.webp', '.png'].includes(extension) || asset.source().length <= TARGET_BYTES) return;

              const input = Buffer.from(asset.source());
              const image = sharp(input, extension === '.webp' ? { animated: true } : undefined);
              const metadata = await image.metadata();
              const output =
                extension === '.webp'
                  ? await image.webp({
                      quality: metadata.hasAlpha ? 45 : 42,
                      effort: 6,
                      smartSubsample: true,
                    }).toBuffer()
                  : await image.png({
                      compressionLevel: 9,
                      palette: true,
                      colors: 128,
                      dither: 0.5,
                      effort: 10,
                    }).toBuffer();

              // Never replace an asset with a larger or invalid output.
              if (output.length < input.length) {
                compilation.updateAsset(filename, new sources.RawSource(output));
              }
            }),
          );
        },
      );
    });
  }
}

module.exports = OptimizeImagesWebpackPlugin;
