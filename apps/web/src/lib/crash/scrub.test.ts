import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrubEvent, scrubMessage } from "./scrub";

// An event that carries everything the scrubber must drop.
const hostile = {
  type: undefined,
  event_id: "abc",
  timestamp: 1,
  platform: "javascript",
  level: "error",
  release: "1.2.3",
  environment: "production",
  server_name: "host-1",
  transaction: "/workers/ramesh",
  user: { id: "u1", email: "owner@firm.in", ip_address: "1.2.3.4" },
  request: { url: "https://alarsio.com/workers?name=Ramesh", query_string: "name=Ramesh", data: { phone: "9876543210" }, cookies: { sb: "x" }, headers: { cookie: "sb=x" } },
  breadcrumbs: [{ message: "tapped Ramesh" }],
  contexts: { device: { model: "Redmi", device_id: "d1" }, os: { name: "Android" } },
  tags: { worker: "Ramesh" },
  extra: { phone: "9876543210" },
  exception: {
    values: [{
      type: "TypeError",
      value: "Cannot read name of 9876543210 or owner@firm.in",
      mechanism: { type: "generic", handled: false, data: { url: "https://alarsio.com/?token=1" } },
      stacktrace: {
        frames: [{
          filename: "https://alarsio.com/_next/app.js?token=secret#x",
          abs_path: "https://alarsio.com/_next/app.js?token=secret",
          function: "render", lineno: 3, colno: 4, in_app: true,
          vars: { workerName: "Ramesh" }, context_line: "const name = 'Ramesh'", pre_context: ["a"], post_context: ["b"]
        }]
      }
    }]
  }
} as unknown as ErrorEvent;

describe("scrubEvent", () => {
  const out = scrubEvent(hostile)!;
  const json = JSON.stringify(out);

  it("keeps the type, stack position and app version", () => {
    expect(out.release).toBe("1.2.3");
    expect(out.exception?.values?.[0]).toMatchObject({ type: "TypeError", mechanism: { type: "generic", handled: false } });
    expect(out.exception?.values?.[0]?.stacktrace?.frames?.[0]).toMatchObject({ function: "render", lineno: 3, colno: 4, in_app: true });
  });

  it("drops request, user, breadcrumbs, contexts, tags, extra and host", () => {
    for (const key of ["request", "user", "breadcrumbs", "contexts", "tags", "extra", "server_name", "transaction"]) {
      expect(out).not.toHaveProperty(key);
    }
  });

  it("leaves no query string, phone, email, name or source line anywhere", () => {
    for (const secret of ["token", "9876543210", "owner@firm.in", "Ramesh", "abs_path", "vars", "context_line", "ip_address", "device_id"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("drops an event with no exception, such as a free-text message", () => {
    expect(scrubEvent({ type: undefined, message: "Ramesh 9876543210" } as ErrorEvent)).toBeNull();
  });
});

describe("scrubMessage", () => {
  it("masks emails and phone-like numbers", () => {
    expect(scrubMessage("Call +91 98765 43210 or a@b.in")).toBe("Call [number] or [email]");
  });

  it("cuts a database row detail to nothing", () => {
    expect(scrubMessage("duplicate key: Key (phone)=(9876543210) already exists")).toBeUndefined();
  });

  it("caps the length", () => {
    expect(scrubMessage("x".repeat(500))).toHaveLength(200);
  });
});
