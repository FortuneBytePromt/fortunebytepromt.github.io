// 呼叫 Cloudflare Worker 串流取得 AI 解卦（PR #3 的前端邏輯移植）。

/**
 * 頁面以純文字（white-space: pre-wrap）顯示解卦。模型偶爾仍會輸出 Markdown，
 * 這裡清掉粗體記號、標題井號，並把行首的 * / - 項目符號換成「•」。串流中途呼叫也安全。
 */
export function cleanAiText(text: string): string {
  return text
    .replace(/\*\*|__/g, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^([ \t]*)[*-][ \t]+/gm, '$1• ');
}
export type StreamResult =
  | { ok: true; text: string }
  /** text：串流途中斷線時，已經收到的前半段（reason 為 'network'） */
  | { ok: false; reason: 'unauthorized' | 'limit' | 'network' | 'server'; status?: number; text?: string };

export async function streamInterpretation(
  workerUrl: string,
  idToken: string,
  payload: unknown,
  onChunk: (fullTextSoFar: string) => void,
  signal?: AbortSignal,
): Promise<StreamResult> {
  let res: Response;
  try {
    res = await fetch(workerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, payload }),
      signal,
    });
  } catch {
    return { ok: false, reason: 'network' };
  }
  if (res.status === 401) return { ok: false, reason: 'unauthorized', status: 401 };
  if (res.status === 429) return { ok: false, reason: 'limit', status: 429 };
  if (!res.ok || !res.body) return { ok: false, reason: 'server', status: res.status };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      // 途中斷線（手機換網路、切到背景太久等）：把已收到的部分交還給畫面，不要讓它停在「解卦中」
      return { ok: false, reason: 'network', ...(text ? { text } : {}) };
    }
    if (chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
    onChunk(text);
  }
  return { ok: true, text };
}
