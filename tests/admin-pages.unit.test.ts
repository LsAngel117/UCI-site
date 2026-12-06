/**
 * Pure probes for the Phase 10B page editor helpers (docs/05 §20, docs/09 §22–§38).
 *
 * These tests exercise the DTO ↔ form translation, the closed block schema,
 * validation, permission and query helpers without a DOM or a database. The
 * block round-trip is checked against the actual public renderer
 * (`normalizePageContent`) so the editor can only produce content the site
 * understands.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { PermissionName } from '@shared/api';
import type { PageAdminDto, PageContent } from '@shared/cms';
import { apiRequestList } from '../src/admin/src/lib/api';
import { buildQuery } from '../src/admin/src/lib/query';
import { listPages } from '../src/admin/src/lib/pages-api';
import {
  contentToPageBlocks,
  emptyPageBlock,
  isSafePageHref,
  isSafePageImageSrc,
  movePageBlock,
  pageBlocksToContent,
  PAGE_MAX_LIST_ITEMS,
  updatePageBlock,
  validatePageBlocks,
  type PageBlock,
} from '../src/admin/src/lib/pages-blocks';
import {
  availablePageLifecycleActions,
  emptyPageForm,
  formToCreatePageInput,
  formToUpdatePageInput,
  normalizePageSlug,
  pageFormsEqual,
  pagePermissions,
  pageToForm,
  validatePageForm,
} from '../src/admin/src/lib/pages-form';
import { normalizePageContent } from '../src/web/lib/page-content';

function granted(...permissions: PermissionName[]) {
  const set = new Set<PermissionName>(permissions);
  return (permission: PermissionName) => set.has(permission);
}

function pageContent(value: unknown): PageContent {
  return value as PageContent;
}

function fixture(overrides: Partial<PageAdminDto> = {}): PageAdminDto {
  return {
    id: 'page-1',
    slug: 'quienes-somos',
    title: 'Quiénes somos',
    excerpt: 'Nuestra historia y nuestra misión.',
    content: pageContent({
      blocks: [
        { type: 'heading', level: 2, text: 'Nuestra historia' },
        { type: 'paragraph', text: 'Somos una iglesia local.' },
        { type: 'list', ordered: false, items: ['Fe', 'Esperanza'] },
        { type: 'quote', text: 'Id y haced discípulos.', cite: 'Mateo 28:19' },
        { type: 'cta', label: 'Conócenos', href: '/nosotros' },
        {
          type: 'image',
          src: '/media/templo.jpg',
          alt: 'Templo',
          caption: 'Nuestra sede',
        },
      ],
    }),
    coverMediaId: 'media-1',
    seo: {
      title: 'Quiénes somos',
      description: 'Nuestra historia.',
      canonicalUrl: 'https://uci.example.org/quienes-somos',
      ogImageUrl: 'https://uci.example.org/og.jpg',
    },
    status: 'draft',
    version: 4,
    publishedAt: null,
    publishAt: null,
    unpublishedAt: null,
    createdById: 'user-1',
    updatedById: 'user-1',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('page blocks — closed schema', () => {
  test('every block type has a safe empty instance', () => {
    assert.deepEqual(emptyPageBlock('heading'), {
      type: 'heading',
      level: 2,
      text: '',
    });
    assert.deepEqual(emptyPageBlock('list'), {
      type: 'list',
      ordered: false,
      items: [''],
    });
    assert.deepEqual(emptyPageBlock('quote'), {
      type: 'quote',
      text: '',
      cite: '',
    });
    assert.deepEqual(emptyPageBlock('cta'), {
      type: 'cta',
      label: '',
      href: '',
    });
    assert.deepEqual(emptyPageBlock('image'), {
      type: 'image',
      src: '',
      alt: '',
      caption: '',
    });
    assert.deepEqual(emptyPageBlock('paragraph'), {
      type: 'paragraph',
      text: '',
    });
  });

  test('stored blocks map to editable blocks and unknown shapes are dropped', () => {
    const blocks = contentToPageBlocks(
      pageContent({
        blocks: [
          { type: 'heading', title: 'Título', level: 3 },
          { type: 'text', body: 'Párrafo antiguo.' },
          { type: 'button', text: 'Ir', href: '/ir' },
          { type: 'html', html: '<script>alert(1)</script>' },
          { type: 'unknown', payload: 'x' },
        ],
      }),
    );

    assert.deepEqual(blocks, [
      { type: 'heading', level: 3, text: 'Título' },
      { type: 'paragraph', text: 'Párrafo antiguo.' },
      { type: 'cta', label: 'Ir', href: '/ir' },
    ]);
  });

  test('a bare block array and the legacy sections/body shapes are readable', () => {
    assert.deepEqual(
      contentToPageBlocks([{ type: 'paragraph', text: 'Desde un arreglo.' }]),
      [{ type: 'paragraph', text: 'Desde un arreglo.' }],
    );

    assert.deepEqual(
      contentToPageBlocks(
        pageContent({
          sections: [
            {
              heading: 'Sección',
              body: 'Cuerpo',
              paragraphs: ['Uno', 'Dos'],
              items: ['A', 'B'],
              label: 'Seguir',
              href: 'https://uci.example.org',
            },
          ],
        }),
      ),
      [
        { type: 'heading', level: 2, text: 'Sección' },
        { type: 'paragraph', text: 'Cuerpo' },
        { type: 'paragraph', text: 'Uno' },
        { type: 'paragraph', text: 'Dos' },
        { type: 'list', ordered: false, items: ['A', 'B'] },
        { type: 'cta', label: 'Seguir', href: 'https://uci.example.org' },
      ],
    );

    assert.deepEqual(
      contentToPageBlocks(pageContent({ body: 'Solo un cuerpo.' })),
      [{ type: 'paragraph', text: 'Solo un cuerpo.' }],
    );
    assert.deepEqual(contentToPageBlocks(null), []);
  });

  test('serialization trims, drops empty blocks and always stores an object', () => {
    const content = pageBlocksToContent([
      { type: 'heading', level: 2, text: '  Historia  ' },
      { type: 'paragraph', text: '   ' },
      { type: 'list', ordered: true, items: ['  Fe ', '', 'Esperanza'] },
      { type: 'quote', text: ' Cita ', cite: '   ' },
      { type: 'cta', label: 'Ir', href: '/ir' },
      { type: 'image', src: '/media/foto.jpg', alt: '', caption: '' },
    ]);

    assert.deepEqual(content, {
      blocks: [
        { type: 'heading', level: 2, text: 'Historia' },
        { type: 'list', ordered: true, items: ['Fe', 'Esperanza'] },
        { type: 'quote', text: 'Cita' },
        { type: 'cta', label: 'Ir', href: '/ir' },
        { type: 'image', src: '/media/foto.jpg', alt: '' },
      ],
    });
    assert.equal(pageBlocksToContent([]), null);
    assert.equal(
      pageBlocksToContent([{ type: 'paragraph', text: '   ' } as PageBlock]),
      null,
    );
  });

  test('the serialized blocks normalize back through the public renderer', () => {
    const blocks: PageBlock[] = [
      { type: 'heading', level: 3, text: 'Historia' },
      { type: 'paragraph', text: 'Somos una iglesia local.' },
      { type: 'list', ordered: true, items: ['Fe', 'Esperanza'] },
      { type: 'quote', text: 'Id y haced discípulos.', cite: 'Mateo 28:19' },
      { type: 'cta', label: 'Conócenos', href: 'https://uci.example.org/nosotros' },
      { type: 'image', src: '/media/templo.jpg', alt: 'Templo', caption: 'Sede' },
    ];

    const content = pageBlocksToContent(blocks);
    assert.ok(content);

    assert.deepEqual(normalizePageContent(content), [
      { type: 'heading', level: 3, text: 'Historia' },
      { type: 'paragraph', text: 'Somos una iglesia local.' },
      { type: 'list', ordered: true, items: ['Fe', 'Esperanza'] },
      { type: 'quote', text: 'Id y haced discípulos.', cite: 'Mateo 28:19' },
      {
        type: 'cta',
        label: 'Conócenos',
        href: 'https://uci.example.org/nosotros',
        external: true,
      },
      {
        type: 'image',
        src: '/media/templo.jpg',
        alt: 'Templo',
        caption: 'Sede',
      },
    ]);
  });

  test('never emits raw HTML even when stored content carried it', () => {
    const blocks = contentToPageBlocks(
      pageContent({ blocks: [{ type: 'html', html: '<b>hola</b>' }] }),
    );
    assert.deepEqual(blocks, []);
    assert.equal(pageBlocksToContent(blocks), null);
  });

  test('safe link and image policies mirror the renderer', () => {
    assert.equal(isSafePageHref('/nosotros'), true);
    assert.equal(isSafePageHref('mailto:hola@uci.example.org'), true);
    assert.equal(isSafePageHref('tel:+573001234567'), true);
    assert.equal(isSafePageHref('https://uci.example.org'), true);
    assert.equal(isSafePageHref('javascript:alert(1)'), false);
    assert.equal(isSafePageHref('//evil.example.org'), false);
    assert.equal(isSafePageHref(''), false);

    assert.equal(isSafePageImageSrc('/media/foto.jpg'), true);
    assert.equal(isSafePageImageSrc('https://cdn.example.org/foto.jpg'), true);
    assert.equal(isSafePageImageSrc('data:image/png;base64,AAAA'), false);
    assert.equal(isSafePageImageSrc('javascript:alert(1)'), false);
    assert.equal(isSafePageImageSrc(''), false);
  });
});

describe('page blocks — validation and ordering', () => {
  test('empty text, unsafe destinations and oversized lists are reported', () => {
    const errors = validatePageBlocks([
      { type: 'heading', level: 2, text: '   ' },
      { type: 'cta', label: 'Ir', href: 'javascript:alert(1)' },
      { type: 'image', src: 'data:image/png;base64,AAAA', alt: '', caption: '' },
      {
        type: 'list',
        ordered: false,
        items: Array.from({ length: PAGE_MAX_LIST_ITEMS + 1 }, (_, i) => `Item ${i}`),
      },
    ]);

    assert.equal(errors['0'], 'Escribí el texto de este bloque.');
    assert.match(errors['1'] ?? '', /ruta interna/);
    assert.match(errors['2'] ?? '', /ruta interna/);
    assert.match(errors['3'] ?? '', /hasta 50 ítems/);
  });

  test('valid blocks produce no errors', () => {
    assert.deepEqual(
      validatePageBlocks([
        { type: 'paragraph', text: 'Texto' },
        { type: 'quote', text: 'Cita', cite: '' },
        { type: 'cta', label: 'Ir', href: '/ir' },
        { type: 'image', src: '/media/foto.jpg', alt: '', caption: '' },
      ]),
      {},
    );
  });

  test('move and update never mutate the source array', () => {
    const blocks: PageBlock[] = [
      { type: 'paragraph', text: 'Uno' },
      { type: 'paragraph', text: 'Dos' },
    ];
    const moved = movePageBlock(blocks, 0, 1);
    assert.deepEqual(
      moved.map((block) => (block.type === 'paragraph' ? block.text : '')),
      ['Dos', 'Uno'],
    );
    assert.equal((blocks[0] as { text: string }).text, 'Uno');
    assert.deepEqual(movePageBlock(blocks, 0, -1), blocks);

    const updated = updatePageBlock(blocks, 1, {
      type: 'paragraph',
      text: 'Nuevo',
    });
    assert.equal((updated[1] as { text: string }).text, 'Nuevo');
    assert.equal((blocks[1] as { text: string }).text, 'Dos');
  });
});

describe('page form — DTO translation', () => {
  test('pageToForm maps every editable field into blocks and strings', () => {
    const form = pageToForm(fixture());

    assert.equal(form.title, 'Quiénes somos');
    assert.equal(form.excerpt, 'Nuestra historia y nuestra misión.');
    assert.equal(form.coverMediaId, 'media-1');
    assert.equal(form.blocks.length, 6);
    assert.equal(form.seoCanonicalUrl, 'https://uci.example.org/quienes-somos');
  });

  test('missing optional values become empty strings, not "null"', () => {
    const form = pageToForm(
      fixture({
        excerpt: null,
        content: null,
        coverMediaId: null,
        seo: null,
      }),
    );

    assert.equal(form.excerpt, '');
    assert.equal(form.coverMediaId, '');
    assert.deepEqual(form.blocks, []);
    assert.equal(form.seoTitle, '');
  });

  test('pageFormsEqual ignores block whitespace but detects real edits', () => {
    const base = pageToForm(fixture());
    const respaced = {
      ...base,
      blocks: base.blocks.map((block) =>
        block.type === 'paragraph' ? { ...block, text: `  ${block.text}  ` } : block,
      ),
    };
    const editedBlock = {
      ...base,
      blocks: [...base.blocks, { type: 'paragraph', text: 'Nuevo' } as PageBlock],
    };
    const editedTitle = { ...base, title: 'Otra página' };

    assert.equal(pageFormsEqual(base, respaced), true);
    assert.equal(pageFormsEqual(base, editedBlock), false);
    assert.equal(pageFormsEqual(base, editedTitle), false);
  });
});

describe('page form — validation', () => {
  test('a title is required', () => {
    assert.equal(
      validatePageForm(emptyPageForm()).title,
      'El título es obligatorio.',
    );
  });

  test('a complete valid form has no errors', () => {
    assert.deepEqual(validatePageForm(pageToForm(fixture())), {});
  });

  test('invalid slug, block content and SEO URLs are reported', () => {
    const values = {
      ...emptyPageForm(),
      title: 'Válida',
      slug: '---',
      blocks: [{ type: 'paragraph', text: '   ' } as PageBlock],
      seoCanonicalUrl: 'not-a-url',
      seoOgImageUrl: 'ftp://example.org/og.jpg',
    };
    const errors = validatePageForm(values);

    assert.ok(errors.slug);
    assert.equal(errors.blocks, 'Escribí el texto de este bloque.');
    assert.ok(errors.seoCanonicalUrl);
    assert.ok(errors.seoOgImageUrl);
  });

  test('more than 100 blocks is rejected before any per-block check', () => {
    const values = {
      ...emptyPageForm(),
      title: 'Válida',
      blocks: Array.from(
        { length: 101 },
        () => ({ type: 'paragraph', text: 'Texto' }) as PageBlock,
      ),
    };
    assert.match(validatePageForm(values).blocks ?? '', /hasta 100 bloques/);
  });
});

describe('page form — slugs and payloads', () => {
  test('normalizePageSlug mirrors the server normalization', () => {
    assert.equal(normalizePageSlug('  Quiénes Somos  '), 'quienes-somos');
    assert.equal(
      normalizePageSlug('Juan 14:15 — ¡Fe!'),
      'juan-14-15-fe',
    );
    assert.equal(normalizePageSlug('---'), '');
  });

  test('create payload trims text, nulls optional values and omits an empty slug', () => {
    const values = {
      ...emptyPageForm(),
      title: '  Nueva página  ',
      excerpt: '   ',
      blocks: [{ type: 'paragraph', text: ' Hola ' } as PageBlock],
      seoTitle: 'SEO',
    };
    const input = formToCreatePageInput(values);

    assert.equal(input.title, 'Nueva página');
    assert.equal(input.excerpt, null);
    assert.deepEqual(input.content, {
      blocks: [{ type: 'paragraph', text: 'Hola' }],
    });
    assert.equal(input.coverMediaId, null);
    assert.equal('slug' in input, false);
    assert.equal(input.seo?.title, 'SEO');
    assert.equal(input.seo?.description, null);
  });

  test('create payload includes an explicit slug when provided', () => {
    const values = { ...emptyPageForm(), title: 'Nueva', slug: 'nueva-pagina' };
    assert.equal(formToCreatePageInput(values).slug, 'nueva-pagina');
  });

  test('update payload always carries the loaded version', () => {
    const values = pageToForm(fixture());
    const input = formToUpdatePageInput(values, 4);

    assert.equal(input.version, 4);
    assert.equal(input.title, 'Quiénes somos');
    assert.equal(input.slug, 'quienes-somos');
    assert.equal(input.coverMediaId, 'media-1');
    const content = input.content as PageContent;
    assert.ok(Array.isArray(content.blocks));
    assert.equal(content.blocks.length, 6);
    assert.equal(
      input.seo?.canonicalUrl,
      'https://uci.example.org/quienes-somos',
    );
  });

  test('an empty content body is sent as null so a cleared body clears storage', () => {
    const input = formToUpdatePageInput(
      { ...emptyPageForm(), title: 'Solo título' },
      1,
    );
    assert.equal(input.content, null);
  });
});

describe('page actions — permissions and lifecycle', () => {
  test('pagePermissions reads the exact pages.* permissions', () => {
    const permissions = pagePermissions(granted('pages.read', 'pages.publish'));

    assert.equal(permissions.read, true);
    assert.equal(permissions.publish, true);
    assert.equal(permissions.create, false);
    assert.equal(permissions.update, false);
    assert.equal(permissions.archive, false);
  });

  test('a draft offers only publish and archive; there is no schedule endpoint', () => {
    const permissions = pagePermissions(
      granted('pages.read', 'pages.update', 'pages.publish', 'pages.archive'),
    );

    assert.deepEqual(availablePageLifecycleActions('draft', permissions), [
      'publish',
      'archive',
    ]);
    assert.deepEqual(availablePageLifecycleActions('published', permissions), [
      'archive',
    ]);
    assert.deepEqual(availablePageLifecycleActions('archived', permissions), [
      'publish',
    ]);
    assert.deepEqual(availablePageLifecycleActions('scheduled', permissions), [
      'publish',
      'archive',
    ]);
  });

  test('an editor without publish/archive permissions sees no lifecycle action', () => {
    const permissions = pagePermissions(granted('pages.read', 'pages.update'));
    assert.deepEqual(availablePageLifecycleActions('draft', permissions), []);
  });
});

describe('pages API relay — query wiring', () => {
  test('listPages sends filters, sort and pagination in the query string', async () => {
    const original = globalThis.fetch;
    const captured: { url?: string; init?: RequestInit } = {};
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.url = String(input);
      captured.init = init;
      return new Response(
        JSON.stringify({
          data: [],
          meta: { page: 2, limit: 20, total: 0, totalPages: 0 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const result = await listPages({
        page: 2,
        limit: 20,
        status: 'draft',
        search: 'fe',
        sort: 'title',
        order: 'asc',
      });

      const url = new URL(captured.url ?? '', 'http://localhost');
      assert.equal(url.pathname, '/api/v1/admin/pages');
      assert.equal(url.searchParams.get('page'), '2');
      assert.equal(url.searchParams.get('limit'), '20');
      assert.equal(url.searchParams.get('status'), 'draft');
      assert.equal(url.searchParams.get('search'), 'fe');
      assert.equal(url.searchParams.get('sort'), 'title');
      assert.equal(url.searchParams.get('order'), 'asc');
      assert.equal(captured.init?.method, 'GET');
      assert.equal(result.meta.page, 2);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('buildQuery drops empty filters so an untouched list sends no empty params', () => {
    assert.equal(
      buildQuery({ page: 1, status: '', search: '   ', sort: 'updatedAt' }),
      '?page=1&sort=updatedAt',
    );
  });

  test('apiRequestList rejects a malformed list envelope instead of showing an empty table', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [], meta: { page: 1 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    try {
      await assert.rejects(
        apiRequestList('/admin/pages'),
        (error: unknown) =>
          error instanceof Error &&
          (error as { code?: string }).code === 'INVALID_RESPONSE',
      );
    } finally {
      globalThis.fetch = original;
    }
  });
});
