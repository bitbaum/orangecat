'use client';

import { useState } from 'react';
import type { Speaker } from '@bitbaum/chatkit';
import { createListenSpeaker } from '@/services/voice/listen-speaker';

/** The Listen voice for a chat screen: one per screen, made once. */
export function useListenSpeaker(): Speaker {
  const [speaker] = useState(() => createListenSpeaker());
  return speaker;
}
