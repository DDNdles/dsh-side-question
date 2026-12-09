<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-side-question" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="../../package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="../../src/core/prompt.ts"><img alt="Bounded Context" src="https://img.shields.io/badge/context-local_window-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src="../assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <a href="../../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#installation">02 Installation</a> &nbsp;&nbsp;
  <a href="#capabilities">03 Capabilities</a> &nbsp;&nbsp;
  <a href="#ecosystem">04 Ecosystem</a> &nbsp;&nbsp;
  <a href="#repository-layout">05 Layout</a>
</p>
</div>

A minimal **selection-driven side-question chat plugin** for **DeepSeek Harness (DSH)**. Select any text in a conversation to reveal a floating **Quote (`Ctrl+L`) | Side Question (`Ctrl+E`)** pill. Clicking **Side Question** opens a lightweight Q&A tab in the right sidebar with native `QuotePreview` chips — and **never stuffs the full parent conversation** into the side thread. Only your quote plus a strictly bounded local window (≤ 1,600 chars) is sent, keeping token usage lean and your session list spotless.

<p align="center">
  <img alt="Side Question UI Preview" src="../../docs/preview.svg" width="100%" />
</p>

> **Design Boundaries & Acknowledgments**: Zero settings bloat, zero custom session events, zero fake child sessions in your sidebar, and clean unload that restores DSH's native Quote action automatically. Inspired by ZCode's `selection_side_chat` read-only boundary and selection pill UX; see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Layer | Core Modules | Responsibility |
| --- | --- | --- |
| **Bounded Local Context** | `src/core/prompt.ts` + `src/host/session.ts` | Extracts only a centered local window (≤ 1,600 chars) around the quote from the single matched message plus an optional short parent turn prompt (≤ 400 chars); drops older turns, tool outputs, and reasoning traces |
| **Lightweight Streaming Host** | `src/host/service.ts` + `rpc.ts` | Streams read-only, tool-free answers via `ctx.llm.stream()` using the active session's model route over owner-gated Typert RPC (`start` / `poll` / `cancel`) |
| **Floating Selection Pill** | `src/client/SelectionPill.tsx` | Shadows `conversation.chat.text-interaction` (`key: 'quote'`) at `priority: -10` to render **Quote (`Ctrl+L`)** and **Side Question (`Ctrl+E`)** side by side with clean restoration on unload |
| **Right Sidebar & Native Quotes** | `src/client/SideQuestionPanel.tsx` + `store.ts` | Registers a single-page right-sidebar tab using DSH's official `QuotePreview` and `MarkdownText` primitives for removable quote chips, sent quote cards, and streamed Markdown replies |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Installation

### Requirements

| Dependency | Requirement | Notes |
| --- | --- | --- |
| <img alt="DSH" src="../assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | Works on both Web and Desktop clients |
| Node.js | `>= 24.0.0` | Native ESM runtime and bundling |

### Install Plugin

Download `dsh-side-question-0.1.0.tgz` from [Releases](https://github.com/DDNdles/dsh-side-question/releases), or build from source:

```bash
git clone https://github.com/DDNdles/dsh-side-question.git
cd dsh-side-question
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**CLI / Web profile:**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.0.tgz
node scripts/verify-profile.mjs --profile web
```

**Desktop client:**

Install the `.tgz` via **Settings → Plugins → Install from file**, or run the bundled CLI after closing Desktop:

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-side-question-0.1.0.tgz"
node scripts/verify-profile.mjs --profile desktop
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Capabilities

| Surface | Location | Details |
| --- | --- | --- |
| **Selection Pill** | Above active text selection | Preserves native Quote (`Ctrl+L`) alongside Side Question (`Ctrl+E` / `⌘E`) |
| **Frontend Quote Cards** | Side composer & user bubbles | Native `QuotePreview` with one-click removal in composer and hover-to-expand full excerpt |
| **Bounded Local Anchor** | Host prompt builder | Sends only the quote + ≤ 1,600-char local snippet — never dumps the full parent thread |
| **Isolated Multi-Turn Q&A** | Right-sidebar page tab | Per-session in-memory thread with streaming, stop, copy, and one-click clear |

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Ecosystem

Works seamlessly alongside [`dsh-toolsearch`](https://github.com/DDNdles/dsh-toolsearch), [`dsh-followups`](https://github.com/DDNdles/dsh-followups), [`dsh-turn-rail`](https://github.com/DDNdles/dsh-turn-rail), and [`dsh-sidebar-chat`](https://github.com/DDNdles/dsh-sidebar-chat) with zero main-session pollution and clean unload semantics.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository Layout

```text
dsh-side-question/
├── src/
│   ├── core/                     # Pure bounded-window extractor, isolated boundary prompt, types
│   ├── host/                     # Cordis host plugin, live text ring, streaming LLM service & Typert RPC
│   └── client/                   # Selection pill, right-sidebar panel, per-session store & native primitives
├── locale/                       # 8 DSH UI locales (zh / en / ja / de / es / fr / pt / ru)
├── docs/                         # DSH plugin detail pages and vector previews
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 4 test suites (core prompt, host service & RPC, client UI, install-context)
```
