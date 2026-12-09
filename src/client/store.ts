export interface SideTurn {
  readonly id: string;
  readonly question: string;
  readonly quote?: string;
  readonly answer: string;
  readonly streaming: boolean;
  readonly aborted?: boolean;
  readonly error?: string;
}

export interface SideThreadState {
  readonly pendingQuote: string | null;
  readonly pendingExcerpt: string | null;
  readonly turns: readonly SideTurn[];
  readonly activeRequestId: string | null;
  readonly focusNonce: number;
}

const EMPTY_THREAD: SideThreadState = Object.freeze({
  pendingQuote: null,
  pendingExcerpt: null,
  turns: Object.freeze([]),
  activeRequestId: null,
  focusNonce: 0,
});

export class SideQuestionStore {
  private readonly threads = new Map<string, SideThreadState>();
  private readonly listeners = new Map<string, Set<() => void>>();

  getSnapshot(sessionId: string): SideThreadState {
    return this.threads.get(sessionId) ?? EMPTY_THREAD;
  }

  subscribe(sessionId: string, listener: () => void): () => void {
    let set = this.listeners.get(sessionId);
    if (!set) {
      set = new Set();
      this.listeners.set(sessionId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(sessionId);
    };
  }

  private update(sessionId: string, patch: (prev: SideThreadState) => SideThreadState): void {
    const prev = this.getSnapshot(sessionId);
    const next = patch(prev);
    if (next === prev) return;
    this.threads.set(sessionId, next);
    const set = this.listeners.get(sessionId);
    if (set) {
      for (const listener of [...set]) listener();
    }
  }

  attachQuote(sessionId: string, quote: string, sourceExcerpt?: string): void {
    const cleanQuote = quote.trim();
    if (!cleanQuote) {
      this.focus(sessionId);
      return;
    }
    const cleanExcerpt = sourceExcerpt?.trim() || null;
    this.update(sessionId, (prev) => ({
      ...prev,
      pendingQuote: cleanQuote,
      pendingExcerpt: cleanExcerpt,
      focusNonce: prev.focusNonce + 1,
    }));
  }

  clearQuote(sessionId: string): void {
    this.update(sessionId, (prev) => (
      prev.pendingQuote === null && prev.pendingExcerpt === null
        ? prev
        : { ...prev, pendingQuote: null, pendingExcerpt: null }
    ));
  }

  focus(sessionId: string): void {
    this.update(sessionId, (prev) => ({ ...prev, focusNonce: prev.focusNonce + 1 }));
  }

  clearThread(sessionId: string): void {
    this.update(sessionId, (prev) => ({
      ...EMPTY_THREAD,
      focusNonce: prev.focusNonce + 1,
    }));
  }

  beginTurn(sessionId: string, turn: SideTurn): void {
    this.update(sessionId, (prev) => ({
      ...prev,
      pendingQuote: null,
      pendingExcerpt: null,
      turns: [...prev.turns, turn],
    }));
  }

  setActiveRequest(sessionId: string, requestId: string | null): void {
    this.update(sessionId, (prev) => (
      prev.activeRequestId === requestId ? prev : { ...prev, activeRequestId: requestId }
    ));
  }

  appendAnswer(sessionId: string, turnId: string, delta: string): void {
    if (!delta) return;
    this.update(sessionId, (prev) => {
      let changed = false;
      const turns = prev.turns.map((item) => {
        if (item.id !== turnId) return item;
        changed = true;
        return { ...item, answer: item.answer + delta };
      });
      return changed ? { ...prev, turns } : prev;
    });
  }

  finishTurn(
    sessionId: string,
    turnId: string,
    outcome: { aborted?: boolean; error?: string },
  ): void {
    this.update(sessionId, (prev) => {
      let changed = false;
      const turns = prev.turns.map((item) => {
        if (item.id !== turnId) return item;
        changed = true;
        return {
          ...item,
          streaming: false,
          ...(outcome.aborted ? { aborted: true } : {}),
          ...(outcome.error ? { error: outcome.error } : {}),
        };
      });
      return changed ? { ...prev, turns, activeRequestId: null } : { ...prev, activeRequestId: null };
    });
  }

  dispose(): void {
    this.threads.clear();
    this.listeners.clear();
  }
}
