# 開発ガイド

## ビルド

プロジェクト直下で Node.js 24 と Info-ZIP 3.0 の `zip` を使う。実行時の外部依存、バンドルや圧縮のための npm パッケージは不要。Nix では `nix develop` で両方が揃う（[flake.nix](../flake.nix)）。

```sh
node build.mjs
node --test tests/*.test.mjs
```

[build.mjs](../build.mjs) は [src](../src) の明示したファイルだけを配布する。Firefox 用のマニフェストを基に Chrome 用のバックグラウンド宣言を生成する。ストア提出物は `dist/dark-site-force-chrome.zip` と `dist/dark-site-force-firefox.zip`。動作確認には `dist/chrome` と `dist/firefox` を読み込む。

展開版 Chrome の ID 固定用公開鍵は chrome-public-key.txt に置く。ストア提出 ZIP には含めない。Chrome ウェブストアで ID が確定したら、必要に応じて[開発版の公開鍵](https://developer.chrome.com/docs/extensions/reference/manifest/key)をストアの公開鍵に揃える。既存の展開版の ID が変わるので事前に設定をエクスポートする。

## 検証

次の追加ツールは開発時のみ使う。テスト用の新規プロファイルと合成ページを利用する。`nix develop` は nixpkgs の playwright-driver が用意するブラウザを `PLAYWRIGHT_BROWSERS_PATH` に設定し、その版を `PLAYWRIGHT_VERSION` に入れる（`npx playwright install` が取得するブラウザは NixOS で動かないため）。npm の playwright はこの版に合わせる。版が異なる場合はシェルの起動時に警告する。Nix を使わない環境では同じ版の playwright を入れ、`npx playwright install chromium firefox` でブラウザを取得する。Firefox は Playwright と互換性のある Juggler 対応版を使う。

```sh
npm install --no-save --package-lock=false playwright@$PLAYWRIGHT_VERSION web-ext@10.10.0 @types/chrome@0.3.10 typescript@7.0.2 eslint@10.17.0 @eslint/js@9.39.4
npx web-ext lint --warnings-as-errors -s dist/firefox
npx eslint src tests build.mjs release.mjs eslint.config.mjs
npx tsc --ignoreConfig --noEmit --checkJs --allowJs --target es2022 --types chrome --skipLibCheck --strict false src/*/*.js
node tests/browser.mjs chrome
node tests/browser.mjs firefox
```

- [単体テスト](../tests/settings.test.mjs) は R3〜R6 のホスト正規化、対象判定、既定配色、同期の初期状態、旧版からの移行、不正な同期値、時刻境界を検証する。
- [ブラウザテスト](../tests/browser.mjs) は R1・R2 の適用、テーマ切り替え、画像のピクセル保持を両ブラウザで検証する。画面のライト・ダークへの追従、配色見本とページの色の一致、時刻欄の配置も確認する。Firefox の画面は配布用 HTML、CSS、JavaScript を独立したページに読み込み、拡張 API の代わりにテスト用の設定を渡して検証する。ポップアップの幅は、ツールバーのパネルで固定幅、Android でページとして開く場合に画面幅への追従と上限を確認する。Chrome で R3〜R6 のポップアップ、設定画面、保存先の切り替え、設定が競合した場合の選択、復元、初期化も検証する。Firefox は web-ext 10.10.0 の内部テスト用接続を使い、ローカルで一時インストールする。Firefox の専用バイナリは FIREFOX_BIN で指定可能。検証実績は nixpkgs の playwright-driver 1.65.2 が用意する Chrome for Testing 159 と Firefox 159 の組み合わせ。
- R7 は [content.js](../src/content/content.js) と [dark.css](../src/content/dark.css) の処理範囲を確認する。実ページでの CPU・メモリ比較は別途行う。
- R8 と実アカウントを使う同期・ショートカットの確認項目は[公開手順](../store/RELEASE.md)に記載。

## リリース

`release.mjs` は上記のビルドと検証を一括で実行し、鍵があればパッケージを両ストアへ提出する。鍵は環境変数、または KeePassXC のエントリから読む。データベースのパスワードは対話入力で、リポジトリやコマンド引数には書かない。

### Firefox（addons.mozilla.org）

Developer Hub の自分の名前 →「API 認証情報を管理」で一度だけ生成する。KeePassXC のエントリは既定で名前「AMO API」、ユーザー名欄がキー、パスワード欄がシークレット（`AMO_ENTRY` で変更できる）。

```sh
# 環境変数で直接渡す
WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... node release.mjs listed

# KeePassXC のエントリから読む
export KEEPASSXC_DATABASE=/path/to/password.kdbx
node release.mjs listed
```

`listed` はAMO掲載として審査へ提出する。承認は人が行うため数時間から数日かかり、スクリプトはアップロードの受付だけで終わる。結果は Developer Hub とメールで確認する。同じ版がすでにAMOへ提出済みの場合は重複エラーを無視し、後続のChromeの提出へ進む。`unlisted` は自己配布用の署名のみ行う。

### Chrome（Chrome ウェブストア API v2）

初回の手動提出と掲載情報の入力が済んでいる前提で、以後の版を自動化する。サービスアカウントを使う（OAuthの同意画面がテスト状態のままだと更新トークンが7日で失効するため）。

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作り、「Chrome Web Store API」を有効化する。
2. IAM と管理 → サービスアカウント → サービスアカウントを作成する（権限の付与は不要）。
3. キー → 新しいキーを追加 → JSON をダウンロードする。
4. [デベロッパーダッシュボード](https://chrome.google.com/webstore/devconsole)のアカウント設定で、サービスアカウントのメールアドレスを登録する。
5. ダッシュボードから公開元 ID（UUID）とアイテム ID（32文字の拡張 ID）を控える。
6. KeePassXC にエントリ「CWS API」を作る。ユーザー名欄=公開元 ID、パスワード欄=アイテム ID、添付ファイル=ダウンロードした JSON キー（添付名は既定で service-account.json、`CWS_ATTACHMENT` で変更できる）。

```sh
export KEEPASSXC_DATABASE=/path/to/password.kdbx
node release.mjs listed
```

Chrome の提出は ZIP のアップロードと審査への提出までを行う。マニフェストのバージョンを上げていない場合はアップロードが失敗する。アイテムが審査中の間はアップロードと公開の両方が拒否されるため、審査完了後に再実行する。API がエラーを返した場合は後続の公開処理を行わず、スクリプトを失敗として終了する。

提出前に認証の一式（鍵、公開元 ID、アイテム ID、ダッシュボードのサービスアカウント登録）を安全に確認するには、読み取り専用の `status` モードを使う。検証だけを行い、ストアには何も提出しない。

```sh
node release.mjs status
```
