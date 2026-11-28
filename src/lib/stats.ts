// 靈驗率統計（藍圖 B）：只用使用者回饋的「準／不準」做彙總，不含任何個人資料。
export interface FeedbackRow {
  baseGua?: string; // "11_地天泰"
  questionType?: string;
  feedback?: string; // '準' | '不準' | undefined
}

export interface Tally {
  accurate: number; // 準
  inaccurate: number; // 不準
  total: number; // 有回饋的筆數
  rate: number; // accurate / total（0–1）
}

export interface PublicStats {
  minSample: number;
  totalFeedback: number;
  totalAccurate: number;
  /** 只含回饋數 ≥ minSample 的卦，鍵為卦序 1–64 */
  byGua: Record<string, Tally>;
  /** 只含回饋數 ≥ minSample 的問題類型 */
  byType: Record<string, Tally>;
}

export const MIN_SAMPLE = 10;

function tally(acc: number, inacc: number): Tally {
  const total = acc + inacc;
  return { accurate: acc, inaccurate: inacc, total, rate: total ? acc / total : 0 };
}

/** 全部彙總（後台用，不過濾樣本數） */
export function aggregate(rows: readonly FeedbackRow[]) {
  const gua = new Map<number, [number, number]>();
  const type = new Map<string, [number, number]>();
  let acc = 0;
  let inacc = 0;
  for (const r of rows) {
    if (r.feedback !== '準' && r.feedback !== '不準') continue;
    const hit = r.feedback === '準';
    hit ? acc++ : inacc++;
    const num = Number((r.baseGua ?? '').split('_')[0]);
    if (Number.isInteger(num) && num >= 1 && num <= 64) {
      const t = gua.get(num) ?? [0, 0];
      t[hit ? 0 : 1]++;
      gua.set(num, t);
    }
    if (r.questionType) {
      const t = type.get(r.questionType) ?? [0, 0];
      t[hit ? 0 : 1]++;
      type.set(r.questionType, t);
    }
  }
  return {
    overall: tally(acc, inacc),
    byGua: new Map([...gua].map(([k, [a, i]]) => [k, tally(a, i)])),
    byType: new Map([...type].map(([k, [a, i]]) => [k, tally(a, i)])),
  };
}

/** 可公開的版本：樣本數不足的類別不公開，避免誤導 */
export function toPublicStats(rows: readonly FeedbackRow[], minSample = MIN_SAMPLE): PublicStats {
  const a = aggregate(rows);
  const keep = <K,>(m: Map<K, Tally>) =>
    Object.fromEntries([...m].filter(([, t]) => t.total >= minSample).map(([k, t]) => [String(k), t]));
  return {
    minSample,
    totalFeedback: a.overall.total,
    totalAccurate: a.overall.accurate,
    byGua: keep(a.byGua),
    byType: keep(a.byType),
  };
}
