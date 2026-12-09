<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-side-question" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>日本語</strong> · <a href="README.de.md">Deutsch</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.pt.md">Português</a> · <a href="README.ru.md">Русский</a>
</p>
</div>

**DeepSeek Harness (DSH)** 向けの軽量な**選択テキスト起点のサイド質問プラグイン**です。会話内のテキストを選択すると **引用 (`Ctrl+L`) | サイド質問 (`Ctrl+E`)** が表示され、右サイドバーにネイティブ `QuotePreview` カード付きの軽量チャットを開きます。会話全体の履歴は送信せず、選択した引用と周辺の局所ウィンドウ（最大 1,600 文字）のみを送信します。

<p align="center"><img alt="プレビュー" src="../../docs/preview.svg" width="100%" /></p>

## 主な機能

- **選択ポップオーバー**: ネイティブの引用（`Ctrl+L`）を維持しつつ、サイド質問（`Ctrl+E` / `⌘E`）を並べて表示。
- **フロントエンド引用カード**: 入力欄と送信済みメッセージの両方で DSH 公式 `QuotePreview` と `MarkdownText` を使用。
- **局所コンテキストのみ送信**: 親スレッド全体やツール出力は含めず、該当メッセージの局所抜粋のみを軽量に参照。
- **ミニマル設計**: 余分な設定画面やカスタムセッションイベントは不要。

## インストール

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.0.tgz
```
