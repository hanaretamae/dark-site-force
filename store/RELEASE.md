# Dark Site Force 公開手順

## 掲載文案

### 日本語

**概要**　明るいページをダークモードに。ブラウザ標準の配色と OLED 向けの黒背景を選べます。画像や動画に暗くするフィルターをかけません。

**説明**

Dark Site Force は、普段読む Web ページの背景や文字を暗い画面に合う色に変えます。すでに暗いページでは、サイトの配色をそのまま使います。

- ブラウザ、OLED、カスタムから選べます。背景・前景・文字・リンク・訪問済みリンクの色も個別に調整できます。
- 手動切り替え、システムテーマへの連動、夜間だけのスケジュールに対応します。
- 使わないサイトを除外するか、許可したサイトだけに適用できます。リストにはホスト名か正規表現を書け、www やサブドメインの扱いも選べます。
- 初期状態では端末内に保存します。設定画面でブラウザ同期を有効にできます。別のブラウザへの移行には JSON を使えます。
- 表示は日本語と英語で、ブラウザに従うか固定できます。

複雑なページでは元の色が残る場合があります。ツールバーのボタンからそのサイトだけ除外できます。

### English

**Summary**　Turns bright pages dark. Choose the browser's own dark palette or a true black OLED background. Images and video keep their colors.

**Description**

Dark Site Force recolors the pages you read so they suit a dark screen. Pages that are already dark keep their own colors.

- Pick Browser, OLED, or Custom, and adjust the background, surface, text, link, and visited colors individually.
- Switch manually, follow the system theme, or run on a nightly schedule.
- Exclude the sites you don't want, or allow only the sites you choose. Entries accept hostnames or regular expressions, and you decide how www and subdomains are handled.
- Settings stay on your device by default. Turn on browser sync when you want it, and move between browsers with a JSON export.
- The interface speaks Japanese and English, following the browser or your own choice.

On complex pages, some original colors may remain. You can exclude just the current site from the toolbar.

## 権限と審査向け説明

単一の目的は Web ページのダーク配色への変更。storage は配色、時間帯、サイトリストなどの保存とブラウザ同期に使う。HTTP(S) 全サイトでのコンテンツスクリプトは、訪問時の自動判定と CSS 適用に必要。実行対象はトップ文書に限る。サイトアクセスを制限すると対象外ページでダーク化が動作しない。外部コードの実行、独自サーバーへの通信、分析 SDK はない。ソースは非圧縮の JavaScript、HTML、CSS。通常の動作確認にサインインは不要。

## 提出物

- [Chrome 用 ZIP](../dist/dark-site-force-chrome.zip) と [Firefox 用 ZIP](../dist/dark-site-force-firefox.zip) をそれぞれのストアに使用する。どちらも未署名。検証用の展開フォルダを再圧縮しない。
- [アイコン](../src/icons/128.png) と [設定画面のスクリーンショット](settings.png) を利用する。[ポップアップ画像](popup.png) は撮影後、ソフトな影とともに 1280x800 の台紙へ合成する（Chrome ウェブストアの寸法規定のため）。実際のページの適用例は [page-dark.png](page-dark.png)、適用前との比較は [page-comparison.png](page-comparison.png)（[適用前のみ](page-light.png)）。ストア提出用の PNG はアルファなしの 24 ビットに保つ。スクリーンショットは英語ロケールで作成する。
- 英語版の[プライバシーポリシー](PRIVACY.md)（日本語版は[PRIVACY.ja.md](PRIVACY.ja.md)）を公開して恒久 URL として登録する。両ストアでデータ取扱いの申告を再確認する。ブラウザ管理の同期と利用者が登録したホスト名について明記する。
- Chrome ウェブストアの掲載を [README.md](../README.md) と [README.ja.md](../README.ja.md) の Chrome ボタンに反映済み。Firefox Add-ons で掲載されたら、両 README のコメントアウトした Firefox ボタンを表示する。

## 公開前チェック

1. [開発ガイド](../docs/DEVELOPMENT.md)に従ってビルド、単体テスト、静的検査とブラウザテストを実施する。一括実行は `node release.mjs listed`。
2. 実際の Firefox と Chrome で一般の HTTP(S) ページを開き、ツールバー、Alt + Shift + K、両リスト、OLED、システム連動、日をまたぐスケジュール、確認のキャンセルと復元を確認する。競合時はショートカットを再登録する。
3. 同種ブラウザの別端末で同じ配布 ID の拡張を使い、両端末で同期をオンにして変更と削除を確認する。片方をオフにした後は設定が連動しないことを確認する。異なるブラウザ間は JSON で確認する。Firefox for Android ではポップアップの幅、設定の保存、配色適用、タブの切り替えを確認する。
4. 公開者の連絡先と公開範囲を確定する。配布ライセンスは [GPL-3.0](../LICENSE)。プライバシーポリシーを公開し、審査用に上記の手順と制約を添える。
5. 公開者本人のアカウントで [Chrome ウェブストア](https://developer.chrome.com/docs/webstore/publish/) と [Firefox Add-ons](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) に提出する。承認後はストア版でもインストールと設定移行を確認する。
