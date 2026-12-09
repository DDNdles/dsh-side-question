![Selection pill and right-sidebar Side Question preview](preview.svg)

## Highlights

- **One-Click Selection Pill**: Selecting any text in a conversation displays **Quote (`Ctrl+L`)** alongside **Side Question (`Ctrl+E`)**; clicking Side Question or pressing `Ctrl+E` opens a lightweight Q&A tab in the right sidebar.
- **Native Frontend Quote Cards**: Renders removable quote chips in the side composer and clean quote previews inside sent user messages using DSH's native `QuotePreview` and `MarkdownText` primitives.
- **Bounded Local Context — Never Full History**: Inspired by ZCode's `selection_side_chat` boundary, Side Question never forks or stuffs the full parent transcript or tool outputs. It sends only the quote plus a strictly bounded local excerpt (≤ 1,600 chars) and keeps the main session list completely clean.
- **Minimal & Zero-Bloat**: No extra settings pages, no custom session event types, per-session isolated threads, and clean unload that restores the default Quote action automatically.
