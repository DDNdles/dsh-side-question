export interface AttachSideContextInput {
  readonly sideSessionId: string;
  readonly parentSessionId: string;
  readonly quote?: string;
  readonly sourceExcerpt?: string;
}

export interface AttachSideContextResult {
  readonly attached: boolean;
  readonly inheritedModel: boolean;
}

export interface LocalAnchor {
  readonly excerpt: string;
  readonly userPrompt?: string;
}
