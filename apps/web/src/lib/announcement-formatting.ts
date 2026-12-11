import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  Calendar,
  FileText,
  Info,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { AnnouncementCategory } from '@/types/announcements';

export type AllowedRichTag = 'p' | 'br' | 'strong' | 'em' | 'u' | 'ul' | 'ol' | 'li';

export type RichTextNode =
  | { type: 'text'; text: string }
  | { type: 'element'; tag: AllowedRichTag; children: RichTextNode[] };

const ALLOWED_TAGS = new Set<string>(['p', 'br', 'strong', 'em', 'u', 'ul', 'ol', 'li']);
const VOID_TAGS = new Set<string>(['br']);
const TAG_ALIASES: Record<string, AllowedRichTag> = {
  b: 'strong',
  i: 'em',
  div: 'p',
};
const DROP_WITH_CONTENT_TAGS = new Set<string>([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'head',
  'title',
]);

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z0-9]+);/g, (full, entity: string) => {
    const key = entity.toLowerCase();
    if (key in ENTITY_MAP) return ENTITY_MAP[key];
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const TOKEN_REGEX = /(<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>]*)?\/?>)/g;

/**
 * Parse constrained, attribute-free rich text nodes deterministically in both
 * Node SSR and browser environments so hydration always matches and raw XSS
 * payloads are neutralized.
 */
export function parseAnnouncementRichText(raw: string): {
  nodes: RichTextNode[];
  hasRichMarkup: boolean;
} {
  const input = (raw ?? '').trim();
  if (!input) {
    return { nodes: [], hasRichMarkup: false };
  }
  if (!input.includes('<') && !input.includes('>')) {
    return { nodes: [{ type: 'text', text: input }], hasRichMarkup: false };
  }

  const rootChildren: RichTextNode[] = [];
  const stack: Array<{ tag: AllowedRichTag; children: RichTextNode[] }> = [];
  let dropDepth = 0;
  let hasRichMarkup = false;

  const currentChildren = (): RichTextNode[] =>
    stack.length > 0 ? stack[stack.length - 1].children : rootChildren;

  const tokens = input.split(TOKEN_REGEX);
  for (const token of tokens) {
    if (!token) continue;

    if (token.startsWith('<') && token.endsWith('>') && /^<\/?[a-zA-Z]/.test(token)) {
      const isClosing = token.startsWith('</');
      const nameMatch = token.match(/^<\/?\s*([a-zA-Z][a-zA-Z0-9:-]*)/);
      const rawName = (nameMatch?.[1] ?? '').toLowerCase();
      const selfClosing = token.endsWith('/>');

      if (DROP_WITH_CONTENT_TAGS.has(rawName)) {
        if (isClosing) {
          if (dropDepth > 0) dropDepth -= 1;
        } else if (!selfClosing) {
          dropDepth += 1;
        }
        continue;
      }
      if (dropDepth > 0) {
        continue;
      }

      const normalized = (TAG_ALIASES[rawName] ?? rawName) as AllowedRichTag;
      if (!ALLOWED_TAGS.has(normalized)) {
        // Strip unrecognized tag names/attributes cleanly while retaining inner safe text.
        continue;
      }

      hasRichMarkup = true;
      if (VOID_TAGS.has(normalized)) {
        if (!isClosing) {
          currentChildren().push({ type: 'element', tag: normalized, children: [] });
        }
        continue;
      }

      if (isClosing) {
        for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
          if (stack[idx].tag === normalized) {
            stack.length = idx;
            break;
          }
        }
        continue;
      }

      if ((normalized === 'p' || normalized === 'li') && stack.some((item) => item.tag === normalized)) {
        continue;
      }

      const elementNode: { type: 'element'; tag: AllowedRichTag; children: RichTextNode[] } = {
        type: 'element',
        tag: normalized,
        children: [],
      };
      currentChildren().push(elementNode);
      if (!selfClosing) {
        stack.push(elementNode);
      }
      continue;
    }

    if (dropDepth > 0) continue;
    const text = decodeHtmlEntities(token);
    if (text) {
      currentChildren().push({ type: 'text', text });
    }
  }

  return { nodes: rootChildren, hasRichMarkup };
}

function serializeNodes(nodes: RichTextNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        return escapeHtmlText(node.text);
      }
      if (node.tag === 'br') {
        return '<br>';
      }
      const inner = serializeNodes(node.children);
      if (!inner.trim()) {
        return '';
      }
      return `<${node.tag}>${inner}</${node.tag}>`;
    })
    .join('');
}

export function sanitizeAnnouncementHtml(raw: string): string {
  const { nodes, hasRichMarkup } = parseAnnouncementRichText(raw);
  if (nodes.length === 0) return '';
  if (!hasRichMarkup) {
    return nodes
      .map((node) => (node.type === 'text' ? node.text : ''))
      .join('')
      .trim();
  }
  const serialized = serializeNodes(nodes).trim();
  // If formatting wrapper produced only a single unstyled <p>...</p> with no nested markup, keep clean HTML or trimmed text cleanly.
  if (
    serialized.startsWith('<p>') &&
    serialized.endsWith('</p>') &&
    serialized.indexOf('<', 3) === serialized.length - 4 &&
    !serialized.includes('\n')
  ) {
    return decodeHtmlEntities(serialized.slice(3, -4)).trim();
  }
  return serialized;
}

