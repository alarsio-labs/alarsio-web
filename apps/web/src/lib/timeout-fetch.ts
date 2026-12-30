// fetch has no time limit of its own, so a Supabase call that never answers would
// hang the page. File transfers get longer than reads and writes.
export const timeoutFetch: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const limit = AbortSignal.timeout(url.includes("/storage/v1/") ? 60_000 : 20_000);
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
};
