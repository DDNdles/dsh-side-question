export interface SideQuestionMessage {
  role: 'user' | 'assistant';
  text: string;
  quote?: string;
}

export interface LocalAnchor {
  excerpt?: string;
  turnUserPrompt?: string;
}

export interface StartSideQuestionInput {
  sessionId: string;
  question: string;
  quote?: string;
  sourceExcerpt?: string;
  history?: readonly SideQuestionMessage[];
}

export interface StartSideQuestionResult {
  requestId: string;
  model: string;
}

export interface PollSideQuestionInput {
  requestId: string;
  offset: number;
}

export interface PollSideQuestionResult {
  requestId: string;
  delta: string;
  offset: number;
  done: boolean;
  aborted?: boolean;
  error?: string;
  model?: string;
}

export interface CancelSideQuestionInput {
  requestId: string;
}

export interface CancelSideQuestionResult {
  requestId: string;
  cancelled: boolean;
}
