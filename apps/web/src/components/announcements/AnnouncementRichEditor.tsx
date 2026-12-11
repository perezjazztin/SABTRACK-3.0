'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Bold, Italic, Underline, List, ListOrdered, RemoveFormatting } from 'lucide-react';
import {
  getAnnouncementPlainText,
  normalizeEditorHtmlForInput,
  sanitizeAnnouncementHtml,
} from '@/lib/announcement-formatting';

interface AnnouncementRichEditorProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (sanitizedHtml: string) => void;
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
  disabled?: boolean;
  error?: boolean;
}

interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  unorderedList: boolean;
  orderedList: boolean;
}

const DEFAULT_FORMATS: ActiveFormats = {
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
};

function unwrapTagWithinRange(editor: HTMLElement, range: Range, tagNames: string[]): boolean {
  let node: Node | null = range.commonAncestorContainer;
  if (node.nodeType === Node.TEXT_NODE) {
    node = node.parentNode;
  }
  while (node && node !== editor) {
    if (node instanceof HTMLElement && tagNames.includes(node.tagName)) {
      const parent = node.parentNode;
      if (!parent) break;
      const docFrag = document.createDocumentFragment();
      while (node.firstChild) {
        docFrag.appendChild(node.firstChild);
      }
      parent.replaceChild(docFrag, node);
      return true;
    }
    node = node.parentNode;
  }
  return false;
}

function applySelectionInlineCommand(
  editor: HTMLElement,
  command: 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList' | 'removeFormat',
): void {
  const selection = window.getSelection();
  const savedRange =
    selection && selection.rangeCount > 0 && editor.contains(selection.getRangeAt(0).commonAncestorContainer)
      ? selection.getRangeAt(0).cloneRange()
      : null;

  const beforeHtml = editor.innerHTML;
  editor.focus();
  if (savedRange && selection) {
    selection.removeAllRanges();
    selection.addRange(savedRange);
  }

  if (typeof document.execCommand === 'function') {
    const executed = document.execCommand(command, false);
    if ((executed && editor.innerHTML !== beforeHtml) || command === 'insertUnorderedList' || command === 'insertOrderedList') {
      return;
    }
  }

  // Fallback for environments where execCommand is unavailable or a no-op (e.g. jsdom unit tests).
  if (!selection || !savedRange) return;
  const range = savedRange;

  if (command === 'removeFormat') {
    const selectedText = range.toString();
    if (!selectedText) {
      editor.textContent = editor.textContent ?? '';
      return;
    }
    range.deleteContents();
    range.insertNode(document.createTextNode(selectedText));
    return;
  }

  if (command === 'bold' || command === 'italic' || command === 'underline') {
    const tagMap: Record<'bold' | 'italic' | 'underline', string> = {
      bold: 'strong',
      italic: 'em',
      underline: 'u',
    };
    const targetTag = tagMap[command];
    const aliasTags =
      targetTag === 'strong' ? ['STRONG', 'B'] : targetTag === 'em' ? ['EM', 'I'] : ['U'];

    if (range.collapsed) return;
    if (unwrapTagWithinRange(editor, range, aliasTags)) return;

    const wrapper = document.createElement(targetTag);
    try {
      range.surroundContents(wrapper);
    } catch {
      const fragment = range.extractContents();
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
    }
    selection.removeAllRanges();
    const updatedRange = document.createRange();
    updatedRange.selectNodeContents(wrapper);
    selection.addRange(updatedRange);
  }
}

