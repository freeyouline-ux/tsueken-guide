# 花束 シーズンノート：データ更新版

## 開き方

1. ZIPをフォルダーに展開します。
2. Windowsでは `start-local.bat` をダブルクリックします。
3. ブラウザーでサイトが開きます。起動したウィンドウは開いたままにしてください。
4. 終了するときは起動ウィンドウで Ctrl+C を押します。

HTMLを直接ダブルクリックすると、ブラウザーの制限でJSONを読み込めません。
ポート8765が使用中なら、PowerShellで `./Start-Local.ps1 -Port 8766` を実行できます。

公開時は `index.html`・`app.js`・`styles.css`・`data` フォルダーを、同じ構成のまま静的Webサーバーへ配置してください。
データベースやビルド処理は不要です。GitHub Pagesにもそのまま配置できます。
サブフォルダー配下への配置にも対応しています。

## 更新するファイル

| ファイル | 内容 |
|---|---|
| `data/site-config.json` | シーズン名・開始日・日数の起算方法 |
| `data/timeline.json` | ダンジョン・機能解放などのシーズン予定 |
| `data/recurring-events.json` | 秘宝大作戦・ビンゴなどの定期イベント、周期、報酬、開催履歴 |
| `data/skills.json` | スキル名・効果・種類・ランク別数値・個別範囲データ |
| `data/classes.json` | 職業名・○次職・前職・職業ごとのスキルID |
| `data/skill-growth.json` | スキル固定値の成長曲線・キャラクターランク対応 |
| `data/skill-range-shapes.json` | マス目の共通形状。通常の内容更新では変更不要 |
| `data/equipment-options.json` | サブオプションの効果・初期値・祝福上限値・登場シーズン |
| `data/equipment-sets.json` | セット名・登場シーズン・2部位／4部位効果 |
| `data/destiny.json` | 運命探しの確率・天井・商人・料理・印の表と説明 |

画面の配置や動作を変える場合だけ `index.html`・`styles.css`・`app.js` を編集します。
JSONはUTF-8で保存し、更新後にブラウザーを再読み込みしてください。読み込み時のキャッシュは使用しません。

## よくある更新

### シーズン開始日を確定日へ変更

`data/site-config.json` の `starts` の日付を変更します。
例えば花束のS6開始日が確定したら、`"S6": "2027-09-13"` の日付を更新します。花束のS7開始日も `starts` で設定します。
ほかのサーバーで開始日が確定したら、`data/servers.json` の該当サーバーの `seasonStarts` に追加します。
S6開始日が未確定の場合は、`forecastSeasons.S6` の基準サーバーとS5開始日を比較して予測します。

### イベントを追加

`data/timeline.json` の配列に、既存のイベントをコピーして追加します。

```json
{
  "id": 1001,
  "season": "S6",
  "day": 28,
  "name": "イベント名",
  "type": "ダンジョン",
  "level": null,
  "power": [420000000, 510000000, 610000000, 900000000, "X"],
  "note": "解放条件",
  "provisional": false
}
```

`id` は既存と重複しない番号にします。戦力はK/M/Bでなく通常の数値で入力します。
`power` はノーマル・ハード・ナイトメア・ヘル・アビスの順です。
`null` は未掲載、`"X"` は対象外、`"－"` は制限なしを表します。
日数指定のない転職条件は `day` を `null` にします。
定期イベントは `timeline.json` に追加せず、`recurring-events.json` で管理します。

既存日程は引き継いでいます。S0・S1の `day` はサーバー開設日起算、S2以降は各シーズン開始日起算です。
起算日を変更する場合は、該当イベントの `day` も合わせて変更してください。

### スキル・職業を追加

`data/skills.json` の `skills` に項目を追加し、`data/classes.json` の該当職業の `groups` にスキルIDを登録します。
`kind` は `"戦技"` または `"秘術"` です。職業側のグループは `Technique|Legendary` など既存形式を使います。
スキルの `id` は文字列です。既存IDを変更すると、過去に共有したスキル編成を復元できなくなります。
範囲の共通形状番号も既存の順番を維持してください。

### セット装備の効果を追加

`data/equipment-sets.json` に、既存の行をコピーして追加します。
`seasons` に `["S6"]`、`two` に2部位効果、`four` に4部位効果を入力します。
`seasons: []` は登場シーズン未確認として表示されます。

## 更新後の確認

Node.jsがある環境では、フォルダー内で `node validate-data.cjs` を実行できます。
JSON形式・ID重複・スキルIDの参照・日数・開始日などを確認します。
Node.jsは確認用だけに使用し、サイトの閲覧には不要です。

変更前にデータファイルのコピーを残しておくと、元に戻せます。
JSONの末尾の余分なカンマや、閉じ括弧の不足に注意してください。
読み込み失敗時は、サイト上部に対象ファイル名が表示されます。

## 定期イベントの更新

`data/recurring-events.json` だけで周期と報酬を管理します。

- `schedule.anchorSeason`・`anchorDay`：将来の基準期の開始位置。現在はS6の1日目。
- `schedule.anchorDate`：確定日を直接指定するとシーズン基準より優先。未指定は `null`。
- `schedule.firstPeriod`：基準の期数。現在は第68期。
- `schedule.intervalDays`：各期の間隔。現在は7日。
- `schedule.lastPeriod`：自動表示する最終期。87から88へ増やすと第88期を追加表示します。
- `definitions.cycle.sequence`：循環イベントの順番。`anchorPeriod` は先頭イベントに対応する期。
- `definitions.rewards`：各循環イベントの報酬。
- `events`：開催履歴・各期の秘宝報酬。新しい期の報酬は該当する期の `weekly: true` の秘宝行に入力します。未登録の期も日程は自動生成しますが、報酬は「未設定」です。

