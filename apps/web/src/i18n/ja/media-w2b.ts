// Media Lab · 結果をアカウントに保管する (ja, W2B · ML-027) — components/media/SavedOutput, routes/studio-media-project-{job,exports}, JobGrid · MyMedia · ProjectActions, lib/media-outputs(-config)
import type { Catalog } from '..';

export const mediaW2b: Catalog = {
  'Where it’s kept': '保管場所', 'On this device': 'このデバイス',
  'Saved to your account · expires {date}': 'アカウントに保管済み · {date}に削除されます', 'Not saved to your account': 'アカウントには保管されていません',
  'Save to my account': 'アカウントに保管', 'Saved to your account': 'アカウントに保管しました',
  'Saving to your account… {pct}%': 'アカウントに保管しています… {pct}%', 'Saving to your account': 'アカウントに保管しています',
  'Delete from my account': 'アカウントから削除', 'Deleted from your account': 'アカウントから削除しました',
  'Delete the copy in your account?': 'アカウントに保管したコピーを削除しますか？',
  'The saved copy is removed now. A file on this device stays where it is.': '保管したコピーはすぐに削除されます。このデバイスにあるファイルはそのまま残ります。',
  'Make it again on this device to save a copy to your account.': 'アカウントにコピーを保管するには、このデバイスでもう一度作ってください。',
  'Only you can download it, from any device. There’s no public link.': 'どのデバイスからでも、ダウンロードできるのはあなただけです。公開リンクはありません。',
  'Saving is optional. Saved copies are kept for {n} days and only you can download them.': '保管するかどうかは選べます。保管したコピーは{n}日間残り、ダウンロードできるのはあなただけです。',
  '{left} of {total} left in your account': 'アカウントの容量{total}のうち残り{left}',
  'A copy is saved to your account until {date}. Only you can download it.': 'コピーは{date}までアカウントに保管されます。ダウンロードできるのはあなただけです。',
  'Copies you save to your account are kept for {n} days.': 'アカウントに保管したコピーは{n}日間残ります。',
  'It’s removed from this list, from this device and from your account. It still counts toward this month’s limit.': 'この一覧、このデバイス、アカウントのすべてから削除されます。今月の上限の回数には含まれたままです。',
  'Copies saved to your account stay until they expire or you delete them in Media › Exports.': 'アカウントに保管したコピーは、保管期間が終わるか、メディア › 書き出しで削除するまで残ります。',
  'This file is larger than {max}, so it can’t be saved to your account. Download it instead.': 'このファイルは{max}より大きいため、アカウントに保管できません。代わりにダウンロードしてください。',
  'You’ve saved {count} files, which is the most you can keep. Delete one from your account first.': '保管できるファイルは{count}件までで、上限に達しています。先にアカウントから1件削除してください。',
  'Your account storage is full. {left} left, and this file is {size}. Delete a saved file first.': 'アカウントの容量が足りません。残りは{left}、このファイルは{size}です。先に保管したファイルを削除してください。',
  'Choose a file to save.': '保管するファイルを選んでください。',
  'That file doesn’t match this export. Download it and make it again.': 'この書き出しと一致しないファイルです。ダウンロードしてから、もう一度作ってください。',
  'You’re doing that too often — wait a little and try again.': '操作が多すぎます。少し待ってからもう一度お試しください。',
};
