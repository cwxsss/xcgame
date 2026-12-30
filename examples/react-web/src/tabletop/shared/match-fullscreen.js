export const isFullscreen = () =>
  Boolean(document.fullscreenElement || document.webkitFullscreenElement);

export async function enterFullscreen() {
  const root = document.documentElement;
  if (root.requestFullscreen) {
    if (document.fullscreenEnabled === false) return false;
    await root.requestFullscreen({ navigationUI: 'hide' });
    return true;
  }
  if (
    !root.webkitRequestFullscreen ||
    document.webkitFullscreenEnabled === false
  )
    return false;

  // Older WebKit returns void and reports success or rejection by event.
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('webkitfullscreenchange', finish);
      root.removeEventListener('webkitfullscreenerror', finish);
      resolve(isFullscreen());
    };
    const timer = setTimeout(finish, 2000);
    document.addEventListener('webkitfullscreenchange', finish);
    root.addEventListener('webkitfullscreenerror', finish);
    try {
      root.webkitRequestFullscreen()?.then(finish, finish);
    } catch {
      finish();
    }
  });
}

export async function exitFullscreen() {
  if (isFullscreen())
    await (document.exitFullscreen || document.webkitExitFullscreen).call(
      document,
    );
}

// One instance per match, independent of board re-renders and socket reconnects.
export function createMatchFullscreen() {
  let session;
  const exit = () => exitFullscreen().catch(() => {});

  function stopRetry() {
    if (session) session.retry = false;
    document.removeEventListener('click', retry, true);
  }

  function retry(event) {
    if (!event.isTrusted) return;
    if (event.target.closest?.('.tt-fullscreen')) return stopRetry();
    if (!event.target.closest?.('.tt-main')) return;
    if (event.target.closest('a, .tt-floating-menu-btn, .tt-room-shade'))
      return;
    stopRetry();
    if (!isFullscreen()) attempt(session, false);
  }

  async function attempt(current, allowRetry) {
    const entered =
      navigator.userActivation?.isActive !== false &&
      (await enterFullscreen().catch(() => false));
    if (session !== current) {
      // A rejected start or a navigation can race the browser's response.
      if (entered && !session) exit();
    } else if (!entered && allowRetry && !current.finished) {
      current.retry = true;
      if (current.playing) document.addEventListener('click', retry, true);
    }
  }

  function leave() {
    if (!session) return;
    clearTimeout(session.timer);
    stopRetry();
    if (session.playing || !session.alreadyFull) exit();
    session = null;
  }

  function begin() {
    if (session) return;
    session = { alreadyFull: isFullscreen() };
    // A rejected multiplayer move does not necessarily produce a state update.
    session.timer = setTimeout(leave, 10000);
    if (!session.alreadyFull) attempt(session, true);
  }

  function sync(waiting, finished) {
    if (waiting) {
      if (session?.playing) leave();
      return;
    }
    if (!session && !finished) begin();
    session ??= {};
    clearTimeout(session.timer);
    session.playing = true;
    session.finished = finished;
    if (finished) stopRetry();
    else if (session.retry) document.addEventListener('click', retry, true);
  }

  return {
    begin,
    sync,
    leave,
    cancelStart() {
      if (!session?.playing) leave();
    },
  };
}
