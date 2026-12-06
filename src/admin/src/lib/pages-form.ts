/**
 * Pure page form model (docs/09 §22–§38, docs/05 §20).
 *
 * Keeps the editor's DTO ↔ form translation and validation out of React so the
 * rules are testable without a DOM. The API stays the final authority: the
 * client only catches obvious mistakes early, and every save carries the
 * `version` it loaded (a stale one is a 409 CONFLICT).
 */
import type { PermissionName } from '@shared/api';
import type {
  CreatePageInput,
  PageAdminDto,
  PageSeoInput,
  UpdatePageInput,
} from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import {
  contentToPageBlocks,
  PAGE_MAX_BLOCKS,
  pageBlocksToContent,
  validatePageBlocks,
  type PageBlock,
} from './pages-blocks';

/** Editable values of a page, all as controlled-input strings. */
export interface PageFormValues {
  title: string;
  slug: string;
  excerpt: string;
  coverMediaId: string;
  /** Structured content blocks, serialized to `Page.content` on save. */
  blocks: PageBlock[];
  seoTitle: string;
  seoDescription: string;
  seoCanonicalUrl: string;
  seoOgImageUrl: string;
}

export type PageFormField = keyof PageFormValues;
export type PageFormErrors = Partial<Record<PageFormField, string>>;

export function emptyPageForm(): PageFormValues {
  return {
    title: '',
    slug: '',
    excerpt: '',
    coverMediaId: '',
    blocks: [],
    seoTitle: '',
    seoDescription: '',
    seoCanonicalUrl: '',
    seoOgImageUrl: '',
  };
}

export function pageToForm(page: PageAdminDto): PageFormValues {
  return {
    title: page.title,
    slug: page.slug,
    excerpt: page.excerpt ?? '',
    coverMediaId: page.coverMediaId ?? '',
    blocks: contentToPageBlocks(page.content),
    seoTitle: page.seo?.title ?? '',
    seoDescription: page.seo?.description ?? '',
    seoCanonicalUrl: page.seo?.canonicalUrl ?? '',
    seoOgImageUrl: page.seo?.ogImageUrl ?? '',
  };
}

const SCALAR_KEYS: ReadonlyArray<Exclude<PageFormField, 'blocks'>> = [
  'title',
  'slug',
  'excerpt',
  'coverMediaId',
  'seoTitle',
  'seoDescription',
  'seoCanonicalUrl',
  'seoOgImageUrl',
];

/** True when the form has no unsaved difference from its baseline. */
export function pageFormsEqual(
  left: PageFormValues,
  right: PageFormValues,
): boolean {
  return (
    SCALAR_KEYS.every((key) => left[key] === right[key]) &&
    JSON.stringify(pageBlocksToContent(left.blocks)) ===
      JSON.stringify(pageBlocksToContent(right.blocks))
  );
}

/**
 * Normalize arbitrary text into the canonical slug format. Mirrors the server's
 * `normalizeSlug` so the editor shows the value that will actually be stored.
 */
export function normalizePageSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function trimOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 120;

/** Field-level validation for the editor. Empty means "no client-side error". */
export function validatePageForm(values: PageFormValues): PageFormErrors {
  const errors: PageFormErrors = {};

  if (values.title.trim().length === 0) {
    errors.title = 'El título es obligatorio.';
  }

  const slug = values.slug.trim();
  if (slug.length > 0) {
    const normalized = normalizePageSlug(slug);
    if (
      normalized.length === 0 ||
      normalized.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(normalized)
    ) {
      errors.slug =
        'Usá minúsculas, números y guiones (por ejemplo: quienes-somos).';
    }
  }

  if (values.blocks.length > PAGE_MAX_BLOCKS) {
    errors.blocks = `El contenido admite hasta ${PAGE_MAX_BLOCKS} bloques.`;
  } else {
    const firstBlockError = Object.values(validatePageBlocks(values.blocks))[0];
    if (firstBlockError) errors.blocks = firstBlockError;
  }

  const urlFields: Array<[PageFormField, string]> = [
    ['seoCanonicalUrl', 'La URL canónica debe ser http(s).'],
    ['seoOgImageUrl', 'La imagen Open Graph debe ser una URL http(s).'],
  ];
  for (const [field, message] of urlFields) {
    const value = values[field];
    if (typeof value === 'string' && value.trim().length > 0 && !isHttpUrl(value.trim())) {
      errors[field] = message;
    }
  }

  return errors;
}

function seoInput(values: PageFormValues): PageSeoInput {
  // Every key is sent so clearing a field actually clears the stored value; the
  // server treats an omitted key as "keep the existing value" (docs/08 §30).
  return {
    title: trimOrNull(values.seoTitle),
    description: trimOrNull(values.seoDescription),
    canonicalUrl: trimOrNull(values.seoCanonicalUrl),
    ogImageUrl: trimOrNull(values.seoOgImageUrl),
  };
}

function commonFields(values: PageFormValues) {
  return {
    title: values.title.trim(),
    excerpt: trimOrNull(values.excerpt),
    content: pageBlocksToContent(values.blocks),
    coverMediaId: trimOrNull(values.coverMediaId),
    seo: seoInput(values),
  };
}

export function formToCreatePageInput(values: PageFormValues): CreatePageInput {
  const slug = values.slug.trim();
  return {
    ...commonFields(values),
    // An omitted slug lets the server generate one from the title (docs/05 §27).
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export function formToUpdatePageInput(
  values: PageFormValues,
  version: number,
): UpdatePageInput {
  const slug = values.slug.trim();
  return {
    version,
    ...commonFields(values),
    // An empty slug keeps the stored one; only an explicit value is validated.
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export interface PagePermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  publish: boolean;
  archive: boolean;
}

export type HasPermission = (permission: PermissionName) => boolean;

export function pagePermissions(hasPermission: HasPermission): PagePermissions {
  return {
    read: hasPermission('pages.read'),
    create: hasPermission('pages.create'),
    update: hasPermission('pages.update'),
    publish: hasPermission('pages.publish'),
    archive: hasPermission('pages.archive'),
  };
}

/**
 * Pages expose only `publish` and `archive`: the API has no `schedule`
 * endpoint, so the editor does not invent one.
 */
export type PageLifecycleAction = 'publish' | 'archive';

const LIFECYCLE_FROM: Record<PageLifecycleAction, readonly ContentStatus[]> = {
  publish: ['draft', 'scheduled', 'unpublished', 'archived'],
  archive: ['draft', 'scheduled', 'published', 'unpublished'],
};

export function availablePageLifecycleActions(
  status: ContentStatus,
  permissions: PagePermissions,
): PageLifecycleAction[] {
  const actions: PageLifecycleAction[] = [];
  if (permissions.publish && LIFECYCLE_FROM.publish.includes(status)) {
    actions.push('publish');
  }
  if (permissions.archive && LIFECYCLE_FROM.archive.includes(status)) {
    actions.push('archive');
  }
  return actions;
}
