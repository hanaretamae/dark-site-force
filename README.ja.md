# Dark Site Force

<p align="center">
  <img src="src/icons/128.png" width="96" height="96" alt="Dark Site Force のロゴ">
</p>

<p align="center">
  <a href="README.md">English</a> | 日本語
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/dark-site-force/gkoadbifcbdlhhhmigeffbiakknmjjjo"><img alt="Chrome ウェブストアで入手" src="https://developer.chrome.com/static/docs/webstore/branding/image/UV4C4ybeBTsZt43U4xis.png" height="40"></a>
  <a href="https://github.com/hanaretamae/dark-site-force/releases/latest"><img alt="GitHub で入手" src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" height="60"></a>
</p>

<!-- Firefox Add-ons の掲載後にコメントを外す
<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/dark-site-force/"><img alt="Firefox アドオンを入手" src="https://blog.mozilla.org/addons/files/2020/04/get-the-addon-fx-apr-2020.svg" height="40"></a>
</p>
-->

Firefox と Chrome 向けの軽量なダークモード拡張です。既存のダークサイトを自動判定し、明るいページに CSS で配色を適用します。ブラウザの表示言語に合わせて日本語と英語に対応します。

![ページへの適用例: 左が適用前、右が適用後](store/page-comparison.png)

- [導入と使い方](docs/GUIDE.md) に一時インストール、配色、リスト、同期の手順があります。
- [開発ガイド](docs/DEVELOPMENT.md) にビルドと検証の手順があります。基本コマンドは `node build.mjs` と `node --test tests/*.test.mjs` です。
- [要求](docs/REQUIREMENTS.md) に利用者の要求と受け入れ条件をまとめています。
- [仕様](docs/SPEC.md) に動作の優先順位と制約を定義しています。
- [設計判断](docs/ADR-001.md) に描画方式と同期方式の選定理由を記録しています。
- [プライバシーポリシー](store/PRIVACY.ja.md) に扱う情報と保存先を記載しています。英語版は [store/PRIVACY.md](store/PRIVACY.md) です。
- [ストア掲載と公開手順](store/RELEASE.md) に掲載文、提出物、審査前の確認事項があります。

## 開発方針

- [AGENTS.md](AGENTS.md) は、すべての開発作業で AI エージェントが守る共通指示です。
- [AI 開発の詳細方針](docs/AI_DEVELOPMENT.md) には、文書管理やテスト設計など、作業ごとに参照する手順と判断基準をまとめています。

## ライセンス

このプロジェクトは GNU General Public License v3.0 のもとで公開します。[LICENSE](LICENSE) を参照してください。

「Get it on GitHub」バッジは @flocke による F-Droid バッジの artwork をもとにした [Kunzisoft/Github-badge](https://github.com/Kunzisoft/Github-badge) で、[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) のもとで提供されています。
