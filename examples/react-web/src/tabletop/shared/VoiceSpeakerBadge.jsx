import React from 'react';
import { isVoiceSpeaker, useVoiceSpeakers } from './useVoiceSpeakers';
import './voice-speaker.css';

export function VoiceSpeakerBadge({ id }) {
  const active = isVoiceSpeaker(useVoiceSpeakers(), id);
  return active ? (
    <span className="tt-voice-speaker-badge" role="img" aria-label="正在说话" />
  ) : null;
}
