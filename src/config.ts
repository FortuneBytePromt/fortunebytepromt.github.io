// 全站設定。這裡的 ID 都是會公開出現在網頁原始碼的識別碼，不是密鑰。
export const SITE = {
  name: 'FortuneByte',
  url: 'https://fortunebytepromt.github.io',
  title: 'FortuneByte — 易經數字卦占卜',
  description:
    'FortuneByte 易經數字卦占卜：輸入問題與三個數字起卦，取得本卦、之卦、互卦與覆卦，並以白話解讀卦辭與爻辭。',
  contactEmail: 'fortunebytepromt@gmail.com',
  defaultOgImage: '/og-default.png',
  /** Google Analytics 4 評估 ID（例 G-XXXXXXXXXX），空字串＝不載入 */
  gaId: '',
  /** Google Search Console HTML 標記驗證碼，空字串＝不輸出 */
  gscVerification: '',
  /** AdSense 自動廣告 */
  adsenseClient: 'ca-pub-5479456509868941',
} as const;

export interface NavItem {
  href: string;
  label: string;
}

export const NAV: NavItem[] = [
  { href: '/fortune.html', label: '占卜' },
  { href: '/gua/index.html', label: '六十四卦' },
  { href: '/daily.html', label: '每日一卦' },
  { href: '/articles.html', label: '文章' },
  { href: '/stats.html', label: '靈驗率' },
];

export const FOOTER_NAV: NavItem[] = [
  { href: '/about.html', label: '關於與方法' },
  { href: '/books.html', label: '學習資源' },
  { href: '/articles/guide.html', label: '使用指南' },
];
