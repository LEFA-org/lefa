// 作品のライセンス名 (ja) — 一覧・アドレスは apps/api/src/lib/licenses.ts、表示は components/LicenseBadge。Creative Commons の名前は翻訳しない表記なのでそのまま使う
import type { Catalog } from '..';

export const license: Catalog = {
  'All rights reserved': '全著作権所有',
  'CC BY 4.0': 'CC BY 4.0',
  'CC BY-SA 4.0': 'CC BY-SA 4.0',
  'CC BY-NC 4.0': 'CC BY-NC 4.0',
  'CC BY-NC-SA 4.0': 'CC BY-NC-SA 4.0',
  'CC BY 2.0': 'CC BY 2.0',
  'CC0 (public domain)': 'CC0（パブリックドメイン）',
  'License text': 'ライセンス全文',
};
