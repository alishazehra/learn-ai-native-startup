export type DownloadMedia = (mediaId: string) => Promise<{ ok: boolean; bytes?: Uint8Array; contentType?: string; error?: string }>;

export function createGraphMediaDownloader(opts: { token: string; fetchFn?: typeof fetch; baseUrl?: string }): DownloadMedia {
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.baseUrl ?? "https://graph.facebook.com/v21.0";
  return async (mediaId: string) => {
    try {
      // Step 1: get media URL
      const metaRes = await fetchFn(`${base}/${encodeURIComponent(mediaId)}`, { headers: { authorization: `Bearer ${opts.token}` } });
      if (!metaRes.ok) return { ok: false, error: `meta_${metaRes.status}` };
      const meta: any = await metaRes.json();
      const url = meta?.url;
      if (!url) return { ok: false, error: "missing_url" };
      // Step 2: download bytes
      const binRes = await fetchFn(url, { headers: { authorization: `Bearer ${opts.token}` } });
      if (!binRes.ok) return { ok: false, error: `download_${binRes.status}` };
      const bytes = new Uint8Array(await binRes.arrayBuffer());
      const contentType = binRes.headers.get("content-type") ?? undefined;
      return contentType ? { ok: true, bytes, contentType } : { ok: true, bytes };
    } catch (e: any) {
      return { ok: false, error: String(e?.message ?? e) };
    }
  };
}
