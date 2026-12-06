/**
 * Authenticated page preview (docs/09 §34–§35, docs/08 §24).
 *
 * It renders the DTO returned by `GET /admin/pages/:id/preview`, so unpublished
 * drafts are visible only to an authorised session. The endpoint also sends
 * `X-Robots-Tag: noindex, nofollow, noarchive`; this screen repeats the warning
 * so nobody mistakes a preview for a public URL.
 *
 * Structured content is rendered from the closed block set, never as HTML.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PageAdminDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant, statusLabel } from '../../../lib/format';
import {
  contentToPageBlocks,
  isSafePageHref,
  isSafePageImageSrc,
  type PageBlock,
} from '../../../lib/pages-blocks';
import { previewPage } from '../../../lib/pages-api';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../../../components/content/States';
import { StatusBadge } from '../../../components/content/StatusBadge';

type PreviewState = 'loading' | 'ready' | 'error' | 'notfound';

function blockLabel(block: PageBlock): string {
  switch (block.type) {
    case 'heading':
      return 'Título de sección';
    case 'list':
      return block.ordered ? 'Lista numerada' : 'Lista';
    case 'quote':
      return 'Cita';
    case 'cta':
      return 'Llamado a la acción';
    case 'image':
      return 'Imagen';
    case 'paragraph':
    default:
      return 'Párrafo';
  }
}

function BlockPreview({ block }: { block: PageBlock }) {
  switch (block.type) {
    case 'heading':
      return <p className="revision__title">{block.text}</p>;
    case 'paragraph':
      return <p className="sermon-preview__body">{block.text}</p>;
    case 'list':
      return (
        <dl className="preview-list">
          {block.items.map((item, index) => (
            <div key={index}>
              <dt>{block.ordered ? `${index + 1}.` : '•'}</dt>
              <dd>{item}</dd>
            </div>
          ))}
        </dl>
      );
    case 'quote':
      return (
        <>
          <blockquote className="sermon-preview__scripture">
            {block.text}
          </blockquote>
          {block.cite ? (
            <p className="revision__meta">{block.cite}</p>
          ) : null}
        </>
      );
    case 'cta':
      return (
        <dl className="preview-list">
          <div>
            <dt>Botón</dt>
            <dd>{block.label}</dd>
          </div>
          <div>
            <dt>Destino</dt>
            <dd>
              {isSafePageHref(block.href) ? (
                <a href={block.href}>{block.href}</a>
              ) : (
                <>
                  <code>{block.href || '—'}</code>{' '}
                  <span className="field__error">
                    Origen no admitido: el sitio público no enlazaría este
                    destino.
                  </span>
                </>
              )}
            </dd>
          </div>
        </dl>
      );
    case 'image':
      return (
        <>
          {isSafePageImageSrc(block.src) ? (
            <div className="media-details__preview">
              <img src={block.src} alt={block.alt} loading="lazy" />
            </div>
          ) : (
            <p className="field__error">
              Origen de imagen no admitido: <code>{block.src || '—'}</code>. El
              sitio público no la mostraría.
            </p>
          )}
          <dl className="preview-list">
            <div>
              <dt>Texto alternativo</dt>
              <dd>{block.alt || '—'}</dd>
            </div>
            {block.caption ? (
              <div>
                <dt>Pie de foto</dt>
                <dd>{block.caption}</dd>
              </div>
            ) : null}
          </dl>
        </>
      );
    default:
      return null;
  }
}

function BlocksPreview({ blocks }: { blocks: readonly PageBlock[] }) {
  if (blocks.length === 0) {
    return (
      <p className="field__help">
        Esta página no tiene contenido estructurado. Solo se publican el título y
        el extracto.
      </p>
    );
  }

  return (
    <ol className="revisions" aria-label="Contenido estructurado">
      {blocks.map((block, index) => (
        <li className="revision" key={index}>
          <p className="revision__meta">
            {index + 1}. {blockLabel(block)}
          </p>
          <BlockPreview block={block} />
        </li>
      ))}
    </ol>
  );
}

export function PagePreviewPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const [state, setState] = useState<PreviewState>('loading');
  const [page, setPage] = useState<PageAdminDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!id) {
      setState('notfound');
      return;
    }
    const controller = new AbortController();
    setState('loading');
    setError(null);

    previewPage(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setPage(loaded);
        setState('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof ApiError && reason.status === 404) {
          setState('notfound');
          return;
        }
        setError(describeError(reason));
        setState('error');
      });

    return () => controller.abort();
  }, [id, reloadKey]);

  if (state === 'loading') {
    return (
      <section className="page">
        <LoadingPanel
          label="Cargando vista previa…"
          detail="Estamos leyendo el contenido y su versión actual."
        />
      </section>
    );
  }

  if (state === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="No hay nada para previsualizar"
          message="La página no existe o fue eliminada."
          action={
            <Link className="button button--quiet" to="/contenido/paginas">
              Volver a páginas
            </Link>
          }
        />
      </section>
    );
  }

  if (state === 'error' || !page) {
    return (
      <section className="page">
        <ErrorPanel
          title="No pudimos cargar la vista previa"
          message={error ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const blocks = contentToPageBlocks(page.content);

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Páginas · Vista previa</p>
        <div className="page__title-row">
          <h1 className="page__title">{page.title}</h1>
          <StatusBadge status={page.status} />
        </div>
        <p className="page__lede">
          Vista previa autenticada. No es una URL pública: el backend marca esta
          respuesta como <code>noindex, nofollow, noarchive</code>.
        </p>
      </header>

      <div className="preview-actions">
        {hasPermission('pages.update') ? (
          <Link
            className="button button--primary"
            to={`/contenido/paginas/${page.id}`}
          >
            Editar página
          </Link>
        ) : null}
        <Link className="button button--quiet" to="/contenido/paginas">
          Volver al listado
        </Link>
      </div>

      <article className="sermon-preview" aria-labelledby="page-preview-title">
        <header>
          <p className="sermon-preview__eyebrow">Página</p>
          <h2 className="sermon-preview__title" id="page-preview-title">
            {page.title}
          </h2>
          <p className="sermon-preview__byline">
            /{page.slug} · Actualizado {formatInstant(page.updatedAt)}
          </p>
          {page.excerpt ? (
            <p className="sermon-preview__description">{page.excerpt}</p>
          ) : null}
        </header>

        <section className="sermon-preview__section" aria-labelledby="page-preview-content">
          <h3 id="page-preview-content">Contenido estructurado</h3>
          <BlocksPreview blocks={blocks} />
        </section>

        <section className="sermon-preview__section" aria-labelledby="page-preview-seo">
          <h3 id="page-preview-seo">SEO y publicación</h3>
          <dl className="preview-list">
            <div>
              <dt>Estado</dt>
              <dd>{statusLabel(page.status)}</dd>
            </div>
            <div>
              <dt>Versión</dt>
              <dd>{page.version}</dd>
            </div>
            <div>
              <dt>Publicado</dt>
              <dd>{formatInstant(page.publishedAt)}</dd>
            </div>
            <div>
              <dt>Programado</dt>
              <dd>{formatInstant(page.publishAt)}</dd>
            </div>
            <div>
              <dt>Título SEO</dt>
              <dd>{page.seo?.title ?? '—'}</dd>
            </div>
            <div>
              <dt>Descripción SEO</dt>
              <dd>{page.seo?.description ?? '—'}</dd>
            </div>
            <div>
              <dt>URL canónica</dt>
              <dd>{page.seo?.canonicalUrl ?? '—'}</dd>
            </div>
            <div>
              <dt>Imagen Open Graph</dt>
              <dd>{page.seo?.ogImageUrl ?? '—'}</dd>
            </div>
          </dl>
        </section>
      </article>
    </section>
  );
}