export function AnnouncementRichEditor({
  id = 'announcement-rich-editor',
  label = 'Full Content & Instructions',
  value,
  onChange,
  placeholder = 'Provide full details, meeting location, times, and compliance guidelines...',
  minLength = 10,
  maxLength = 5000,
  disabled = false,
  error = false,
}: AnnouncementRichEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string>(value);
  const [focused, setFocused] = useState(false);
  const [formats, setFormats] = useState<ActiveFormats>(DEFAULT_FORMATS);

  const syncFormats = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || typeof document.queryCommandState !== 'function') return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !editor.contains(selection.anchorNode)) {
      return;
    }
    try {
      setFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        unorderedList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // Ignore queryCommandState errors in non-DOM test runners.
    }
  }, []);

  // Synchronize external value resets or edit modal initialization into contentEditable.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (value !== lastEmittedRef.current || (!editor.innerHTML && value)) {
      const normalizedHtml = normalizeEditorHtmlForInput(value);
      if (editor.innerHTML !== normalizedHtml) {
        editor.innerHTML = normalizedHtml;
      }
      lastEmittedRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    const handleSelectionChange = () => syncFormats();
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [syncFormats]);

  const emitChange = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const sanitized = sanitizeAnnouncementHtml(editor.innerHTML);
    lastEmittedRef.current = sanitized;
    onChange(sanitized);
    syncFormats();
  }, [onChange, syncFormats]);

  const handleToolbarAction = (
    command: 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList' | 'removeFormat',
  ) => {
    const editor = editorRef.current;
    if (!editor || disabled) return;
    applySelectionInlineCommand(editor, command);
    emitChange();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        handleToolbarAction('bold');
      } else if (key === 'i') {
        e.preventDefault();
        handleToolbarAction('italic');
      } else if (key === 'u') {
        e.preventDefault();
        handleToolbarAction('underline');
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData?.getData('text/html');
    const plainData = e.clipboardData?.getData('text/plain') ?? '';
    const safeHtml = htmlData ? sanitizeAnnouncementHtml(htmlData) : '';
    const editor = editorRef.current;
    if (!editor) return;

    if (typeof document.execCommand === 'function') {
      if (safeHtml) {
        document.execCommand('insertHTML', false, safeHtml);
      } else {
        document.execCommand('insertText', false, plainData);
      }
    } else {
      editor.textContent = `${editor.textContent ?? ''}${plainData}`;
    }
    emitChange();
  };

  const plainText = getAnnouncementPlainText(value);
  const plainLength = plainText.length;
  const isEmpty = plainLength === 0;

  const toolbarButtons: Array<{
    key: string;
    label: string;
    shortcut?: string;
    command: 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList' | 'removeFormat';
    active?: boolean;
    icon: React.ElementType;
  }> = [
    { key: 'bold', label: 'Bold', shortcut: 'Ctrl+B', command: 'bold', active: formats.bold, icon: Bold },
    { key: 'italic', label: 'Italic', shortcut: 'Ctrl+I', command: 'italic', active: formats.italic, icon: Italic },
    {
      key: 'underline',
      label: 'Underline',
      shortcut: 'Ctrl+U',
      command: 'underline',
      active: formats.underline,
      icon: Underline,
    },
    {
      key: 'ul',
      label: 'Bulleted list',
      command: 'insertUnorderedList',
      active: formats.unorderedList,
      icon: List,
    },
    {
      key: 'ol',
      label: 'Numbered list',
      command: 'insertOrderedList',
      active: formats.orderedList,
      icon: ListOrdered,
    },
    {
      key: 'clear',
      label: 'Clear formatting',
      command: 'removeFormat',
      icon: RemoveFormatting,
    },
  ];

  return (
    <div className="space-y-1.5">
      <div
        className={`overflow-hidden rounded-2xl border bg-white transition-colors ${
          error
            ? 'border-rose-400 ring-2 ring-rose-100'
            : focused
            ? 'border-emerald-700 ring-2 ring-emerald-700/15'
            : 'border-slate-200 hover:border-emerald-300'
        }`}
      >
        {/* Formatting Toolbar */}
        <div
          role="toolbar"
          aria-label="Announcement formatting toolbar"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-2.5 py-1.5"
        >
          <div className="flex flex-wrap items-center gap-1">
            {toolbarButtons.map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.key}
                  type="button"
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleToolbarAction(btn.command)}
                  aria-label={btn.label}
                  aria-pressed={btn.active}
                  title={btn.shortcut ? `${btn.label} (${btn.shortcut})` : btn.label}
                  className={`inline-flex h-8 min-w-[2rem] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    btn.active
                      ? 'bg-[#082f23] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-emerald-100/70 hover:text-emerald-950'
                  } disabled:opacity-50`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">{btn.key === 'clear' ? 'Clear' : btn.key.toUpperCase()}</span>
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Select text to apply formatting
          </span>
        </div>

        {/* Editable Surface */}
        <div className="relative">
          {isEmpty && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-3 right-3.5 text-sm text-slate-400"
            >
              {placeholder}
            </span>
          )}
          <div
            ref={editorRef}
            id={id}
            role="textbox"
            aria-multiline="true"
            aria-label={label}
            aria-required="true"
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={() => {
              setFocused(false);
              emitChange();
            }}
            onFocus={() => {
              setFocused(true);
              syncFormats();
            }}
            onKeyDown={handleKeyDown}
            onKeyUp={syncFormats}
            onMouseUp={syncFormats}
            onPaste={handlePaste}
            className="min-h-[140px] max-h-[280px] overflow-y-auto px-3.5 py-3 text-sm leading-relaxed text-slate-800 outline-none [&_strong]:font-bold [&_strong]:text-slate-950 [&_em]:italic [&_u]:underline [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p:not(:last-child)]:mb-1.5"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
        <span>
          Minimum {minLength} readable characters required. Supports bold, italic, underline, and lists.
        </span>
        <span className={plainLength < minLength ? 'font-semibold text-amber-700' : 'text-slate-500'}>
          {plainLength} chars · {sanitizeAnnouncementHtml(value).length}/{maxLength} storage
        </span>
      </div>
    </div>
  );
}
