/**
 * Pure probes for the ministries editor helpers (docs/09 §22–§38, S3).
 *
 * These tests exercise the DTO ↔ form translation, validation, permission and
 * lifecycle helpers, plus the API client calls, without a DOM or a database.
 * The API remains the authority for authorization and version conflicts; these
 * are the client-side rules that can be verified in isolation.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { PermissionName } from '@shared/api';
import type { MinistryAdminDto } from '@shared/cms';
import {
  archiveMinistry,
  createMinistry,
  getMinistry,
  listMinistries,
  publishMinistry,
  scheduleMinistry,
  updateMinistry,
} from '../src/admin/src/lib/ministries-api';
import {
  availableMinistryLifecycleActions,
  emptyMinistryForm,
  formToCreateMinistryInput,
  formToUpdateMinistryInput,
  ministryFormsEqual,
  ministryPermissions,
  ministryToForm,
  normalizeMinistrySlug,
  validateMinistryForm,
} from '../src/admin/src/lib/ministries-form';

function granted(...permissions: PermissionName[]) {
  const set = new Set<PermissionName>(permissions);
  return (permission: PermissionName) => set.has(permission);
}

function fixture(
  overrides: Partial<MinistryAdminDto> = {},
): MinistryAdminDto {
  return {
    id: 'ministry-1',
    slug: 'jovenes',
    name: 'Jóvenes',
    shortDescription: 'Encuentros de la juventud.',
    description: 'Un espacio para crecer en comunidad.',
    coverMediaId: 'media-cover',
    contactEmail: 'jovenes@uci.example.org',
    contactPhone: '+54 11 5555-5555',
    meetingInfo: 'Viernes 19:00 en el salón.',
    ctaLabel: 'Sumate',
    ctaUrl: 'https://uci.example.org/jovenes',
    featured: true,
    seo: {
      title: 'Jóvenes',
      description: 'Encuentros de la juventud.',
      canonicalUrl: 'https://uci.example.org/ministerios/jovenes',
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
        data: [{ id: 'ministry-1' }],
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

describe('ministry form — DTO translation', () => {
  test('ministryToForm maps every editable field', () => {
    const form = ministryToForm(fixture());

    assert.equal(form.name, 'Jóvenes');
    assert.equal(form.slug, 'jovenes');
    assert.equal(form.shortDescription, 'Encuentros de la juventud.');
    assert.equal(form.description, 'Un espacio para crecer en comunidad.');
    assert.equal(form.coverMediaId, 'media-cover');
    assert.equal(form.contactEmail, 'jovenes@uci.example.org');
    assert.equal(form.contactPhone, '+54 11 5555-5555');
    assert.equal(form.meetingInfo, 'Viernes 19:00 en el salón.');
    assert.equal(form.ctaLabel, 'Sumate');
    assert.equal(form.ctaUrl, 'https://uci.example.org/jovenes');
    assert.equal(form.featured, true);
    assert.equal(
      form.seoCanonicalUrl,
      'https://uci.example.org/ministerios/jovenes',
    );
  });

  test('missing optional values become empty strings, not "null"', () => {
    const form = ministryToForm(
      fixture({
        shortDescription: null,
        description: null,
        coverMediaId: null,
        contactEmail: null,
        contactPhone: null,
        meetingInfo: null,
        ctaLabel: null,
        ctaUrl: null,
        seo: null,
      }),
    );

    assert.equal(form.shortDescription, '');
    assert.equal(form.description, '');
    assert.equal(form.coverMediaId, '');
    assert.equal(form.contactEmail, '');
    assert.equal(form.contactPhone, '');
    assert.equal(form.meetingInfo, '');
    assert.equal(form.ctaLabel, '');
    assert.equal(form.ctaUrl, '');
    assert.equal(form.seoTitle, '');
    assert.equal(form.seoCanonicalUrl, '');
  });

  test('ministryFormsEqual detects real edits', () => {
    const base = ministryToForm(fixture());
    assert.equal(ministryFormsEqual(base, { ...base }), true);
    assert.equal(
      ministryFormsEqual(base, { ...base, name: 'Otro nombre' }),
      false,
    );
    assert.equal(
      ministryFormsEqual(base, { ...base, featured: false }),
      false,
    );
  });
});

describe('ministry form — validation', () => {
  test('a name is required', () => {
    const values = emptyMinistryForm();
    assert.equal(
      validateMinistryForm(values).name,
      'El nombre es obligatorio.',
    );
  });

  test('a complete valid form has no errors', () => {
    const values = ministryToForm(fixture());
    assert.deepEqual(validateMinistryForm(values), {});
  });

  test('invalid email, CTA URL and SEO URLs are reported', () => {
    const values = {
      ...emptyMinistryForm(),
      name: 'Válido',
      contactEmail: 'no-es-un-email',
      ctaUrl: 'ftp://example.org/cta',
      seoCanonicalUrl: 'not-a-url',
      seoOgImageUrl: 'tambien-mal',
    };
    const errors = validateMinistryForm(values);

    assert.ok(errors.contactEmail);
    assert.ok(errors.ctaUrl);
    assert.ok(errors.seoCanonicalUrl);
    assert.ok(errors.seoOgImageUrl);
  });

  test('a slug that normalizes to nothing is rejected', () => {
    const values = { ...emptyMinistryForm(), name: 'Ok', slug: '---' };
    assert.ok(validateMinistryForm(values).slug);
  });
});

describe('ministry form — slugs and payloads', () => {
  test('normalizeMinistrySlug mirrors the server normalization', () => {
    assert.equal(normalizeMinistrySlug('  Jóvenes y Fe  '), 'jovenes-y-fe');
    assert.equal(normalizeMinistrySlug('Juan 14:15 — ¡Fe!'), 'juan-14-15-fe');
    assert.equal(normalizeMinistrySlug('---'), '');
  });

  test('create payload trims text, nulls optional values and omits an empty slug', () => {
    const values = {
      ...emptyMinistryForm(),
      name: '  Nuevo ministerio  ',
      shortDescription: '   ',
      contactEmail: '  ',
      featured: true,
      seoTitle: 'SEO',
    };
    const input = formToCreateMinistryInput(values);

    assert.equal(input.name, 'Nuevo ministerio');
    assert.equal(input.shortDescription, null);
    assert.equal(input.contactEmail, null);
    assert.equal(input.featured, true);
    assert.equal('slug' in input, false);
    assert.equal(input.seo?.title, 'SEO');
    assert.equal(input.seo?.description, null);
  });

  test('create payload includes an explicit slug when provided', () => {
    const values = {
      ...emptyMinistryForm(),
      name: 'Nuevo',
      slug: 'nuevo-ministerio',
    };
    assert.equal(formToCreateMinistryInput(values).slug, 'nuevo-ministerio');
  });

  test('update payload always carries the loaded version', () => {
    const values = ministryToForm(fixture());
    const input = formToUpdateMinistryInput(values, 3);

    assert.equal(input.version, 3);
    assert.equal(input.name, 'Jóvenes');
    assert.equal(input.slug, 'jovenes');
    assert.equal(input.coverMediaId, 'media-cover');
    assert.equal(input.ctaUrl, 'https://uci.example.org/jovenes');
    assert.equal(
      input.seo?.canonicalUrl,
      'https://uci.example.org/ministerios/jovenes',
    );
  });
});

describe('ministry actions — permissions and lifecycle', () => {
  test('ministryPermissions reads the exact permissions', () => {
    const permissions = ministryPermissions(
      granted('ministries.read', 'ministries.publish'),
    );

    assert.equal(permissions.read, true);
    assert.equal(permissions.publish, true);
    assert.equal(permissions.create, false);
    assert.equal(permissions.update, false);
    assert.equal(permissions.archive, false);
  });

  test('a draft offers publish, schedule and archive to an administrator', () => {
    const permissions = ministryPermissions(
      granted(
        'ministries.read',
        'ministries.update',
        'ministries.publish',
        'ministries.archive',
      ),
    );

    assert.deepEqual(availableMinistryLifecycleActions('draft', permissions), [
      'publish',
      'schedule',
      'archive',
    ]);
    assert.deepEqual(
      availableMinistryLifecycleActions('published', permissions),
      ['archive'],
    );
    assert.deepEqual(
      availableMinistryLifecycleActions('archived', permissions),
      ['publish'],
    );
  });

  test('an editor without publish/archive permissions sees no lifecycle action', () => {
    const permissions = ministryPermissions(
      granted('ministries.read', 'ministries.update'),
    );
    assert.deepEqual(availableMinistryLifecycleActions('draft', permissions), []);
  });
});

describe('ministry API client — endpoints and payloads', () => {
  test('listMinistries forwards pagination, filters and sort', async () => {
    const captured = await captureFetch(() =>
      listMinistries({
        page: 2,
        limit: 20,
        status: 'draft',
        search: 'fe y esperanza',
        sort: 'updatedAt',
        order: 'desc',
      }),
    );

    assert.equal(
      captured.url,
      '/api/v1/admin/ministries?page=2&limit=20&status=draft&search=fe+y+esperanza&sort=updatedAt&order=desc',
    );
    assert.equal(captured.init?.method ?? 'GET', 'GET');
  });

  test('getMinistry encodes the id', async () => {
    const captured = await captureFetch(() => getMinistry('a/b c'));
    assert.equal(captured.url, '/api/v1/admin/ministries/a%2Fb%20c');
  });

  test('createMinistry posts the body to the collection', async () => {
    const captured = await captureFetch(() =>
      createMinistry({ name: 'Jóvenes' }),
    );
    assert.equal(captured.url, '/api/v1/admin/ministries');
    assert.equal(captured.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      name: 'Jóvenes',
    });
  });

  test('updateMinistry PATCHes the id with the version', async () => {
    const captured = await captureFetch(() =>
      updateMinistry('ministry-1', { version: 3, name: 'Renombrado' }),
    );
    assert.equal(captured.url, '/api/v1/admin/ministries/ministry-1');
    assert.equal(captured.init?.method, 'PATCH');
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      version: 3,
      name: 'Renombrado',
    });
  });

  test('publish, schedule and archive hit their action endpoints', async () => {
    const publish = await captureFetch(() => publishMinistry('ministry-1'));
    assert.equal(publish.url, '/api/v1/admin/ministries/ministry-1/publish');
    assert.equal(publish.init?.method, 'POST');

    const schedule = await captureFetch(() =>
      scheduleMinistry('ministry-1', '2030-01-01T10:00:00.000Z'),
    );
    assert.equal(schedule.url, '/api/v1/admin/ministries/ministry-1/schedule');
    assert.deepEqual(JSON.parse(String(schedule.init?.body)), {
      publishAt: '2030-01-01T10:00:00.000Z',
    });

    const archive = await captureFetch(() => archiveMinistry('ministry-1'));
    assert.equal(archive.url, '/api/v1/admin/ministries/ministry-1/archive');
    assert.equal(archive.init?.method, 'POST');
  });
});