過去の開始日や日付未定の履歴は保持しています。周期変更が反映されるのは `weekly: true` の将来分です。タイムラインにはシーズン予定だけを表示し、週間予定には定期イベントも合わせて表示します。

## 公式Xの追加候補

1. ローカルプレビューを起動し、`http://127.0.0.1:8765/admin/index.html` を開きます。
2. 公式アカウント `@tsueken_JP` の投稿URLを貼り、「候補を追加」を押します。
3. 元投稿を確認し、名前・種別・シーズン・日数または固定日を指定して候補を確認済みに追加します。
4. 保存した `timeline.json` を `apply-timeline.bat` にドラッグして適用し、サイト更新用BATで公開します。適用前のファイルは `%LOCALAPPDATA%/TsuekenGuide/timeline-backups/` に保存されます。復元するには、BATに表示されたバックアップの `timeline.json` を同じBATにドラッグします。

手動候補は管理画面を開いている間だけ保持します。手動入力ではX APIを呼び出しません。GitHub Actionsの定期取得は停止中です。Actionsから取得処理を手動実行した場合はX APIの料金が発生する場合があります。

## サーバー内募集を有効にする

SupabaseのSQL Editorで `supabase/server-notices.sql` を実行します。匿名サインインと、みんなのスキルで使用する `data/skill-posts-config.json` の接続設定を共用します。

- 画面上部のサーバー選択で表示先と投稿先を切り替えます。
- 全サーバーへの投稿は `guide_analytics.admins` に登録済みの管理者が使えます。同じブラウザで `admin/analytics.html` に管理者としてログインし、募集画面を開き直すと投稿先を選べます。管理者として利用中の募集は、管理者アカウントに紐づきます。
- 旧バージョンで募集機能を設定済みの場合も、全サーバー投稿を使うには `supabase/server-notices.sql` を再実行します。
- 公開期間の初期値は日本時間の当日から翌月同日までです。翌月に同じ日がなければ、その月の末日を使います。
- 「自分の投稿」から公開前・終了後の投稿を確認し、投稿したブラウザで削除できます。

## みんなのスキルを有効にする

1. SupabaseのSQL Editorで `supabase/skill-posts.sql`、続いて `supabase/skill-posts-jobs.sql` を実行します。既存環境もこの順に再実行します。
2. Authenticationで匿名サインインを有効にします。投稿・投票時にブラウザの匿名セッションを使うため、メールやログイン画面は不要です。
3. `data/skill-posts-config.json` にProject URLと公開用キーを設定し、サイトを更新します。secret keyやservice_roleキーは公開サイトに置かないでください。

自分の編成の削除と投票の変更は同じブラウザの匿名セッションで行えます。編成は戦技・秘術の並びまで同じ場合にまとめ、投稿時の解説を追加します。過去の職業情報がない編成は「すべて」で確認でき、職業を選んで同じ編成に解説を追加するとその職業にも表示されます。ブラウザのサイトデータを消すとその権限は引き継げません。既存のスキル共有URLを開くと編成画面で内容を読み込みます。

## 管理者向けアクセス集計

設置済みのプロジェクトで計測対象を追加する場合は、SupabaseのSQL Editorで `supabase/site-analytics-pages.sql` を実行します。公開サイトの更新後から新しい対象が加算されます。イベント・ダンジョンの個別ページは「イベント・ダンジョン詳細」に合算されます。

1. SupabaseのSQL Editorで「supabase/site-analytics.sql」を実行します。
2. AuthenticationのUsersで管理者用のメールアドレスとパスワードのユーザーを作成し、User UIDを控えます。
3. SQL Editorで、UUIDを差し替えて次のSQLを実行します。

   ~~~sql
   insert into guide_analytics.admins (user_id)
   values ('管理者のUser UID'::uuid)
   on conflict do nothing;
   ~~~

4. 更新後、管理画面の「アクセス集計」を開き、管理者用アカウントでログインします。

公開サイトの閲覧数を日本時間で日別・画面別に加算します。初回表示と別画面への切り替えを集計し、同じ画面のタブを押し直した場合は加算しません。アクセス集計では今日・直近7日間・全期間の合計と画面別ランキングを確認できます。公開サイトの集計開始より前のアクセスは含みません。

集計テーブルに保存する項目は日付・画面・閲覧数です。ローカルプレビューからのアクセスは集計対象外です。集計値には再読み込みと自動アクセスが含まれることがあります。

## Discordへの週間予定配信

GitHub Actionsが毎週月曜日の9:15（日本時間）を目安に実行されます。登録したDiscordチャンネルに、指定したゲームサーバーの今週・来週の予定を投稿します。サイトと同じタイムライン、戦力条件、報酬データを参照します。

1. Discordで投稿先のテキストチャンネルを指定してWebhookを作成し、URLをコピーします。
2. GitHubのリポジトリで **Settings → Secrets and variables → Actions → New repository secret** を開き、名前を `DISCORD_WEEKLY_SUBSCRIPTIONS` にします。
3. 値に次の形式のJSONを登録します。送信先を追加する場合は配列に行を追加し、停止する場合は該当する行を削除します。ゲームサーバーIDは `data/servers.json` の `id` です。Webhook URLはこのシークレットに保存します。

```json
[
  {
    "serverId": "9002901",
    "webhookUrl": "DiscordでコピーしたWebhook URL"
  }
]
```

GitHubの **Actions → Discord weekly schedule → Run workflow** にサーバーIDを指定すると、投稿文を実行ログで確認できます。手動実行はプレビューです。月曜の自動実行から配信されます。実行基盤の混雑などで配信時刻は前後します。