function collectPlainText(nodes: RichTextNode[], parts: string[]): void {
  for (const node of nodes) {
    if (node.type === 'text') {
      parts.push(node.text);
      continue;
    }
    if (node.tag === 'br') {
      parts.push('\n');
      continue;
    }
    if (node.tag === 'li') {
      if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
      parts.push('• ');
    } else if ((node.tag === 'p' || node.tag === 'ul' || node.tag === 'ol') && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
      parts.push('\n');
    }
    collectPlainText(node.children, parts);
    if (node.tag === 'p' || node.tag === 'ul' || node.tag === 'ol' || node.tag === 'li') {
      if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
    }
  }
}

export function getAnnouncementPlainText(raw: string): string {
  const { nodes, hasRichMarkup } = parseAnnouncementRichText(raw);
  if (!hasRichMarkup) {
    return (raw ?? '').trim();
  }
  const parts: string[] = [];
  collectPlainText(nodes, parts);
  return parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeEditorHtmlForInput(raw: string): string {
  const sanitized = sanitizeAnnouncementHtml(raw);
  if (!sanitized) return '';
  const { hasRichMarkup } = parseAnnouncementRichText(sanitized);
  if (hasRichMarkup) return sanitized;
  return sanitized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtmlText(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export type AnnouncementPriorityTier = 'urgent' | 'important' | 'general';

export interface AnnouncementPriorityMeta {
  tier: AnnouncementPriorityTier;
  priorityLabel: string;
  categoryLabel: string;
  cardClass: string;
  accentClass: string;
  chipClass: string;
  priorityBadgeClass: string;
  iconBoxClass: string;
  titleClass: string;
  icon: LucideIcon;
  priorityIcon: LucideIcon;
}

const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  GENERAL: 'General Advisory',
  CLEANUP_DRIVE: 'Clean-Up Drive',
  HOLIDAY_SCHEDULE: 'Holiday Collection Shift',
  EMERGENCY: 'Emergency Alert',
  POLICY_UPDATE: 'RA 9003 Policy Update',
};

export function getAnnouncementPriorityMeta(
  category: AnnouncementCategory,
  isPinned = false,
): AnnouncementPriorityMeta {
  const categoryLabel = CATEGORY_LABELS[category] ?? 'Community Notice';

  if (category === 'EMERGENCY') {
    return {
      tier: 'urgent',
      priorityLabel: 'Urgent Advisory',
      categoryLabel,
      cardClass: 'border-rose-300/90 bg-gradient-to-br from-rose-50/90 via-white to-rose-50/40',
      accentClass: 'bg-rose-600',
      chipClass: 'border border-rose-200 bg-rose-100/90 text-rose-900',
      priorityBadgeClass: 'border border-rose-300 bg-rose-600 text-white',
      iconBoxClass: 'bg-rose-100 text-rose-700',
      titleClass: 'text-rose-950',
      icon: AlertTriangle,
      priorityIcon: AlertTriangle,
    };
  }

  if (category === 'HOLIDAY_SCHEDULE' || category === 'POLICY_UPDATE') {
    return {
      tier: 'important',
      priorityLabel: 'Important Notice',
      categoryLabel,
      cardClass: 'border-amber-300/80 bg-gradient-to-br from-amber-50/60 via-white to-white',
      accentClass: 'bg-amber-500',
      chipClass: 'border border-amber-200 bg-amber-100/80 text-amber-900',
      priorityBadgeClass: 'border border-amber-300 bg-amber-100 text-amber-950',
      iconBoxClass: 'bg-amber-100 text-amber-700',
      titleClass: 'text-[#082f23]',
      icon: category === 'HOLIDAY_SCHEDULE' ? Calendar : ShieldAlert,
      priorityIcon: Info,
    };
  }

  if (category === 'CLEANUP_DRIVE') {
    return {
      tier: isPinned ? 'important' : 'general',
      priorityLabel: isPinned ? 'Important Notice' : 'Community Notice',
      categoryLabel,
      cardClass: isPinned
        ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-white'
        : 'border-slate-200/90 bg-white',
      accentClass: 'bg-emerald-600',
      chipClass: 'border border-emerald-200 bg-emerald-50 text-emerald-800',
      priorityBadgeClass: isPinned
        ? 'border border-emerald-300 bg-[#b6f23a] text-[#082f23]'
        : 'border border-emerald-200 bg-emerald-50 text-emerald-800',
      iconBoxClass: 'bg-emerald-100 text-emerald-700',
      titleClass: 'text-[#082f23]',
      icon: Sparkles,
      priorityIcon: isPinned ? Info : Sparkles,
    };
  }

  return {
    tier: isPinned ? 'important' : 'general',
    priorityLabel: isPinned ? 'Important Notice' : 'General Notice',
    categoryLabel,
    cardClass: isPinned
      ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-white'
      : 'border-slate-200/90 bg-white',
    accentClass: isPinned ? 'bg-emerald-600' : 'bg-emerald-400',
    chipClass: 'border border-slate-200 bg-slate-100 text-slate-700',
    priorityBadgeClass: isPinned
      ? 'border border-amber-300 bg-amber-100 text-amber-950'
      : 'border border-emerald-200 bg-emerald-50 text-emerald-800',
    iconBoxClass: 'bg-emerald-50 text-emerald-700',
    titleClass: 'text-[#082f23]',
    icon: FileText,
    priorityIcon: isPinned ? Info : FileText,
  };
}
