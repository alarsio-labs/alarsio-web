// Feature flags: a switch that hides half-built UI in a release. A flag is NEVER an
// authorization check. Row Level Security stays the boundary (rule 1); a flag that is off
// only means the screen is not drawn, and a flag that is on grants nothing.
// Every flag is off unless its EXPO_PUBLIC_FLAG_* variable is "1" or "true".

export type FlagName = 'AI_ASK';

export function parseFlags(env: Record<FlagName, string | undefined>): Record<FlagName, boolean> {
  const on = (v: string | undefined) => ['1', 'true'].includes(v?.trim().toLowerCase() ?? '');
  return { AI_ASK: on(env.AI_ASK) };
}

// Expo inlines an EXPO_PUBLIC_* value only when it is read as process.env.NAME, so
// these must not be destructured or read dynamically.
export const flags = parseFlags({
  AI_ASK: process.env.EXPO_PUBLIC_FLAG_AI_ASK,
});

export const isOn = (name: FlagName): boolean => flags[name];
