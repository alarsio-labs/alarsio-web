// A stand-in for the navigation object that LeaveGuard listens to, so a test can press Back.

export function fakeNavigation() {
  let listener: ((e: { preventDefault: () => void; data: { action: unknown } }) => void) | null = null;
  const nav = {
    dispatch: jest.fn(),
    addListener: jest.fn((_name: string, cb: NonNullable<typeof listener>) => {
      listener = cb;
      return () => undefined;
    }),
    /** Presses Back; returns true when the guard stopped it. */
    back: () => {
      const e = { preventDefault: jest.fn(), data: { action: { type: 'GO_BACK' } } };
      listener?.(e);
      return e.preventDefault.mock.calls.length > 0;
    },
  };
  return nav;
}
