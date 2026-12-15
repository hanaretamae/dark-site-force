# 開発ガイド

## ビルド

プロジェクト直下で Node.js 24 と Info-ZIP 3.0 の `zip` を使う。実行時の外部依存、バンドルや圧縮のための npm パッケージは不要。NixOS では `nix-shell` で両方が揃う（[shell.nix](../shell.nix)）。

```sh
node build.mjs
node --test tests/*.test.mjs
```

[build.mjs](../build.mjs) は [src](../src) の明示したファイルだけを配布する。Firefox 用のマニフェストを基に Chrome 用のバックグラウンド宣言を生成する。ストア提出物は `dist/dark-site-force-chrome.zip` と `dist/dark-site-force-firefox.zip`。動作確認には `dist/chrome` と `dist/firefox` を読み込む。

展開版 Chrome の ID 固定用公開鍵は chrome-public-key.txt に置く。ストア提出 ZIP には含めない。Chrome ウェブストアで ID が確定したら、必要に応じて[開発版の公開鍵](https://developer.chrome.com/docs/extensions/reference/manifest/key)をストアの公開鍵に揃える。既存の展開版の ID が変わるので事前に設定をエクスポートする。

## 検証

次の追加ツールは開発時のみ使う。テスト用の新規プロファイルと合成ページを利用する。ブラウザバイナリは使用環境に合うものを選ぶ。Firefox は Playwright と互換性のある Juggler 対応版を使う。

```sh
npm install --no-save --package-lock=false playwright@1.66.0 web-ext@10.10.0 @types/chrome@0.3.10 typescript@7.0.2 eslint@10.17.0 @eslint/js@9.39.4
npx playwright install chromium firefox
npx web-ext lint --warnings-as-errors -s dist/firefox
npx eslint src tests build.mjs release.mjs eslint.config.mjs
npx tsc --ignoreConfig --noEmit --checkJs --allowJs --target es2022 --types chrome --skipLibCheck --strict false src/*/*.js
node tests/browser.mjs chrome
node tests/browser.mjs firefox
```

- [単体テスト](../tests/settings.test.mjs) は R3〜R6 のホスト正規化、対象判定、既定配色、同期の初期状態、旧版からの移行、不正な同期値、時刻境界を検証する。
- [ブラウザテスト](../tests/browser.mjs) は R1・R2 の適用、テーマ切り替え、画像のピクセル保持を両ブラウザで検証する。画面のライト・ダークへの追従、配色見本とページの色の一致、時刻欄の配置も確認する。Firefox の画面は配布用 HTML、CSS、JavaScript を独立したページに読み込み、拡張 API の代わりにテスト用の設定を渡して検証する。Chrome で R3〜R6 のポップアップ、設定画面、保存先の切り替え、設定が競合した場合の選択、復元、初期化も検証する。Firefox は web-ext 10.10.0 の内部テスト用接続を使い、ローカルで一時インストールする。Firefox の専用バイナリは FIREFOX_BIN で指定可能。検証実績は Chrome for Testing 160 と Playwright 1.66.0、Firefox 157 と Playwright 1.64.1 の組み合わせ。
- R7 は [content.js](../src/content/content.js) と [dark.css](../src/content/dark.css) の処理範囲を確認する。実ページでの CPU・メモリ比較は別途行う。
- R8 と実アカウントを使う同期・ショートカットの確認項目は[公開手順](../store/RELEASE.md)に記載。

## リリース

`release.mjs` は上記のビルドと検証を一括で実行し、鍵があれば `dist/firefox` を [addons.mozilla.org](https://addons.mozilla.org/developers/) へ提出する。鍵は Developer Hub の自分の名前 →「API 認証情報を管理」で一度だけ生成し、秘密管理に保存する。リポジトリやコマンド引数には書かない。

鍵の渡し方は2つある。

```sh
# 環境変数で直接渡す
WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... node release.mjs listed

# KeePassXC のエントリから読む（データベースのパスワードは対話入力）
export KEEPASSXC_DATABASE=/path/to/password.kdbx
node release.mjs listed
```

KeePassXC のエントリは既定で名前「AMO API」、ユーザー名欄がキー、パスワード欄がシークレット（`AMO_ENTRY` でエントリ名を変更できる）。データベースが鍵ファイルを使う場合のみ `KEEPASSXC_KEY_FILE` も渡す。鍵ファイルは省略できる。`listed` はAMO掲載として審査へ提出する。この場合の承認は人が行うため数時間から数日かかり、スクリプトはアップロードの受付だけで終わる。結果は Developer Hub とメールで確認する。`unlisted` は自己配布用の署名のみ行う。鍵がなければ検証で終わる。
