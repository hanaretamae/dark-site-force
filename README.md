# Dark Site Force

<p align="center">
  <img src="src/icons/128.png" width="96" height="96" alt="Dark Site Force logo">
</p>

<p align="center">
  English | <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/dark-site-force/gkoadbifcbdlhhhmigeffbiakknmjjjo"><img alt="Available in the Chrome Web Store" src="https://developer.chrome.com/static/docs/webstore/branding/image/UV4C4ybeBTsZt43U4xis.png" height="40"></a>
  <a href="https://github.com/hanaretamae/dark-site-force/releases/latest"><img alt="Get it on GitHub" src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" height="60"></a>
</p>

<!-- Uncomment after the Firefox Add-ons listing is published.
<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/dark-site-force/"><img alt="Get the add-on for Firefox" src="https://blog.mozilla.org/addons/files/2020/04/get-the-addon-fx-apr-2020.svg" height="40"></a>
</p>
-->

A lightweight dark-mode extension for Firefox and Chrome. It detects pages that are already dark and applies a CSS palette to bright ones, so images and video keep their colors.

![A page before and after Dark Site Force: light on the left, dark on the right](store/page-comparison.png)

The interface follows the browser language and supports Japanese and English. The linked guides and specs below are written in Japanese; the privacy policy is in English with a Japanese version alongside.

- [Setup and usage](docs/GUIDE.md) covers temporary installation, colors, lists, and sync.
- [Development guide](docs/DEVELOPMENT.md) explains how to build and verify. The basic commands are `node build.mjs` and `node --test tests/*.test.mjs`.
- [Requirements](docs/REQUIREMENTS.md) lists what users asked for and the acceptance criteria.
- [Specification](docs/SPEC.md) defines behavior priorities and constraints.
- [Design decisions](docs/ADR-001.md) records why rendering and sync work the way they do.
- [Privacy policy](store/PRIVACY.md) describes what is stored and where. A Japanese version is available at [store/PRIVACY.ja.md](store/PRIVACY.ja.md).
- [Store listing and release](store/RELEASE.md) holds the listing copy and the pre-submission checklist.

## Development policy

- [AGENTS.md](AGENTS.md) is the common instruction set every AI agent follows while working in this repository.
- [AI development guidelines](docs/AI_DEVELOPMENT.md) collects the per-task procedures and judgment criteria for document management, test design, and related topics.

## License

This project is licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE).

The "Get it on GitHub" badge is adapted from F-Droid badge artwork by @flocke ([Kunzisoft/Github-badge](https://github.com/Kunzisoft/Github-badge)) and licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
