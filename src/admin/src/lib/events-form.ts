/**
 * Pure event form model (S2, docs/09 §22–§38).
 *
 * Keeps the editor DTO ↔ form translation and validation out of React so the
 * rules are testable without a DOM. The API remains the final authority.
 *
 * Events carry ISO-8601 *instants* (start/end), so the form edits them with
 * `<input type="datetime-local">` and converts to UTC on save. Event categories
 * are event-owned taxonomy; their tiny CRUD form lives here too.
 */
import type { PermissionName } from '@shared/api';
import type {
  CreateEventCategoryInput,
  CreateEventInput,
  EventAdminDto,
  EventCategoryDto,
  EventSeoInput,
  UpdateEventCategoryInput,
  UpdateEventInput,
} from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import { toDateTimeLocalValue } from './sermons-form';

export interface EventFormValues {
  title: string;
  slug: string;
  summary: string;
  description: string;
  categoryId: string;
  /** Local `<input type="datetime-local">` value for the start instant. */
  startAt: string;
  /** Local `<input type="datetime-local">` value for the end instant. */
  endAt: string;
  locationName: string;
  address: string;
  city: string;
  coverMediaId: string;
  registrationUrl: string;
  featured: boolean;
  seoTitle: string;
  seoDescription: string;
  seoCanonicalUrl: string;
  seoOgImageUrl: string;
}

export type EventFormField = keyof EventFormValues;
export type EventFormErrors = Partial<Record<EventFormField, string>>;

export function emptyEventForm(): EventFormValues {
  return {
    title: '',
    slug: '',
    summary: '',
    description: '',
    categoryId: '',
    startAt: '',
    endAt: '',
    locationName: '',
    address: '',
    city: '',
    coverMediaId: '',
    registrationUrl: '',
    featured: false,
    seoTitle: '',
    seoDescription: '',
    seoCanonicalUrl: '',
    seoOgImageUrl: '',
  };
}

export function eventToForm(event: EventAdminDto): EventFormValues {
  return {
    title: event.title,
    slug: event.slug,
    summary: event.summary ?? '',
    description: event.description ?? '',
    categoryId: event.categoryId ?? '',
    startAt: toDateTimeLocalValue(event.startAt),
    endAt: toDateTimeLocalValue(event.endAt),
    locationName: event.locationName ?? '',
    address: event.address ?? '',
    city: event.city ?? '',
    coverMediaId: event.coverMediaId ?? '',
    registrationUrl: event.registrationUrl ?? '',
    featured: event.featured,
    seoTitle: event.seo?.title ?? '',
    seoDescription: event.seo?.description ?? '',
    seoCanonicalUrl: event.seo?.canonicalUrl ?? '',
    seoOgImageUrl: event.seo?.ogImageUrl ?? '',
  };
}

export function eventFormsEqual(
  left: EventFormValues,
  right: EventFormValues,
): boolean {
  const keys: EventFormField[] = [
    'title',
    'slug',
    'summary',
    'description',
    'categoryId',
    'startAt',
    'endAt',
    'locationName',
    'address',
    'city',
    'coverMediaId',
    'registrationUrl',
    'featured',
    'seoTitle',
    'seoDescription',
    'seoCanonicalUrl',
    'seoOgImageUrl',
  ];
  return keys.every((key) => left[key] === right[key]);
}

