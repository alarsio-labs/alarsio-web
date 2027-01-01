"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { WEEKDAYS, describeDay, levelOf, monthLabels, sampleSeason, seasonStats, shortDate } from "@/lib/landing/sample-site";

// A season of one sample site, one square per day (docs/DESIGN.md v2.1, section 2). Tap or
// hover a day to read it; with the keyboard, Tab reaches the grid once and the arrow keys move
// a day (up/down) or a week (left/right). Plain DOM and CSS: no canvas, no chart library.
export function SeasonHeatmap() {
  const days = useMemo(() => sampleSeason(), []);
  const stats = useMemo(() => seasonStats(days), [days]);
  const months = useMemo(() => monthLabels(days), [days]);
  const lastWorked = useMemo(() => days.reduce((at, d, i) => (d.worked ? i : at), 0), [days]);
  // One row per week: the grid role needs rows, and a week is one column of squares.
  const weeks = useMemo(() => Array.from({ length: Math.ceil(days.length / 7) }, (_, w) => days.slice(w * 7, w * 7 + 7)), [days]);
  const [active, setActive] = useState(lastWorked);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (to: number) => {
    const i = Math.max(0, Math.min(days.length - 1, to));
    setActive(i);
    cells.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    move(active + step);
  };
  const day = days[active];

  return (
    <div className="hm-heat">
      <dl className="hm-heat-stats">
        <div>
          <dt>Busiest day</dt>
          <dd>
            <span>{stats.busiest ? `${stats.busiest.present} present` : "—"}</span>
            <p>{stats.busiest ? shortDate(stats.busiest.date) : ""}</p>
          </dd>
        </div>
        <div>
          <dt>Average present</dt>
          <dd>
            <span>{stats.averagePresent} a day</span>
            <p>over {stats.workedDays} working days</p>
          </dd>
        </div>
        <div>
          <dt>Reports in a row</dt>
          <dd>
            <span>{stats.longestReportRun} days</span>
            <p>longest run, Sundays skipped</p>
          </dd>
        </div>
      </dl>

      <div className="hm-heat-scroll">
        <div className="hm-heat-months" aria-hidden="true">
          {months.map((m) => (
            <span key={m.week} style={{ gridColumn: m.week + 1 }}>{m.label}</span>
          ))}
        </div>
        <div className="hm-heat-body">
          <div className="hm-heat-days" aria-hidden="true">
            {WEEKDAYS.map((name) => <span key={name}>{name}</span>)}
          </div>
          <div className="hm-heat-grid" role="grid" aria-label="Sample site: one square per day" onKeyDown={onKey}>
            {weeks.map((week, w) => (
              <div key={w} role="row" className="hm-heat-week">
                {week.map((d, k) => {
                  const i = w * 7 + k;
                  return (
                    <button
                      key={d.date}
                      ref={(el) => {
                        cells.current[i] = el;
                      }}
                      type="button"
                      role="gridcell"
                      tabIndex={i === active ? 0 : -1}
                      className="hm-cell"
                      data-level={levelOf(d)}
                      data-active={i === active ? "" : undefined}
                      data-flag={d.worked && !d.approved ? "" : undefined}
                      aria-label={describeDay(d)}
                      onClick={() => setActive(i)}
                      onMouseEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="hm-heat-foot">
        <p className="hm-heat-day" aria-live="polite">{day ? describeDay(day) : ""}</p>
        <p className="hm-heat-legend" aria-hidden="true">
          Fewer <i data-level="0" /><i data-level="1" /><i data-level="2" /><i data-level="3" /><i data-level="4" /> More
          <i data-level="2" data-flag="" /> Not approved
        </p>
      </div>
    </div>
  );
}
