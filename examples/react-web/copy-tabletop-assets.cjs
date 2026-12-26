const { copyFileSync, mkdirSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');

// Windows can reject recursive cpSync when source and output are on different volumes.
function copyAsset(source, output) {
  if (!statSync(source).isDirectory()) {
    copyFileSync(source, output);
    return;
  }
  mkdirSync(output, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    copyAsset(path.join(source, entry.name), path.join(output, entry.name));
  }
}

// These files are selected dynamically in the browser, so Parcel cannot
// discover them from imports. Keep their existing public URLs in the build.
function copyTabletopAssets(outputDirectory) {
  const tabletop = path.join(__dirname, 'src', 'tabletop');
  const assets = [
    ['manifest.json', 'manifest.json'],
    ['icon-192.png', 'icon-192.png'],
    ['icon-512.png', 'icon-512.png'],
    ['games/splendor/assets/audio', 'audio/common'],
    ['shared/assets/audio/poker', 'audio/poker'],
    ['games/doudizhu/assets/audio', 'audio/poker'],
    ['games/guandan/assets/audio/bg_gd.mp3', 'audio/poker/bg_gd.mp3'],
    ['games/mahjong/assets/audio', 'audio/mahjong'],
    ['games/niuniu/assets/audio', 'audio/niuniu'],
    ['games/doudizhu/assets/cards', 'images/doudizhu'],
    ['games/mahjong/assets/images', 'images/mahjong'],
    ['games/niuniu/assets/images', 'images/niuniu'],
  ];

  for (const [source, destination] of assets) {
    const output = path.join(outputDirectory, destination);
    mkdirSync(path.dirname(output), { recursive: true });
    copyAsset(path.join(tabletop, source), output);
  }
}

if (require.main === module) {
  copyTabletopAssets(
    path.resolve(process.argv[2] || path.join(__dirname, 'dist/tabletop')),
  );
}

module.exports = { copyTabletopAssets };
