import { afterEach, describe, expect, it, vi } from "vitest";
import { searchShortcut } from "./search-shortcut";

type Listener = (e: unknown) => void;

function setup() {
  const listeners = new Set<Listener>();
  vi.stubGlobal("window", {
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l)
  });
  const click = vi.fn();
  const cleanup = searchShortcut({ click } as unknown as HTMLAnchorElement);
  const press = (keys: Record<string, unknown>) => {
    const preventDefault = vi.fn();
    for (const l of listeners) l({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, key: "k", preventDefault, ...keys });
    return preventDefault;
  };
  return { click, press, cleanup, listeners };
}

afterEach(() => vi.unstubAllGlobals());

describe("searchShortcut", () => {
  it("follows the link on Ctrl+K and Cmd+K, and keeps the browser's own search box shut", () => {
    const { click, press } = setup();
    expect(press({ ctrlKey: true })).toHaveBeenCalledOnce();
    expect(press({ metaKey: true, key: "K" })).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("leaves every other key alone, and a keydown with no key from autofill", () => {
    const { click, press } = setup();
    for (const keys of [{}, { ctrlKey: true, key: "j" }, { ctrlKey: true, shiftKey: true }, { ctrlKey: true, altKey: true }, { ctrlKey: true, key: undefined }]) {
      expect(press(keys)).not.toHaveBeenCalled();
    }
    expect(click).not.toHaveBeenCalled();
  });

  it("stops listening when the link goes away, and does nothing without a link", () => {
    const { cleanup, listeners } = setup();
    cleanup?.();
    expect(listeners.size).toBe(0);
    expect(searchShortcut(null)).toBeUndefined();
  });
});
