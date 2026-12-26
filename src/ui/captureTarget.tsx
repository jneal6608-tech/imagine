import { createContext, useContext } from 'react';
import type { Entry } from '../types';

/** Lets the Answer screen know when any capture (voice, writing, photo, video...) is saved. */
export const CaptureTargetContext = createContext<(entry: Entry) => void>(() => undefined);

export function useCaptureTarget() {
  return useContext(CaptureTargetContext);
}
