import { timeoutFetch } from '../timeout-fetch';

const realFetch = globalThis.fetch;

// A server that never answers: only the abort ends the call.
const silent = jest.fn(
  (_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }),
);

beforeEach(() => {
  jest.useFakeTimers();
  globalThis.fetch = silent as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = realFetch;
});

it.each([
  ['https://example.test/rest/v1/sites', 30_000],
  ['https://example.test/storage/v1/object/photos/a.jpg', 120_000],
])('gives up on %s', async (url, ms) => {
  const call = expect(timeoutFetch(url)).rejects.toThrow('aborted');
  await jest.advanceTimersByTimeAsync(ms);
  await call;
});

it("still obeys the caller's own signal", async () => {
  const caller = new AbortController();
  const call = expect(timeoutFetch('https://example.test', { signal: caller.signal })).rejects.toThrow('aborted');
  caller.abort();
  await call;
});
