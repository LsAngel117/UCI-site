/**
 * Page structured-content blocks (docs/05 §20, docs/09 §22–§27).
 *
 * Pages store `Page.content` as a JSON *object* (the page service rejects a
 * bare array), and the public site renders it through
 * `src/web/lib/page-content.ts` (`normalizePageContent`). This module owns the
 * one closed block set that helper understands, so the editor can never produce
 * an element the renderer would drop and never accepts HTML.
 *
 * Stored shape:
 *
 * ```json
 * { "blocks": [
 *   { "type": "heading",   "level": 2, "text": "Bienvenido" },
 *   { "type": "paragraph", "text": "..." },
 *   { "type": "list",      "ordered": false, "items": ["...", "..."] },
 *   { "type": "quote",     "text": "...", "cite": "..." },
 *   { "type": "cta",       "label": "Conócenos", "href": "/nosotros" },
 *   { "type": "image",     "src": "/media/foto.jpg", "alt": "..." }
 * ] }
 * ```
 *
 * All helpers are pure and testable without a DOM.
 */
import type { PageContent, PageContentValue } from '@shared/cms';

export type PageBlockType =
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'quote'
  | 'cta'
  | 'image';

export interface PageHeadingBlock {
  type: 'heading';
  level: 2 | 3;
  text: string;
}

export interface PageParagraphBlock {
  type: 'paragraph';
  text: string;
}

export interface PageListBlock {
  type: 'list';
  ordered: boolean;
  items: string[];
}

export interface PageQuoteBlock {
  type: 'quote';
  text: string;
  cite: string;
}

export interface PageCtaBlock {
  type: 'cta';
  label: string;
  href: string;
}

export interface PageImageBlock {
  type: 'image';
  src: string;
  alt: string;
  caption: string;
}

export type PageBlock =
  | PageHeadingBlock
  | PageParagraphBlock
  | PageListBlock
  | PageQuoteBlock
  | PageCtaBlock
  | PageImageBlock;

/** Defensive upper bounds, mirroring the public renderer. */
export const PAGE_MAX_BLOCKS = 100;
export const PAGE_MAX_LIST_ITEMS = 50;

export const PAGE_BLOCK_TYPES: ReadonlyArray<{
  value: PageBlockType;
  label: string;
}> = [
  { value: 'paragraph', label: 'Párrafo' },
  { value: 'heading', label: 'Título de sección' },
  { value: 'list', label: 'Lista' },
  { value: 'quote', label: 'Cita' },
  { value: 'cta', label: 'Llamado a la acción' },
  { value: 'image', label: 'Imagen' },
];

export function emptyPageBlock(type: PageBlockType): PageBlock {
  switch (type) {
    case 'heading':
      return { type: 'heading', level: 2, text: '' };
    case 'list':
      return { type: 'list', ordered: false, items: [''] };
    case 'quote':
      return { type: 'quote', text: '', cite: '' };
    case 'cta':
      return { type: 'cta', label: '', href: '' };
    case 'image':
      return { type: 'image', src: '', alt: '', caption: '' };
    case 'paragraph':
    default:
      return { type: 'paragraph', text: '' };
  }
}

