// PostgREST returns at most 1000 rows a request (max_rows in supabase/config.toml), whatever
// .limit() asks for. Longer lists are read in pages; the query needs a unique order.
const PAGE = 1000;

type Read<T> = { data: T[] | null; error: unknown };

export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Read<T>>, limit = Infinity): Promise<Read<T>> {
  const all: T[] = [];
  while (all.length < limit) {
    const size = Math.min(PAGE, limit - all.length);
    const { data, error } = await page(all.length, all.length + size - 1);
    if (error || !data) return { data: null, error };
    all.push(...data);
    if (data.length < size) break;
  }
  return { data: all, error: null };
}
