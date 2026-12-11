'use client';

import React from 'react';
import {
  getAnnouncementPlainText,
  parseAnnouncementRichText,
  type RichTextNode,
} from '@/lib/announcement-formatting';

interface RichTextContentProps {
  content: string;
  className?: string;
  compact?: boolean;
}

function renderRichNodes(nodes: RichTextNode[], keyPrefix = 'rt'): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.text}</React.Fragment>;
    }
    const children = renderRichNodes(node.children, key);
    switch (node.tag) {
      case 'br':
        return <br key={key} />;
      case 'strong':
        return (
          <strong key={key} className="font-bold text-slate-950">
            {children}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {children}
          </em>
        );
      case 'u':
        return (
          <u key={key} className="underline decoration-emerald-700/40 underline-offset-2">
            {children}
          </u>
        );
      case 'ul':
        return (
          <ul key={key} className="my-2 list-disc space-y-1 pl-5">
            {children}
          </ul>
        );
      case 'ol':
        return (
          <ol key={key} className="my-2 list-decimal space-y-1 pl-5">
            {children}
          </ol>
        );
      case 'li':
        return (
          <li key={key} className="leading-relaxed">
            {children}
          </li>
        );
      case 'p':
      default:
        return (
          <p key={key} className="leading-relaxed [&:not(:last-child)]:mb-2">
            {children}
          </p>
        );
    }
  });
}

export function RichTextContent({
  content,
  className = 'text-sm leading-relaxed text-slate-700',
  compact = false,
}: RichTextContentProps) {
  const { nodes, hasRichMarkup } = React.useMemo(
    () => parseAnnouncementRichText(content),
    [content],
  );
  const plainFallback = React.useMemo(
    () => getAnnouncementPlainText(content),
    [content],
  );

  if (nodes.length === 0) {
    return null;
  }

  if (!hasRichMarkup) {
    return (
      <p className={`${className} whitespace-pre-line break-words ${compact ? 'line-clamp-3' : ''}`}>
        {plainFallback}
      </p>
    );
  }

  return (
    <div
      className={`${className} break-words [&_strong]:font-bold ${
        compact ? 'line-clamp-4 overflow-hidden' : ''
      }`}
    >
      {renderRichNodes(nodes)}
    </div>
  );
}
