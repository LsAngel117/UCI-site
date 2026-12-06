/**
 * Pure probes for the events editor helpers (S2, docs/09 §22–§38).
 *
 * These tests exercise the DTO ↔ form translation, validation, permission and
 * lifecycle helpers, plus the API client calls, without a DOM or a database.
 * The API remains the authority for authorization and version conflicts; these
 * are the client-side rules that can be verified in isolation.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { PermissionName } from '@shared/api';
import type { EventAdminDto, EventCategoryDto } from '@shared/cms';
import {
  archiveEvent,
  createEvent,
  createEventCategory,
  getEvent,
  listEventCategories,
  listEvents,
  publishEvent,
  scheduleEvent,
  updateEvent,
  updateEventCategory,
} from '../src/admin/src/lib/events-api';
import {
  availableEventLifecycleActions,
  emptyEventCategoryForm,
  emptyEventForm,
  eventCategoryFormsEqual,
  eventCategoryToForm,
  eventFormsEqual,
  eventPermissions,
  eventToForm,
  formToCreateEventCategoryInput,
  formToCreateEventInput,
  formToUpdateEventCategoryInput,
  formToUpdateEventInput,
  normalizeEventSlug,
  validateEventCategoryForm,
  validateEventForm,
} from '../src/admin/src/lib/events-form';

function granted(...permissions: PermissionName[]) {
  const set = new Set<PermissionName>(permissions);
  return (permission: PermissionName) => set.has(permission);
}

function fixture(overrides: Partial<EventAdminDto> = {}): EventAdminDto {
  return {
    id: 'event-1',
    slug: 'concierto-de-navidad',
    title: 'Concierto de Navidad',
    summary: 'Una noche de música y adoración.',
    description: 'El coro y la banda presentan un programa navideño.',
    categoryId: 'cat-1',
    category: {
      id: 'cat-1',
      name: 'Música',
      slug: 'musica',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    startAt: '2026-12-20T22:00:00.000Z',
    endAt: '2026-12-20T23:30:00.000Z',
    locationName: 'Salón principal',
    address: 'Av. Siempre Viva 123',
    city: 'Buenos Aires',
    coverMediaId: 'media-cover',
    registrationUrl: 'https://uci.example.org/eventos/concierto-de-navidad',
    featured: true,
    seo: {
      title: 'Concierto de Navidad',
      description: 'Una noche de música y adoración.',
      canonicalUrl: 'https://uci.example.org/eventos/concierto-de-navidad',
      ogImageUrl: 'https://uci.example.org/og.jpg',
    },
    status: 'draft',
    publishedAt: null,
    publishAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    version: 3,
    unpublishedAt: null,
    createdById: 'user-1',
    updatedById: 'user-1',
    ...overrides,
  };
}

const CATEGORY: EventCategoryDto = {
  id: 'cat-1',
  name: 'Música',
  slug: 'musica',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** Replace fetch for one call and hand back what the client sent. */
