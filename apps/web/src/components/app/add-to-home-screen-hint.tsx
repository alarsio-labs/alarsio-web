"use client";

import { useState, useSyncExternalStore } from "react";
import { INSTALL_HINT_KEY, shouldShowInstallHint } from "@/lib/install-hint";

// Nothing changes after the page loads, so there is nothing to subscribe to.
const subscribe = () => () => {};

function readDevice() {
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(INSTALL_HINT_KEY) === "1";
  } catch {
    // Private browsing can block storage: show the hint, it will return next visit.
  }
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return shouldShowInstallHint({ userAgent: navigator.userAgent, standalone, dismissed });
}

// A one-line hint for signed-in people on iPhone Safari: how to put Alarsio on the Home Screen.
// Safari has no install button, so the steps are the only way people find it.
export function AddToHomeScreenHint() {
  const [closed, setClosed] = useState(false);
  const show = useSyncExternalStore(subscribe, readDevice, () => false);
  if (!show || closed) return null;

  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(INSTALL_HINT_KEY, "1");
    } catch {
      // Not saved: the hint shows again next visit.
    }
  };

  return (
    <div className="a2hs" role="note">
      <p>
        Add Alarsio to your Home Screen: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
      </p>
      <button type="button" onClick={close} aria-label="Close this hint">
        Close
      </button>
    </div>
  );
}
