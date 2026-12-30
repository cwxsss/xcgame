// Chromium rejects Browser.setWindowBounds in fullscreen. Emulate the display
// without resizing the outer window or leaving the match's fullscreen mode.
const displays = new WeakMap();
async function resizeTable(page, width, height, mobile = false) {
  if (!displays.has(page))
    displays.set(page, await page.context().newCDPSession(page));
  await displays.get(page).send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    screenWidth: width,
    screenHeight: height,
    deviceScaleFactor: 1,
    mobile,
    screenOrientation: {
      type: width > height ? 'landscapePrimary' : 'portraitPrimary',
      angle: width > height ? 90 : 0,
    },
  });
  await page.waitForFunction(
    ([w, h]) => innerWidth === w && innerHeight === h,
    [width, height],
    { timeout: 3000 },
  );
}

module.exports = { resizeTable };
