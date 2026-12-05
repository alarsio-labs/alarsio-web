// What the signed-in user may open, handed down from the access gate (ADR-050).
// Owner: Identity (Manish). The tabs and the Home tab read it to pick the shell.
//
// Outside the gate it reads 'capture', so a screen rendered alone keeps the full app.

import { createContext, useContext } from 'react';

import type { CaptureAccess } from './role';

export const CaptureAccessContext = createContext<CaptureAccess>('capture');

export function useAccess(): CaptureAccess {
  return useContext(CaptureAccessContext);
}
