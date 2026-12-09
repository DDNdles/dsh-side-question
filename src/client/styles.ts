export const SIDE_QUESTION_CSS = `
.dsq-pill {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--dsw-alias-button-floating-fill, #ffffff);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.1));
  box-shadow: var(--dsw-elevation-panel, 0 4px 16px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.08));
  overflow: hidden;
  user-select: none;
}

.dsq-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2329);
  font: var(--dsw-font-xs-13, 500 13px/18px system-ui, -apple-system, sans-serif);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 120ms ease;
}

.dsq-pill-btn:hover,
.dsq-pill-btn:focus-visible {
  background: var(--dsw-alias-button-floating-hover, rgba(0, 0, 0, 0.05));
  outline: none;
}

.dsq-pill-sep {
  width: 1px;
  height: 16px;
  background: var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.1));
  flex: none;
}

.dsq-pill-kbd {
  color: var(--dsw-alias-label-tertiary, #8f959e);
  font: var(--dsw-font-xs-12, 400 12px/16px system-ui, -apple-system, sans-serif);
  letter-spacing: 0.01em;
}

.dsq-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
}

.dsq-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.14));
  flex: none;
}

.dsq-header-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font: var(--dsw-font-sm-14-medium, 500 13px/18px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-label-primary, inherit);
  min-width: 0;
}

.dsq-header-icon {
  color: var(--dsw-alias-brand-primary, #3a7be0);
  flex: none;
}

.dsq-clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #646a73);
  font: var(--dsw-font-xs-12, 400 12px/16px system-ui, -apple-system, sans-serif);
  cursor: pointer;
}

.dsq-clear-btn:hover {
  background: var(--dsw-alias-fill-hover, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary, inherit);
}

.dsq-messages {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dsq-empty {
  margin: auto 0;
  padding: 24px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
}

.dsq-empty-icon {
  color: var(--dsw-alias-label-tertiary, #8f959e);
  margin-bottom: 4px;
}

.dsq-empty-title {
  font: var(--dsw-font-sm-14-medium, 500 14px/20px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-label-primary, inherit);
}

.dsq-empty-hint {
  font: var(--dsw-font-xs-12, 400 12px/18px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-label-tertiary, #8f959e);
  max-width: 280px;
}

.dsq-turn {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dsq-user-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.dsq-user-bubble {
  max-width: 92%;
  padding: 9px 12px;
  border-radius: 12px;
  background: var(--dsw-alias-chat-user-bubble, rgba(58, 123, 224, 0.09));
  color: var(--dsw-alias-label-primary, inherit);
  font: var(--dsw-font-sm-14, 400 13.5px/20px system-ui, -apple-system, sans-serif);
  display: flex;
  flex-direction: column;
  gap: 6px;
  word-break: break-word;
}

.dsq-user-text {
  white-space: pre-wrap;
}

.dsq-assistant-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.dsq-assistant-body {
  font: var(--dsw-font-sm-14, 400 13.5px/21px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-label-primary, inherit);
  min-width: 0;
  overflow-wrap: anywhere;
}

.dsq-status {
  font: var(--dsw-font-xs-12, 400 12px/18px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-label-tertiary, #8f959e);
}

.dsq-error {
  font: var(--dsw-font-xs-12, 400 12px/18px system-ui, -apple-system, sans-serif);
  color: var(--dsw-alias-state-error, #d93025);
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(217, 48, 37, 0.08);
}

.dsq-assistant-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0;
  transition: opacity 120ms ease;
}

.dsq-assistant-wrap:hover .dsq-assistant-actions,
.dsq-assistant-wrap:focus-within .dsq-assistant-actions {
  opacity: 1;
}

.dsq-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8f959e);
  font: var(--dsw-font-xs-12, 400 11.5px/16px system-ui, -apple-system, sans-serif);
  cursor: pointer;
}

.dsq-icon-btn:hover {
  background: var(--dsw-alias-fill-hover, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary, inherit);
}

.dsq-composer-wrap {
  padding: 10px 12px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.14));
  flex: none;
}

.dsq-composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-button-floating-fill, #ffffff));
  transition: border-color 120ms ease;
}

.dsq-composer:focus-within {
  border-color: var(--dsw-alias-brand-primary, #3a7be0);
}

.dsq-quote-tray {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dsq-input-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.dsq-textarea {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 22px;
  max-height: 120px;
  resize: none;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: var(--dsw-font-sm-14, 400 13.5px/20px system-ui, -apple-system, sans-serif);
  padding: 2px 0;
  outline: none;
}

.dsq-textarea::placeholder {
  color: var(--dsw-alias-label-tertiary, #8f959e);
}

.dsq-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: var(--dsw-alias-brand-primary, #3a7be0);
  color: #ffffff;
  cursor: pointer;
  flex: none;
  transition: opacity 120ms ease, background-color 120ms ease;
}

.dsq-send-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.dsq-send-btn.dsq-stop-btn {
  background: var(--dsw-alias-label-primary, #1f2329);
}
`;
