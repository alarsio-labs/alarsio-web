// fetch has no time limit of its own, so a half-dead signal can leave a call
// waiting and hold up the sync behind it. A call cut off here is retried like any
// other lost connection. File transfers get longer, for a weak signal.
// React Native has no AbortSignal.timeout or AbortSignal.any.
export const timeoutFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, String(input).includes('/storage/v1/') ? 120_000 : 30_000);
  if (init?.signal?.aborted) abort();
  init?.signal?.addEventListener('abort', abort);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
};
