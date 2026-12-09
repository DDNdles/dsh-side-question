<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-side-question" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.de.md">Deutsch</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.pt.md">Português</a> · <a href="README.ru.md">Русский</a>
</p>
</div>

Un plugin léger de **questions annexes par sélection** pour **DeepSeek Harness (DSH)**. Sélectionnez un extrait pour afficher **Citer (`Ctrl+L`) | Question annexe (`Ctrl+E`)** et ouvrir un fil dédié dans la barre latérale droite avec des cartes natives `QuotePreview`, sans jamais injecter l'intégralité de la conversation principale (fenêtre locale bornée ≤ 1 600 caractères).

<p align="center"><img alt="Aperçu" src="../../docs/preview.svg" width="100%" /></p>

## Installation

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.0.tgz
```