export function normalizeEventSlug(value: string): string {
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

const DATETIME_LOCAL_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Strictly parse a `datetime-local` value in the browser's timezone.
 *
 * `new Date('2026-02-31T10:00')` silently rolls over to March 3, so the fields
 * are checked back against the parsed Date and an impossible day is rejected
 * instead of being submitted as a different instant.
 */
function parseDateTimeLocal(value: string): Date | null {
  const match = DATETIME_LOCAL_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  const date = new Date(year, month - 1, day, hour, minute, second);
  if (Number.isNaN(date.getTime())) return null;
  const sameFields =
    date.getFullYear() === year &&
    date.getMonth() + 1 === month &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute;
  return sameFields ? date : null;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 120;

export function validateEventForm(values: EventFormValues): EventFormErrors {
  const errors: EventFormErrors = {};

  if (values.title.trim().length === 0) {
    errors.title = 'El título es obligatorio.';
  }

  const slug = values.slug.trim();
  if (slug.length > 0) {
    const normalized = normalizeEventSlug(slug);
    if (
      normalized.length === 0 ||
      normalized.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(normalized)
    ) {
      errors.slug =
        'Usá minúsculas, números y guiones (por ejemplo: concierto-de-navidad).';
    }
  }

  const start = values.startAt.trim().length > 0
    ? parseDateTimeLocal(values.startAt)
    : null;
  if (values.startAt.trim().length > 0 && start === null) {
    errors.startAt = 'Ingresá una fecha y hora válidas.';
  }

  const end = values.endAt.trim().length > 0
    ? parseDateTimeLocal(values.endAt)
    : null;
  if (values.endAt.trim().length > 0 && end === null) {
    errors.endAt = 'Ingresá una fecha y hora válidas.';
  }

  if (start && end && end.getTime() <= start.getTime()) {
    errors.endAt = 'La fecha de fin debe ser posterior al inicio.';
  }

  const urlFields: Array<[EventFormField, string]> = [
    ['registrationUrl', 'La URL de inscripción debe ser http(s).'],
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

function isoOrNull(value: string): string | null {
  const parsed = parseDateTimeLocal(value.trim());
  return parsed ? parsed.toISOString() : null;
}

function seoInput(values: EventFormValues): EventSeoInput {
  return {
    title: trimOrNull(values.seoTitle),
    description: trimOrNull(values.seoDescription),
    canonicalUrl: trimOrNull(values.seoCanonicalUrl),
    ogImageUrl: trimOrNull(values.seoOgImageUrl),
  };
}

function commonFields(values: EventFormValues) {
  return {
    title: values.title.trim(),
    summary: trimOrNull(values.summary),
    description: trimOrNull(values.description),
    categoryId: trimOrNull(values.categoryId),
    startAt: isoOrNull(values.startAt),
    endAt: isoOrNull(values.endAt),
    locationName: trimOrNull(values.locationName),
    address: trimOrNull(values.address),
    city: trimOrNull(values.city),
    coverMediaId: trimOrNull(values.coverMediaId),
    registrationUrl: trimOrNull(values.registrationUrl),
    featured: values.featured,
    seo: seoInput(values),
  };
}

export function formToCreateEventInput(
  values: EventFormValues,
): CreateEventInput {
  const slug = values.slug.trim();
  return {
    ...commonFields(values),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export function formToUpdateEventInput(
  values: EventFormValues,
  version: number,
): UpdateEventInput {
  const slug = values.slug.trim();
  return {
    version,
    ...commonFields(values),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

// ---------------------------------------------------------------------------
// Event categories (event-owned taxonomy, `events.*` permissions)
// ---------------------------------------------------------------------------

export interface EventCategoryFormValues {
  name: string;
  slug: string;
}

export type EventCategoryFormField = keyof EventCategoryFormValues;
export type EventCategoryFormErrors = Partial<
  Record<EventCategoryFormField, string>
>;

export function emptyEventCategoryForm(): EventCategoryFormValues {
  return { name: '', slug: '' };
}

export function eventCategoryToForm(
  category: EventCategoryDto,
): EventCategoryFormValues {
  return { name: category.name, slug: category.slug };
}

export function eventCategoryFormsEqual(
  left: EventCategoryFormValues,
  right: EventCategoryFormValues,
): boolean {
  return left.name === right.name && left.slug === right.slug;
}

export function validateEventCategoryForm(
  values: EventCategoryFormValues,
): EventCategoryFormErrors {
  const errors: EventCategoryFormErrors = {};

  if (values.name.trim().length === 0) {
    errors.name = 'El nombre es obligatorio.';
  }

  const slug = values.slug.trim();
  if (slug.length > 0) {
    const normalized = normalizeEventSlug(slug);
    if (
      normalized.length === 0 ||
      normalized.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(normalized)
    ) {
      errors.slug =
        'Usá minúsculas, números y guiones (por ejemplo: musica-y-arte).';
    }
  }

  return errors;
}

export function formToCreateEventCategoryInput(
  values: EventCategoryFormValues,
): CreateEventCategoryInput {
  const slug = values.slug.trim();
  return {
    name: values.name.trim(),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

export function formToUpdateEventCategoryInput(
  values: EventCategoryFormValues,
): UpdateEventCategoryInput {
  const slug = values.slug.trim();
  return {
    name: values.name.trim(),
    ...(slug.length > 0 ? { slug } : {}),
  };
}

// ---------------------------------------------------------------------------
// Permissions and lifecycle
// ---------------------------------------------------------------------------

export interface EventPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  publish: boolean;
  archive: boolean;
}

export type HasPermission = (permission: PermissionName) => boolean;

/** Events use the `events.*` vocabulary, matching the server routes. */
export function eventPermissions(
  hasPermission: HasPermission,
): EventPermissions {
  return {
    read: hasPermission('events.read'),
    create: hasPermission('events.create'),
    update: hasPermission('events.update'),
    publish: hasPermission('events.publish'),
    archive: hasPermission('events.archive'),
  };
}

export type EventLifecycleAction = 'publish' | 'schedule' | 'archive';

const LIFECYCLE_FROM: Record<
  EventLifecycleAction,
  readonly ContentStatus[]
> = {
  publish: ['draft', 'scheduled', 'unpublished', 'archived'],
  schedule: ['draft', 'scheduled', 'unpublished'],
  archive: ['draft', 'scheduled', 'published', 'unpublished'],
};

export function availableEventLifecycleActions(
  status: ContentStatus,
  permissions: EventPermissions,
): EventLifecycleAction[] {
  const actions: EventLifecycleAction[] = [];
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
