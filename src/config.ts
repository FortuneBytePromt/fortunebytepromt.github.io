// 全站設定。這裡的 ID 都是會公開出現在網頁原始碼的識別碼，不是密鑰。
export const SITE = {
  name: 'FortuneByte',
  url: 'https://fortunebytepromt.github.io',
  title: 'FortuneByte — 易經數字卦占卜',
  description:
    'FortuneByte 易經數字卦占卜：輸入問題與三個數字起卦，取得本卦、之卦、互卦與覆卦，並以白話解讀卦辭與爻辭。',
  contactEmail: 'fortunebytepromt@gmail.com',
  threadsUrl: 'https://www.threads.com/@fortunebytepromt',
  defaultOgImage: '/og-default.png',
  /** Google Analytics 4 評估 ID（例 G-XXXXXXXXXX），空字串＝不載入 */
  gaId: 'G-BTPBC6DW3E',
  /** Google Search Console HTML 標記驗證碼，空字串＝不輸出 */
  gscVerification: '',
  /** AdSense 自動廣告 */
  adsenseClient: 'ca-pub-5479456509868941',
  /** 站內 AI 解卦的 Cloudflare Worker 網址（見 backend/README-deploy.md）；空字串＝改用「複製提示詞到 ChatGPT」 */
  workerUrl: 'https://fortunebyte-interpret.fortunebytepromt.workers.dev',
  /** 互動占卜的問題分類 API（頁面在背景呼叫；分類提示詞留在伺服器端，不在此 repo） */
  classifyUrl: 'https://fortune.fortunebytepromt.workers.dev/api/classify',
  /** 意見回饋表單（沿用舊站） */
  feedbackForm: 'https://forms.gle/LfKNxZ1Qpym4exgq6',
} as const;

export const QUESTION_TYPES = ['工作', '感情', '健康', '財運', '學業', '家庭', '人際', '運勢', '生活', '其他'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
/** 需要顯示「請諮詢專業人士」引導的問題類型（藍圖 G） */
export const SENSITIVE_TYPES: readonly string[] = ['健康', '財運'];

export interface NavItem {
  href: string;
  label: string;
}

export const NAV: NavItem[] = [
  { href: '/fortune.html', label: '占卜' },
  { href: '/interactive.html', label: '互動占卜' },
  { href: '/gua/index.html', label: '六十四卦' },
  { href: '/daily.html', label: '每日一卦' },
  { href: '/ziwei.html', label: '紫微排盤' },
  { href: '/articles.html', label: '文章' },
  { href: '/stats.html', label: '靈驗率' },
];

export const FOOTER_NAV: NavItem[] = [
  { href: '/phone.html', label: '放進手機' },
  { href: '/about.html', label: '關於與方法' },
  { href: '/books.html', label: '學習資源' },
  { href: '/articles/guide.html', label: '使用指南' },
];