async function captureFetch(
  run: () => Promise<unknown>,
): Promise<{ url?: string; init?: RequestInit }> {
  const original = globalThis.fetch;
  const captured: { url?: string; init?: RequestInit } = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.url = String(input);
    captured.init = init;
    return new Response(
      JSON.stringify({
        data: [{ id: 'event-1' }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
  return captured;
}

describe('event form — DTO translation', () => {
  test('eventToForm maps every editable field', () => {
    const form = eventToForm(fixture());

    assert.equal(form.title, 'Concierto de Navidad');
    assert.equal(form.slug, 'concierto-de-navidad');
    assert.equal(form.summary, 'Una noche de música y adoración.');
    assert.equal(form.description, 'El coro y la banda presentan un programa navideño.');
    assert.equal(form.categoryId, 'cat-1');
    assert.equal(form.locationName, 'Salón principal');
    assert.equal(form.address, 'Av. Siempre Viva 123');
    assert.equal(form.city, 'Buenos Aires');
    assert.equal(form.coverMediaId, 'media-cover');
    assert.equal(
      form.registrationUrl,
      'https://uci.example.org/eventos/concierto-de-navidad',
    );
    assert.equal(form.featured, true);
    assert.equal(
      form.seoCanonicalUrl,
      'https://uci.example.org/eventos/concierto-de-navidad',
    );
  });

  test('ISO instants become local datetime-local values that round-trip', () => {
    const form = eventToForm(fixture());

    assert.ok(form.startAt.length > 0);
    assert.ok(form.endAt.length > 0);
    assert.equal(
      new Date(form.startAt).toISOString(),
      '2026-12-20T22:00:00.000Z',
    );
    assert.equal(
      new Date(form.endAt).toISOString(),
      '2026-12-20T23:30:00.000Z',
    );
  });

  test('missing optional values become empty strings, not "null"', () => {
    const form = eventToForm(
      fixture({
        summary: null,
        description: null,
        categoryId: null,
        category: null,
        startAt: null,
        endAt: null,
        locationName: null,
        address: null,
        city: null,
        coverMediaId: null,
        registrationUrl: null,
        seo: null,
      }),
    );

    assert.equal(form.summary, '');
    assert.equal(form.description, '');
    assert.equal(form.categoryId, '');
    assert.equal(form.startAt, '');
    assert.equal(form.endAt, '');
    assert.equal(form.locationName, '');
    assert.equal(form.address, '');
    assert.equal(form.city, '');
    assert.equal(form.coverMediaId, '');
    assert.equal(form.registrationUrl, '');
    assert.equal(form.seoTitle, '');
  });

  test('eventFormsEqual detects real edits', () => {
    const base = eventToForm(fixture());
    assert.equal(eventFormsEqual(base, { ...base }), true);
    assert.equal(
      eventFormsEqual(base, { ...base, title: 'Otro título' }),
      false,
    );
    assert.equal(eventFormsEqual(base, { ...base, featured: false }), false);
    assert.equal(
      eventFormsEqual(base, { ...base, categoryId: 'cat-2' }),
      false,
    );
  });
});

describe('event form — validation', () => {
  test('a title is required', () => {
    const values = emptyEventForm();
    assert.equal(validateEventForm(values).title, 'El título es obligatorio.');
  });

  test('a complete valid form has no errors', () => {
    const values = eventToForm(fixture());
    assert.deepEqual(validateEventForm(values), {});
  });

  test('an impossible start or end datetime is reported', () => {
    const values = {
      ...emptyEventForm(),
      title: 'Válido',
      startAt: '2026-02-31T10:00',
      endAt: 'no-es-fecha',
    };
    const errors = validateEventForm(values);

    assert.ok(errors.startAt);
    assert.ok(errors.endAt);
  });

  test('an end datetime before or equal to the start is rejected', () => {
    const before = {
      ...emptyEventForm(),
      title: 'Válido',
      startAt: '2026-11-15T10:00',
      endAt: '2026-11-15T09:00',
    };
    assert.ok(validateEventForm(before).endAt);

    const equal = {
      ...emptyEventForm(),
      title: 'Válido',
      startAt: '2026-11-15T10:00',
      endAt: '2026-11-15T10:00',
    };
    assert.ok(validateEventForm(equal).endAt);
  });

  test('registration and SEO URLs must be http(s)', () => {
    const values = {
      ...emptyEventForm(),
      title: 'Válido',
      registrationUrl: 'ftp://example.org/registro',
      seoCanonicalUrl: 'not-a-url',
      seoOgImageUrl: 'tambien-mal',
    };
    const errors = validateEventForm(values);

    assert.ok(errors.registrationUrl);
    assert.ok(errors.seoCanonicalUrl);
    assert.ok(errors.seoOgImageUrl);
  });

  test('a slug that normalizes to nothing is rejected', () => {
    const values = { ...emptyEventForm(), title: 'Ok', slug: '---' };
    assert.ok(validateEventForm(values).slug);
  });
});

describe('event form — slugs and payloads', () => {
  test('normalizeEventSlug mirrors the server normalization', () => {
    assert.equal(normalizeEventSlug('  Concierto de Navidad  '), 'concierto-de-navidad');
    assert.equal(normalizeEventSlug('Juan 14:15 — ¡Fe!'), 'juan-14-15-fe');
    assert.equal(normalizeEventSlug('---'), '');
  });

  test('create payload trims text, nulls optional values and omits an empty slug', () => {
    const values = {
      ...emptyEventForm(),
      title: '  Nuevo evento  ',
      summary: '   ',
      description: '   ',
      categoryId: '',
      startAt: '2030-05-01T10:00',
      endAt: '2030-05-01T12:00',
      locationName: '   ',
      address: '   ',
      city: '   ',
      coverMediaId: '',
      registrationUrl: '   ',
      featured: true,
      seoTitle: 'SEO',
    };
    const input = formToCreateEventInput(values);

    assert.equal(input.title, 'Nuevo evento');
    assert.equal(input.summary, null);
    assert.equal(input.description, null);
    assert.equal(input.categoryId, null);
    assert.equal(input.startAt, new Date('2030-05-01T10:00').toISOString());
    assert.equal(input.endAt, new Date('2030-05-01T12:00').toISOString());
    assert.equal(input.locationName, null);
    assert.equal(input.address, null);
    assert.equal(input.city, null);
    assert.equal(input.coverMediaId, null);
    assert.equal(input.registrationUrl, null);
    assert.equal(input.featured, true);
    assert.equal('slug' in input, false);
    assert.equal(input.seo?.title, 'SEO');
    assert.equal(input.seo?.description, null);
  });

  test('create payload includes an explicit slug when provided', () => {
    const values = {
      ...emptyEventForm(),
      title: 'Nuevo',
      slug: 'nuevo-evento',
    };
    assert.equal(formToCreateEventInput(values).slug, 'nuevo-evento');
  });

  test('update payload always carries the loaded version and category', () => {
    const values = eventToForm(fixture());
    const input = formToUpdateEventInput(values, 3);

    assert.equal(input.version, 3);
    assert.equal(input.title, 'Concierto de Navidad');
    assert.equal(input.slug, 'concierto-de-navidad');
    assert.equal(input.categoryId, 'cat-1');
    assert.equal(input.coverMediaId, 'media-cover');
    assert.equal(
      input.registrationUrl,
      'https://uci.example.org/eventos/concierto-de-navidad',
    );
    assert.equal(
      input.seo?.canonicalUrl,
      'https://uci.example.org/eventos/concierto-de-navidad',
    );
  });
});

describe('event category form', () => {
  test('eventCategoryToForm maps name and slug', () => {
    const form = eventCategoryToForm(CATEGORY);
    assert.deepEqual(form, { name: 'Música', slug: 'musica' });
    assert.equal(eventCategoryFormsEqual(form, { ...form }), true);
    assert.equal(
      eventCategoryFormsEqual(form, { ...form, name: 'Arte' }),
      false,
    );
  });

  test('a category name is required and the slug is validated', () => {
    assert.equal(
      validateEventCategoryForm(emptyEventCategoryForm()).name,
      'El nombre es obligatorio.',
    );
    const values = { name: 'Ok', slug: '---' };
    assert.ok(validateEventCategoryForm(values).slug);
  });

  test('category payloads trim the name and omit an empty slug', () => {
    const create = formToCreateEventCategoryInput({
      name: '  Música  ',
      slug: '',
    });
    assert.equal(create.name, 'Música');
    assert.equal('slug' in create, false);

    const update = formToUpdateEventCategoryInput({
      name: '  Música  ',
      slug: 'musica',
    });
    assert.deepEqual(update, { name: 'Música', slug: 'musica' });
  });
});

describe('event actions — permissions and lifecycle', () => {
  test('eventPermissions reads the exact permissions', () => {
    const permissions = eventPermissions(granted('events.read', 'events.publish'));

    assert.equal(permissions.read, true);
    assert.equal(permissions.publish, true);
    assert.equal(permissions.create, false);
    assert.equal(permissions.update, false);
    assert.equal(permissions.archive, false);
  });

  test('a draft offers publish, schedule and archive to an administrator', () => {
    const permissions = eventPermissions(
      granted(
        'events.read',
        'events.update',
        'events.publish',
        'events.archive',
      ),
    );

    assert.deepEqual(availableEventLifecycleActions('draft', permissions), [
      'publish',
      'schedule',
      'archive',
    ]);
    assert.deepEqual(availableEventLifecycleActions('published', permissions), [
      'archive',
    ]);
    assert.deepEqual(availableEventLifecycleActions('archived', permissions), [
      'publish',
    ]);
  });

  test('an editor without publish/archive permissions sees no lifecycle action', () => {
    const permissions = eventPermissions(
      granted('events.read', 'events.update'),
    );
    assert.deepEqual(availableEventLifecycleActions('draft', permissions), []);
  });
});

describe('event API client — endpoints and payloads', () => {
  test('listEvents forwards pagination, filters, category and sort', async () => {
    const captured = await captureFetch(() =>
      listEvents({
        page: 2,
        limit: 20,
        status: 'draft',
        search: 'fe y esperanza',
        categoryId: 'cat-1',
        sort: 'startAt',
        order: 'asc',
      }),
    );

    assert.equal(
      captured.url,
      '/api/v1/admin/events?page=2&limit=20&status=draft&search=fe+y+esperanza&categoryId=cat-1&sort=startAt&order=asc',
    );
    assert.equal(captured.init?.method ?? 'GET', 'GET');
  });

  test('getEvent encodes the id', async () => {
    const captured = await captureFetch(() => getEvent('a/b c'));
    assert.equal(captured.url, '/api/v1/admin/events/a%2Fb%20c');
  });

  test('createEvent posts the body to the collection', async () => {
    const captured = await captureFetch(() =>
      createEvent({ title: 'Concierto de Navidad' }),
    );
    assert.equal(captured.url, '/api/v1/admin/events');
    assert.equal(captured.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      title: 'Concierto de Navidad',
    });
  });

  test('updateEvent PATCHes the id with the version', async () => {
    const captured = await captureFetch(() =>
      updateEvent('event-1', { version: 3, title: 'Renombrado' }),
    );
    assert.equal(captured.url, '/api/v1/admin/events/event-1');
    assert.equal(captured.init?.method, 'PATCH');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      version: 3,
      title: 'Renombrado',
    });
  });

  test('publish, schedule and archive hit their action endpoints', async () => {
    const publish = await captureFetch(() => publishEvent('event-1'));
    assert.equal(publish.url, '/api/v1/admin/events/event-1/publish');
    assert.equal(publish.init?.method, 'POST');

    const schedule = await captureFetch(() =>
      scheduleEvent('event-1', '2030-01-01T10:00:00.000Z'),
    );
    assert.equal(schedule.url, '/api/v1/admin/events/event-1/schedule');
    assert.deepEqual(JSON.parse(String(schedule.init?.body)), {
      publishAt: '2030-01-01T10:00:00.000Z',
    });

    const archive = await captureFetch(() => archiveEvent('event-1'));
    assert.equal(archive.url, '/api/v1/admin/events/event-1/archive');
    assert.equal(archive.init?.method, 'POST');
  });
});

describe('event category API client — endpoints and payloads', () => {
  test('listEventCategories forwards pagination, search and sort', async () => {
    const captured = await captureFetch(() =>
      listEventCategories({
        page: 1,
        limit: 100,
        search: 'fe',
        sort: 'name',
        order: 'asc',
      }),
    );

    assert.equal(
      captured.url,
      '/api/v1/admin/event-categories?page=1&limit=100&search=fe&sort=name&order=asc',
    );
  });

  test('createEventCategory posts the body to the collection', async () => {
    const captured = await captureFetch(() =>
      createEventCategory({ name: 'Música' }),
    );
    assert.equal(captured.url, '/api/v1/admin/event-categories');
    assert.equal(captured.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      name: 'Música',
    });
  });

  test('updateEventCategory PATCHes the id', async () => {
    const captured = await captureFetch(() =>
      updateEventCategory('cat-1', { name: 'Arte', slug: 'arte' }),
    );
    assert.equal(captured.url, '/api/v1/admin/event-categories/cat-1');
    assert.equal(captured.init?.method, 'PATCH');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      name: 'Arte',
      slug: 'arte',
    });
  });
});
