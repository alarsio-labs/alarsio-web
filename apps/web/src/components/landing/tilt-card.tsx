"use client";

import type { PointerEvent, ReactNode } from "react";
import { tiltAt } from "@/lib/landing/tilt";

function lean(card: HTMLElement, rx: number, ry: number) {
  card.style.setProperty("--tilt-x", `${rx}deg`);
  card.style.setProperty("--tilt-y", `${ry}deg`);
}

// Leans towards the mouse (docs/DESIGN.md section 2). It only sets two CSS values; home.css
// ignores them on touch screens and under reduced motion.
export function TiltCard({ className, children }: { className: string; children: ReactNode }) {
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const { rx, ry } = tiltAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
    lean(e.currentTarget, rx, ry);
  };
  return (
    <div className={className} onPointerMove={follow} onPointerLeave={(e) => lean(e.currentTarget, 0, 0)}>
      {children}
    </div>
  );
}