function record(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Convert one stored block into an editable block, mirroring the aliases the
 * public renderer accepts (`text`/`body`, `cta`/`button`, ...). Unknown shapes
 * are dropped instead of being carried around as opaque data.
 */
function storedBlockToPageBlock(value: unknown): PageBlock | null {
  const block = record(value);
  if (!block) return null;

  switch (block.type) {
    case 'heading':
      return {
        type: 'heading',
        level: block.level === 3 ? 3 : 2,
        text: text(block.text ?? block.title),
      };
    case 'paragraph':
    case 'text':
      return {
        type: 'paragraph',
        text: text(block.text ?? block.body ?? block.content),
      };
    case 'list':
      return {
        type: 'list',
        ordered: block.ordered === true,
        items: Array.isArray(block.items)
          ? block.items.map(text).slice(0, PAGE_MAX_LIST_ITEMS)
          : [''],
      };
    case 'quote':
      return {
        type: 'quote',
        text: text(block.text),
        cite: text(block.cite),
      };
    case 'cta':
    case 'button':
      return {
        type: 'cta',
        label: text(block.label ?? block.text),
        href: text(block.href),
      };
    case 'image':
      return {
        type: 'image',
        src: text(block.src),
        alt: text(block.alt),
        caption: text(block.caption),
      };
    default:
      return null;
  }
}

function convertBlockArray(value: unknown): PageBlock[] {
  if (!Array.isArray(value)) return [];
  const blocks: PageBlock[] = [];
  for (const entry of value.slice(0, PAGE_MAX_BLOCKS)) {
    const block = storedBlockToPageBlock(entry);
    if (block) blocks.push(block);
  }
  return blocks;
}

/**
 * Flatten the legacy `sections` shape into editable blocks. This is the same
 * editorial projection `normalizePageContent` performs, so an older page can be
 * opened in the block editor without losing its text.
 */
function sectionsToPageBlocks(value: unknown): PageBlock[] {
  if (!Array.isArray(value)) return [];
  const blocks: PageBlock[] = [];

  for (const raw of value.slice(0, PAGE_MAX_BLOCKS)) {
    const section = record(raw);
    if (!section) continue;

    const heading = trimmed(section.heading) || trimmed(section.title);
    if (heading) blocks.push({ type: 'heading', level: 2, text: heading });

    const body =
      trimmed(section.body) ||
      trimmed(section.text) ||
      trimmed(section.description);
    if (body) blocks.push({ type: 'paragraph', text: body });

    if (Array.isArray(section.paragraphs)) {
      for (const paragraph of section.paragraphs.slice(0, PAGE_MAX_BLOCKS)) {
        const text = trimmed(paragraph);
        if (text) blocks.push({ type: 'paragraph', text });
      }
    }

    if (Array.isArray(section.items)) {
      const items = section.items.map(text).slice(0, PAGE_MAX_LIST_ITEMS);
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered: section.ordered === true, items });
      }
    }

    const label = trimmed(section.label) || trimmed(section.text);
    const href = trimmed(section.href);
    if (label && href) {
      blocks.push({ type: 'cta', label, href });
    }

    if (blocks.length >= PAGE_MAX_BLOCKS) break;
  }

  return blocks.slice(0, PAGE_MAX_BLOCKS);
}

/**
 * Read stored page content into editable blocks.
 *
 * Precedence mirrors `normalizePageContent`: `blocks` → `sections` → a plain
 * `paragraphs`/`body` fallback. A bare array is also accepted because the
 * sermon rich body uses that shape and a page snapshot may carry it.
 */
export function contentToPageBlocks(
  content: PageContent | PageContentValue[] | null | undefined,
): PageBlock[] {
  if (!content) return [];

  if (Array.isArray(content)) return convertBlockArray(content);

  const stored = content as Record<string, unknown>;

  const fromBlocks = convertBlockArray(stored.blocks);
  if (fromBlocks.length > 0) return fromBlocks;

  const fromSections = sectionsToPageBlocks(stored.sections);
  if (fromSections.length > 0) return fromSections;

  const fallback: PageBlock[] = [];
  if (Array.isArray(stored.paragraphs)) {
    for (const paragraph of stored.paragraphs.slice(0, PAGE_MAX_BLOCKS)) {
      const value = trimmed(paragraph);
      if (value) fallback.push({ type: 'paragraph', text: value });
    }
  }
  const body =
    trimmed(stored.body) ||
    trimmed(stored.description) ||
    trimmed(stored.text);
  if (body) fallback.push({ type: 'paragraph', text: body });

  return fallback.slice(0, PAGE_MAX_BLOCKS);
}

/** Root-relative (single slash) or an explicit safe protocol. */
export function isSafePageHref(value: string): boolean {
  const href = value.trim();
  if (href.length === 0) return false;
  if (href.startsWith('//')) return false;
  if (href.startsWith('/')) return true;
  return /^(https?:|mailto:|tel:)/i.test(href);
}

