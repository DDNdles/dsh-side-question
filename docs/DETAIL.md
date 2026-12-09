![Selection pill and native right-sidebar Side Question preview](preview.svg)

## Highlights

- **Native Right-Sidebar Chat via `dsh-sidebar-chat` (Required)**: Clicking **Side Question (`Ctrl+E`)** opens a dedicated interactive conversation directly inside [`dsh-sidebar-chat`](https://github.com/DDNdles/dsh-sidebar-chat)'s native right-sidebar tab — preserving DSH's native composer, quote chips, Markdown rendering, thinking blocks, streaming, and model selector.
- **One-Click Selection Pill & Native Quote Chips**: Selecting text shows **Quote (`Ctrl+L`)** alongside **Side Question (`Ctrl+E`)**, automatically inserting a native DSH quote chip into the sidebar composer and focusing it immediately.
- **Bounded Local Context — Never Full History**: Injects only a strictly bounded local excerpt (≤ 1,600 chars) around the quote via a session-scoped system-prompt section — never stuffing the entire parent conversation.
- **Zero Left-Sidebar Clutter & Recoverable History**: Attaches to the parent's workspace (never creating an "Ungrouped" folder), hides the active side-question row in the left sidebar while open, and automatically archives non-blank sessions on tab close (recoverable anytime via Archived view).
- **Minimal & Zero-Bloat**: Zero custom chat UI, zero settings pages; unloading cleanly restores the default Quote button.
