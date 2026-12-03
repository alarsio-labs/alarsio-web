// When to show the "Add to Home Screen" hint: only in Safari on an iPhone or iPad, only if the
// site is not already running from the Home Screen, and only until the person closes it.

export const INSTALL_HINT_KEY = "alarsio-a2hs-dismissed";

type Device = { userAgent: string; standalone: boolean; dismissed: boolean };

export function shouldShowInstallHint({ userAgent, standalone, dismissed }: Device): boolean {
  if (standalone || dismissed) return false;
  if (!/iPhone|iPad|iPod/.test(userAgent)) return false;
  // Chrome, Firefox, Edge and Opera on iOS add their own token; only real Safari is Safari/ without one.
  return /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(userAgent);
}
