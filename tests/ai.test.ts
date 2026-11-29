import { describe, expect, it } from 'vitest';
import { cleanAiText } from '../src/lib/ai';

describe('cleanAiText：純文字顯示前清掉 Markdown', () => {
  it('移除粗體記號', () => {
    expect(cleanAiText('**上六：龍戰于野。**')).toBe('上六：龍戰于野。');
    expect(cleanAiText('考試**「通過的機率頗高」**')).toBe('考試「通過的機率頗高」');
  });

  it('行首項目符號換成 •，保留縮排', () => {
    expect(cleanAiText('*   **白話：** 龍在荒野中交戰\n  - 義理：陰極')).toBe('• 白話： 龍在荒野中交戰\n  • 義理：陰極');
  });

  it('移除標題井號', () => {
    expect(cleanAiText('## 📘 本卦解析\n內容')).toBe('📘 本卦解析\n內容');
  });

  it('不動一般內容：編號、乘號、句中的減號與星號', () => {
    const s = '1. 謹慎克制\n64 × 6 = 384\n吉-凶之間\n5*3 不是清單';
    expect(cleanAiText(s)).toBe(s);
  });

  it('串流中途的半個記號也不會殘留成怪字', () => {
    expect(cleanAiText('建議：**拒')).toBe('建議：拒');
    expect(cleanAiText('')).toBe('');
  });
});
