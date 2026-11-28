// 首頁「今日一卦」卡片：在瀏覽器依台灣日期計算（靜態網站也會每天更新）。
import { dailyReading, taipeiDate } from '../lib/daily';
import { guaciBody } from '../lib/iching';
import Glyph from '../components/react/Glyph';

export default function DailyCard() {
  const date = taipeiDate();
  const { base } = dailyReading(date);
  const [, m, d] = date.split('-').map(Number);
  const nn = String(base.num).padStart(2, '0');

  return (
    <aside aria-label="今日一卦" className="card card-lg daily-card">
      <div className="daily-head">
        <span className="eyebrow">今日一卦</span>
        <span className="muted">
          {m} 月 {d} 日
        </span>
      </div>
      <div className="daily-body">
        <Glyph num={base.num} />
        <div className="daily-name">
          <span className="muted">第 {base.num} 卦</span>
          <span className="daily-title">{base.name}</span>
        </div>
      </div>
      <p className="daily-guaci">{guaciBody(base)}</p>
      <div className="btn-row">
        <a href={`/gua/${nn}.html`} className="btn btn-sm">
          閱讀此卦
        </a>
        <a href="/daily.html" className="btn btn-sm">
          每日一卦
        </a>
      </div>
    </aside>
  );
}