/** Same-origin/absolute http(s) image source only. */
export function isSafePageImageSrc(value: string): boolean {
  const src = value.trim();
  if (src.length === 0) return false;
  if (src.startsWith('//')) return false;
  if (src.startsWith('/')) return true;
  return /^https?:\/\//i.test(src);
}

/**
 * Serialize editable blocks into `Page.content`. Empty blocks are dropped so an
 * untouched editor saves `null` instead of a meaningless body, and only the
 * closed set above is ever emitted.
 */
export function pageBlocksToContent(
  blocks: readonly PageBlock[],
): PageContent | null {
  const content: PageContentValue[] = [];

  for (const block of blocks.slice(0, PAGE_MAX_BLOCKS)) {
    switch (block.type) {
      case 'heading': {
        const value = block.text.trim();
        if (value) {
          content.push({ type: 'heading', level: block.level, text: value });
        }
        break;
      }
      case 'paragraph': {
        const value = block.text.trim();
        if (value) content.push({ type: 'paragraph', text: value });
        break;
      }
      case 'list': {
        const items = block.items
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, PAGE_MAX_LIST_ITEMS);
        if (items.length > 0) {
          content.push({ type: 'list', ordered: block.ordered, items });
        }
        break;
      }
      case 'quote': {
        const value = block.text.trim();
        const cite = block.cite.trim();
        if (value) {
          content.push(
            cite
              ? { type: 'quote', text: value, cite }
              : { type: 'quote', text: value },
          );
        }
        break;
      }
      case 'cta': {
        const label = block.label.trim();
        const href = block.href.trim();
        if (label && href) content.push({ type: 'cta', label, href });
        break;
      }
      case 'image': {
        const src = block.src.trim();
        if (src) {
          const alt = block.alt.trim();
          const caption = block.caption.trim();
          content.push(
            caption
              ? { type: 'image', src, alt, caption }
              : { type: 'image', src, alt },
          );
        }
        break;
      }
      default:
        break;
    }
  }

  return content.length > 0 ? { blocks: content } : null;
}

export type PageBlockErrors = Record<string, string>;

/** Validate every block; errors are keyed by block index (`"0"`, `"2"`). */
export function validatePageBlocks(
  blocks: readonly PageBlock[],
): PageBlockErrors {
  const errors: PageBlockErrors = {};

  blocks.forEach((block, index) => {
    const key = String(index);
    switch (block.type) {
      case 'heading':
      case 'paragraph':
        if (!block.text.trim()) {
          errors[key] = 'Escribí el texto de este bloque.';
        }
        break;
      case 'list':
        if (block.items.every((item) => !item.trim())) {
          errors[key] = 'Agregá al menos un ítem.';
        } else if (block.items.filter((item) => item.trim()).length > PAGE_MAX_LIST_ITEMS) {
          errors[key] = `Una lista admite hasta ${PAGE_MAX_LIST_ITEMS} ítems.`;
        }
        break;
      case 'quote':
        if (!block.text.trim()) errors[key] = 'Escribí la cita.';
        break;
      case 'cta':
        if (!block.label.trim()) {
          errors[key] = 'Escribí el texto del botón.';
        } else if (!isSafePageHref(block.href)) {
          errors[key] =
            'Usá una ruta interna (/), una URL http(s), mailto o tel.';
        }
        break;
      case 'image':
        if (!isSafePageImageSrc(block.src)) {
          errors[key] = 'Usá una ruta interna (/media/…) o una URL http(s).';
        }
        break;
      default:
        break;
    }
  });

  return errors;
}

/** Move one block up/down; returns the same array for an out-of-range move. */
export function movePageBlock(
  blocks: readonly PageBlock[],
  index: number,
  direction: -1 | 1,
): PageBlock[] {
  const target = index + direction;
  if (index < 0 || index >= blocks.length || target < 0 || target >= blocks.length) {
    return [...blocks];
  }
  const next = [...blocks];
  const [block] = next.splice(index, 1);
  next.splice(target, 0, block!);
  return next;
}

/** Replace one block without mutating the source array. */
export function updatePageBlock<T extends PageBlock>(
  blocks: readonly PageBlock[],
  index: number,
  next: T,
): PageBlock[] {
  return blocks.map((block, position) => (position === index ? next : block));
}
