/**
 * Pure ministry form model (S3, docs/09 §22–§38).
 *
 * Keeps the editor DTO ↔ form translation and validation out of React so the
 * rules are testable without a DOM. The API remains the final authority.
 */
import type { PermissionName } from '@shared/api';
import type {
  CreateMinistryInput,
  MinistryAdminDto,
  MinistrySeoInput,
  UpdateMinistryInput,
} from '@shared/cms';
import type { ContentStatus } from '@shared/types';

export interface MinistryFormValues {
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  coverMediaId: string;
  contactEmail: string;
  contactPhone: string;
  meetingInfo: string;
  ctaLabel: string;
  ctaUrl: string;
  featured: boolean;
  seoTitle: string;
  seoDescription: string;
  seoCanonicalUrl: string;
  seoOgImageUrl: string;
}

export type MinistryFormField = keyof MinistryFormValues;
export type MinistryFormErrors = Partial<Record<MinistryFormField, string>>;

export function emptyMinistryForm(): MinistryFormValues {
  return {
    name: '',
    slug: '',
    shortDescription: '',
    description: '',
    coverMediaId: '',
    contactEmail: '',
    contactPhone: '',
    meetingInfo: '',
    ctaLabel: '',
    ctaUrl: '',
    featured: false,
    seoTitle: '',
    seoDescription: '',
    seoCanonicalUrl: '',
    seoOgImageUrl: '',
  };
}

export function ministryToForm(ministry: MinistryAdminDto): MinistryFormValues {
  return {
    name: ministry.name,
    slug: ministry.slug,
    shortDescription: ministry.shortDescription ?? '',
    description: ministry.description ?? '',
    coverMediaId: ministry.coverMediaId ?? '',
    contactEmail: ministry.contactEmail ?? '',
    contactPhone: ministry.contactPhone ?? '',
    meetingInfo: ministry.meetingInfo ?? '',
    ctaLabel: ministry.ctaLabel ?? '',
    ctaUrl: ministry.ctaUrl ?? '',
    featured: ministry.featured,
    seoTitle: ministry.seo?.title ?? '',
    seoDescription: ministry.seo?.description ?? '',
    seoCanonicalUrl: ministry.seo?.canonicalUrl ?? '',
    seoOgImageUrl: ministry.seo?.ogImageUrl ?? '',
  };
}

export function ministryFormsEqual(
  left: MinistryFormValues,
  right: MinistryFormValues,
): boolean {
  const keys: MinistryFormField[] = [
    'name',
    'slug',
    'shortDescription',
    'description',
    'coverMediaId',
    'contactEmail',
    'contactPhone',
    'meetingInfo',
    'ctaLabel',
    'ctaUrl',
    'featured',
    'seoTitle',
    'seoDescription',
    'seoCanonicalUrl',
    'seoOgImageUrl',
  ];
  return keys.every((key) => left[key] === right[key]);
}

export function normalizeMinistrySlug(value: string): string {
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 120;

export function validateMinistryForm(
  values: MinistryFormValues,
): MinistryFormErrors {
  const errors: MinistryFormErrors = {};

  if (values.name.trim().length === 0) {
    errors.name = 'El nombre es obligatorio.';
  }

  const slug = values.slug.trim();
  if (slug.length > 0) {
    const normalized = normalizeMinistrySlug(slug);
    if (
      normalized.length === 0 ||
      normalized.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(normalized)
    ) {
      errors.slug =
        'Usá minúsculas, números y guiones (por ejemplo: jovenes-y-fe).';
    }
  }

  const email = values.contactEmail.trim();
  if (email.length > 0 && !isEmail(email)) {
    errors.contactEmail = 'Ingresá un correo electrónico válido.';
  }

  const urlFields: Array<[MinistryFormField, string]> = [
    ['ctaUrl', 'El enlace de la llamada debe ser http(s).'],
    ['seoCanonicalUrl', 'La URL canónica debe ser http(s).'],
    ['seoOgImageUrl', 'La imagen Open Graph debe ser una URL http(s).'],
  ];
  for (const [field, message] of urlFields) {
    const value = values[field];
    if (
      typeof value === 'string' &&
      value.trim().length > 0 &&
      !isHttpUrl(value.trim())
    ) {
      errors[field] = message;
    }
  }

  return errors;
}

function seoInput(values: MinistryFormValues): MinistrySeoInput {
  return {
    title: trimOrNull(values.seoTitle),
    description: trimOrNull(values.seoDescription),
    canonicalUrl: trimOrNull(values.seoCanonicalUrl),
    ogImageUrl: trimOrNull(values.seoOgImageUrl),
  };
}

function commonFields(values: MinistryFormValues) {
  return {
    name: values.name.trim(),
    shortDescription: trimOrNull(values.shortDescription),
    description: trimOrNull(values.description),
    coverMediaId: trimOrNull(values.coverMediaId),
    contactEmail: trimOrNull(values.contactEmail),
    contactPhone: trimOrNull(values.contactPhone),
    meetingInfo: trimOrNull(values.meetingInfo),
    ctaLabel: trimOrNull(values.ctaLabel),
    ctaUrl: trimOrNull(values.ctaUrl),
    featured: values.featured,
    seo: seoInput(values),
  };
}

export function formToCreateMinistryInput(
  values: MinistryFormValues,
): CreateMinistryInput {
  const slug = values.slug.trim();
  return {
    ...commonFields(values),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export function formToUpdateMinistryInput(
  values: MinistryFormValues,
  version: number,
): UpdateMinistryInput {
  const slug = values.slug.trim();
  return {
    version,
    ...commonFields(values),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export interface MinistryPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  publish: boolean;
  archive: boolean;
}

export type HasPermission = (permission: PermissionName) => boolean;

/** Ministries use the `ministries.*` vocabulary, matching the server routes. */
export function ministryPermissions(
  hasPermission: HasPermission,
): MinistryPermissions {
  return {
    read: hasPermission('ministries.read'),
    create: hasPermission('ministries.create'),
    update: hasPermission('ministries.update'),
    publish: hasPermission('ministries.publish'),
    archive: hasPermission('ministries.archive'),
  };
}

export type MinistryLifecycleAction = 'publish' | 'schedule' | 'archive';

const LIFECYCLE_FROM: Record<
  MinistryLifecycleAction,
  readonly ContentStatus[]
> = {
  publish: ['draft', 'scheduled', 'unpublished', 'archived'],
  schedule: ['draft', 'scheduled', 'unpublished'],
  archive: ['draft', 'scheduled', 'published', 'unpublished'],
};

export function availableMinistryLifecycleActions(
  status: ContentStatus,
  permissions: MinistryPermissions,
): MinistryLifecycleAction[] {
  const actions: MinistryLifecycleAction[] = [];
  if (permissions.publish && LIFECYCLE_FROM.publish.includes(status)) {
    actions.push('publish');
  }
  if (permissions.publish && LIFECYCLE_FROM.schedule.includes(status)) {
    actions.push('schedule');
  }
  if (permissions.archive && LIFECYCLE_FROM.archive.includes(status)) {
    actions.push('archive');
  }
  return actions;
}
