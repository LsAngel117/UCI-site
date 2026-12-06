/**
 * Pure probes for the Personas admin helpers (S4, docs/05 §7).
 *
 * These tests exercise the DTO ↔ form translation, the auto display name,
 * validation, permission mapping, query construction and the thin API relay
 * without a DOM or a database. The API remains the authority for authorization
 * and field validation; these are the client-side rules that can be verified in
 * isolation.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { PermissionName } from '@shared/api';
import type { PersonDto } from '@shared/cms';
import {
  buildPersonListQuery,
  composeDisplayName,
  effectiveDisplayName,
  emptyPersonForm,
  formToCreatePersonInput,
  formToUpdatePersonInput,
  personPermissions,
  personToForm,
  personFormsEqual,
  validatePersonForm,
} from '../src/admin/src/lib/people-form';
import {
  createPerson,
  findPerson,
  updatePerson,
} from '../src/admin/src/lib/people-api';

function granted(...permissions: PermissionName[]) {
  const set = new Set<PermissionName>(permissions);
  return (permission: PermissionName) => set.has(permission);
}

function fixture(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'person-1',
    firstName: 'Ana',
    lastName: 'Gómez',
    displayName: 'Ana Gómez',
    role: 'Predicadora',
    photoMediaId: 'media-photo',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('person form — DTO translation', () => {
  test('personToForm maps every editable field', () => {
    const form = personToForm(fixture());

    assert.equal(form.firstName, 'Ana');
    assert.equal(form.lastName, 'Gómez');
    assert.equal(form.displayName, 'Ana Gómez');
    assert.equal(form.role, 'Predicadora');
    assert.equal(form.photoMediaId, 'media-photo');
    assert.equal(form.active, true);
  });

  test('missing optional values become empty strings, not "null"', () => {
    const form = personToForm(fixture({ role: null, photoMediaId: null, active: false }));

    assert.equal(form.role, '');
    assert.equal(form.photoMediaId, '');
    assert.equal(form.active, false);
  });

  test('personFormsEqual detects real edits and ignores equal forms', () => {
    const base = personToForm(fixture());

    assert.equal(personFormsEqual(base, { ...base }), true);
    assert.equal(personFormsEqual(base, { ...base, role: 'Otra cosa' }), false);
    assert.equal(personFormsEqual(base, { ...base, active: false }), false);
  });
});

describe('person form — automatic display name', () => {
  test('composeDisplayName joins trimmed first and last names', () => {
    assert.equal(composeDisplayName({ ...emptyPersonForm(), firstName: ' Ana ', lastName: ' Gómez ' }), 'Ana Gómez');
    assert.equal(composeDisplayName(emptyPersonForm()), '');
  });

  test('effectiveDisplayName prefers the explicit value and falls back to the full name', () => {
    const empty = { ...emptyPersonForm(), firstName: 'Ana', lastName: 'Gómez' };
    assert.equal(effectiveDisplayName({ ...empty, displayName: 'Pastora Ana' }), 'Pastora Ana');
    assert.equal(effectiveDisplayName(empty), 'Ana Gómez');
  });
});

describe('person form — validation', () => {
  test('first and last name are required', () => {
    const errors = validatePersonForm(emptyPersonForm());
    assert.ok(errors.firstName);
    assert.ok(errors.lastName);
  });

  test('a complete valid form has no errors', () => {
    assert.deepEqual(validatePersonForm(personToForm(fixture())), {});
  });

  test('a whitespace-only name is rejected', () => {
    const errors = validatePersonForm({ ...emptyPersonForm(), firstName: '   ', lastName: 'Gómez' });
    assert.ok(errors.firstName);
    assert.equal(errors.lastName, undefined);
  });
});

describe('person form — payloads', () => {
  test('create payload trims names, nulls optional values and omits an empty display name', () => {
    const values = {
      ...emptyPersonForm(),
      firstName: '  Ana ',
      lastName: ' Gómez ',
      role: '   ',
      photoMediaId: '  ',
      active: false,
    };
    const input = formToCreatePersonInput(values);

    assert.equal(input.firstName, 'Ana');
    assert.equal(input.lastName, 'Gómez');
    assert.equal(input.role, null);
    assert.equal(input.photoMediaId, null);
    assert.equal(input.active, false);
    assert.equal('displayName' in input, false);
  });

  test('create payload includes an explicit display name when provided', () => {
    const values = {
      ...emptyPersonForm(),
      firstName: 'Ana',
      lastName: 'Gómez',
      displayName: '  Pastora Ana  ',
    };
    assert.equal(formToCreatePersonInput(values).displayName, 'Pastora Ana');
  });

  test('update payload derives the display name from the full name when left empty', () => {
    const values = {
      ...emptyPersonForm(),
      firstName: 'Ana',
      lastName: 'Gómez',
      displayName: '   ',
      role: 'Líder',
      active: true,
    };
    const input = formToUpdatePersonInput(values);

    assert.equal(input.displayName, 'Ana Gómez');
    assert.equal(input.firstName, 'Ana');
    assert.equal(input.lastName, 'Gómez');
    assert.equal(input.role, 'Líder');
    assert.equal(input.photoMediaId, null);
    assert.equal(input.active, true);
  });

  test('update payload keeps an explicit display name', () => {
    const input = formToUpdatePersonInput({
      ...emptyPersonForm(),
      firstName: 'Ana',
      lastName: 'Gómez',
      displayName: 'Pastora Ana',
    });
    assert.equal(input.displayName, 'Pastora Ana');
  });
});

describe('person permissions', () => {
  test('personPermissions reads the sermons.* vocabulary the API uses', () => {
    const permissions = personPermissions(
      granted('sermons.read', 'sermons.update'),
    );

    assert.equal(permissions.read, true);
    assert.equal(permissions.update, true);
    assert.equal(permissions.create, false);
  });

  test('a role without sermons.* sees no person action', () => {
    const permissions = personPermissions(granted('pages.read'));
    assert.equal(permissions.read, false);
    assert.equal(permissions.create, false);
    assert.equal(permissions.update, false);
  });
});

describe('person list query', () => {
  test('buildPersonListQuery trims the search and keeps the sort and order', () => {
    assert.deepEqual(
      buildPersonListQuery({
        page: 2,
        limit: 20,
        search: '  ana ',
        active: true,
        sort: 'displayName',
        order: 'asc',
      }),
      {
        page: 2,
        limit: 20,
        search: 'ana',
        active: true,
        sort: 'displayName',
        order: 'asc',
      },
    );
  });

  test('buildPersonListQuery omits empty filters', () => {
    assert.deepEqual(buildPersonListQuery({ page: 1, limit: 20, search: '   ' }), {
      page: 1,
      limit: 20,
    });
  });
});

describe('people API relay', () => {
  test('updatePerson PATCHes the encoded id', async () => {
    const original = globalThis.fetch;
    const captured: { url?: string; init?: RequestInit } = {};
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.url = String(input);
      captured.init = init;
      return new Response(JSON.stringify({ data: fixture() }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await updatePerson('a/b', { firstName: 'Ana' });
      assert.equal(captured.init?.method, 'PATCH');
      assert.match(String(captured.url), /\/admin\/people\/a%2Fb$/);
      assert.deepEqual(JSON.parse(String(captured.init?.body)), { firstName: 'Ana' });
    } finally {
      globalThis.fetch = original;
    }
  });

  test('createPerson POSTs to the people collection', async () => {
    const original = globalThis.fetch;
    const captured: { url?: string; init?: RequestInit } = {};
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.url = String(input);
      captured.init = init;
      return new Response(JSON.stringify({ data: fixture() }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await createPerson({ firstName: 'Ana', lastName: 'Gómez' });
      assert.equal(captured.init?.method, 'POST');
      assert.match(String(captured.url), /\/admin\/people$/);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('findPerson pages the list until it finds the id', async () => {
    const original = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const page = new URL(url, 'http://localhost').searchParams.get('page') ?? '1';
      const data =
        page === '2'
          ? [fixture()]
          : [fixture({ id: 'other', displayName: 'Otra Persona' })];
      return new Response(
        JSON.stringify({
          data,
          meta: { page: Number(page), limit: 100, total: 2, totalPages: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const found = await findPerson('person-1');
      assert.equal(found?.id, 'person-1');
      assert.equal(urls.length, 2);
      assert.match(urls[1] ?? '', /page=2/);
    } finally {
      globalThis.fetch = original;
    }
  });
});
