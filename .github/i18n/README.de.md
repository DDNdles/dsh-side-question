<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-side-question" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <strong>Deutsch</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.pt.md">Português</a> · <a href="README.ru.md">Русский</a>
</p>
</div>

Ein minimalistisches **Seitenfragen-Plugin** für **DeepSeek Harness (DSH)**. Beim Markieren von Text erscheint das Aktionsmenü **Zitieren (`Ctrl+L`) | Seitenfrage (`Ctrl+E`)** und öffnet einen leichten Frage-Tab in der rechten Seitenleiste mit nativer `QuotePreview`-Anzeige — ohne jemals den gesamten Hauptverlauf in den Seitenchat zu kopieren (nur Zitat + lokales Fenster ≤ 1.600 Zeichen).

<p align="center"><img alt="Vorschau" src="../../docs/preview.svg" width="100%" /></p>

## Installation

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.0.tgz
```
