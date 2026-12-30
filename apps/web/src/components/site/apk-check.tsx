"use client";

import { useState } from "react";

type Labels = { summary: string; note: string; release: string; after: string; copy: string; copied: string };

// The pilot APK's checksum, folded away: most visitors never need it (docs/DESIGN.md 2b-i).
export function ApkCheck({ sha256, releaseUrl, labels }: { sha256: string; releaseUrl: string; labels: Labels }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sha256);
      setCopied(true);
    } catch {
      setCopied(false); // the checksum stays selectable, so it can be copied by hand
    }
  };
  return (
    <details className="dl-check">
      <summary>{labels.summary}</summary>
      <p>
        {labels.note} <a href={releaseUrl} className="pg-link">{labels.release}</a>
        {labels.after}
      </p>
      <code>{sha256}</code>
      <button type="button" onClick={copy} className="lp-pill lp-pill-line">
        {copied ? labels.copied : labels.copy}
      </button>
    </details>
  );
}
