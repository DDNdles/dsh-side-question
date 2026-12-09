declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type { JSX } from 'react';

  export interface IconProps {
    size?: number;
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }

  export type IconComponent = (props: IconProps) => JSX.Element;

  export interface QuotePreviewRemoval {
    label: string;
    onRemove: () => void;
  }

  export interface QuotePreviewProps {
    text: string;
    removal?: QuotePreviewRemoval;
  }

  export interface MarkdownLabels {
    code?: {
      copyLabel?: string;
      copiedLabel?: string;
      toolbarLabels?: {
        codeLabel?: string;
        wrapLabel?: string;
        unwrapLabel?: string;
      };
    };
    footnotes?: string;
  }

  export interface MarkdownTextProps {
    text: string;
    streaming?: boolean;
    variant?: 'default' | 'compact';
    labels?: MarkdownLabels;
  }

  export function QuotePreview(props: QuotePreviewProps): JSX.Element;
  export function MarkdownText(props: MarkdownTextProps): JSX.Element;

  export const IconQuestionOutlineRegular: IconComponent;
  export const IconSendOutlineRegular: IconComponent;
  export const IconStopFillRegular: IconComponent;
  export const IconTrashOutlineRegular: IconComponent;
  export const IconCopyOutlineRegular: IconComponent;
  export const IconCheckOutlineRegular: IconComponent;
}
