type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

const currentDocument = () => document as FullscreenDocument;

export const isFullscreen = () => {
  const doc = currentDocument();
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
};

export const canRequestFullscreen = () => {
  const doc = currentDocument();
  const root = doc.documentElement as FullscreenElement;
  return typeof root.requestFullscreen === 'function'
    ? doc.fullscreenEnabled !== false
    : Boolean(root.webkitRequestFullscreen && doc.webkitFullscreenEnabled !== false);
};

export const requestFullscreen = async (): Promise<boolean> => {
  if (isFullscreen()) return true;

  const doc = currentDocument();
  const root = doc.documentElement as FullscreenElement;
  if (!canRequestFullscreen()) return false;

  if (root.requestFullscreen) {
    try {
      await root.requestFullscreen();
      return true;
    } catch {
      return false;
    }
  }

  // Legacy WebKit may return void and report the result only through events.
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      doc.removeEventListener('webkitfullscreenchange', finish);
      root.removeEventListener('webkitfullscreenerror', finish);
      resolve(isFullscreen());
    };
    const timer = setTimeout(finish, 2000);
    doc.addEventListener('webkitfullscreenchange', finish);
    root.addEventListener('webkitfullscreenerror', finish);
    try {
      root.webkitRequestFullscreen?.()?.then(finish, finish);
    } catch {
      finish();
    }
  });
};

export const exitFullscreen = async (): Promise<boolean> => {
  if (!isFullscreen()) return true;

  const doc = currentDocument();
  try {
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
    else return false;
    return true;
  } catch {
    return false;
  }
};

export function createRoomFullscreen() {
  type Session = { gameID?: string; alreadyFull: boolean; retry?: boolean; ended?: boolean };
  let session: Session | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stopRetry() {
    if (session) session.retry = false;
    document.removeEventListener('click', retry, true);
  }

  function retry(event: MouseEvent) {
    if (!event.isTrusted || !(event.target instanceof Element) || !session) return;
    if (event.target.closest('.fullscreen-button')) return stopRetry();
    if (!event.target.closest('.room') || event.target.closest('a, .room-menu-dock')) return;
    stopRetry();
    void attempt(session, false);
  }

  async function attempt(current: Session, allowRetry: boolean) {
    const entered = navigator.userActivation?.isActive !== false && (await requestFullscreen());
    if (current !== session) {
      if (entered && !session) void exitFullscreen();
    } else if (!entered && allowRetry && !current.ended) {
      current.retry = true;
      if (current.gameID) document.addEventListener('click', retry, true);
    }
  }

  function leave() {
    if (!session) return;
    clearTimeout(timer);
    stopRetry();
    if (session.gameID || !session.alreadyFull) void exitFullscreen();
    session = undefined;
  }

  function begin() {
    if (session) return;
    session = { alreadyFull: isFullscreen() };
    timer = setTimeout(leave, 10000);
    if (!session.alreadyFull) void attempt(session, true);
  }

  function sync(gameID: string | undefined, ended: boolean) {
    if (!gameID) {
      if (session?.gameID) leave();
      return;
    }
    if (session?.gameID && session.gameID !== gameID) {
      stopRetry();
      session = undefined;
    }
    if (!session && !ended) begin();
    session ??= { alreadyFull: isFullscreen() };
    clearTimeout(timer);
    session.gameID = gameID;
    session.ended = ended;
    if (ended) stopRetry();
    else if (session.retry) document.addEventListener('click', retry, true);
  }

  return { begin, sync, leave };
}
