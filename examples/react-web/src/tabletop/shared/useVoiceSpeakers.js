import { useEffect, useState } from 'react';

function normalize(ids) {
  return new Set(Array.isArray(ids) ? ids.map((id) => String(id)) : []);
}

/**
 * Reads the room-wide speaking roster emitted by VoicePanel. The event is
 * deliberately DOM-based so game boards do not need to know how voice is
 * transported or rendered.
 */
export function useVoiceSpeakers() {
  const [speakers, setSpeakers] = useState(() =>
    normalize(typeof window !== 'undefined' ? window.__ttVoiceSpeakers : []),
  );

  useEffect(() => {
    const update = (event) => {
      const ids = event?.detail;
      setSpeakers(normalize(Array.isArray(ids) ? ids : ids?.ids));
    };
    window.addEventListener('tt-voice-speakers', update);
    return () => window.removeEventListener('tt-voice-speakers', update);
  }, []);

  return speakers;
}

export function isVoiceSpeaker(speakers, id) {
  return speakers?.has(String(id)) ?? false;
}
