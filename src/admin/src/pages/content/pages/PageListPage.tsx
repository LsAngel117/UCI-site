/**
 * Pages archive — the institutional content list screen (docs/09 §16–§21).
 *
 * Filter → list → quick action, with every control gated by the permissions the
 * server resolved for this session. Publishing from the list is confirmed
 * because it immediately changes what the public site serves.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type { PageAdminDto, PageListQuery } from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant, STATUS_OPTIONS } from '../../../lib/format';
import { listPages, publishPage } from '../../../lib/pages-api';
import {
  availablePageLifecycleActions,
  pagePermissions,
} from '../../../lib/pages-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../../components/content/DataTable';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';
import { StatusBadge } from '../../../components/content/StatusBadge';

const SORT_OPTIONS = [
  { value: 'updatedAt', label: 'Última actualización' },
  { value: 'title', label: 'Título' },
  { value: 'publishedAt', label: 'Publicación' },
  { value: 'createdAt', label: 'Creación' },
] as const;

type PageSortField = (typeof SORT_OPTIONS)[number]['value'];
type SortOrder = 'asc' | 'desc';

export function PageListPage() {
  const { hasPermission } = useAuth();
  const permissions = pagePermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [sort, setSort] = useState<PageSortField>('updatedAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PageAdminDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [publishTarget, setPublishTarget] = useState<PageAdminDto | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive =
    search.trim().length > 0 ||
    status !== '' ||
    sort !== 'updatedAt' ||
    order !== 'desc';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const query: PageListQuery = {
      page,
      limit: 20,
      status: status === '' ? undefined : status,
      search: debouncedSearch.trim() || undefined,
      sort,
      order,
    };

    listPages(query, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.data);
        setMeta(result.meta);
        // A filter change can leave the current page past the last one; move
        // back to the last real page instead of showing a misleading empty list.
        if (result.meta.totalPages > 0 && page > result.meta.totalPages) {
          setPage(result.meta.totalPages);
        }
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(describeError(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedSearch, status, sort, order, page, reloadKey]);

  function resetFilters() {
    setSearch('');
    setStatus('');
    setSort('updatedAt');
    setOrder('desc');
    setPage(1);
  }

  async function confirmPublish() {
    if (!publishTarget || publishing) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const updated = await publishPage(publishTarget.id);
      setPublishTarget(null);
      setNotice(`«${updated.title}» se publicó y ya es visible en el sitio.`);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      setPublishError(describeError(reason));
    } finally {
      setPublishing(false);
    }
  }

  const columns: DataTableColumn<PageAdminDto>[] = [
    {
      key: 'title',
      header: 'Página',
      render: (item) => (
        <div className="cell-stack">
          <Link
            className="cell-title"
            to={
              permissions.update
                ? `/contenido/paginas/${item.id}`
                : `/contenido/paginas/${item.id}/preview`
            }
          >
            {item.title}
          </Link>
          <span className="cell-meta">/{item.slug}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (item) => <StatusBadge status={item.status} />,
    },
    {
      key: 'excerpt',
      header: 'Extracto',
      render: (item) => item.excerpt ?? '—',
    },
    {
      key: 'updated',
      header: 'Actualizado',
      render: (item) => formatInstant(item.updatedAt),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (item) => {
        const actions = availablePageLifecycleActions(item.status, permissions);
        return (
          <div className="row-actions">
            <Link
              className="button button--quiet button--small"
              to={`/contenido/paginas/${item.id}/preview`}
            >
              Ver
            </Link>
            {permissions.update ? (
              <Link
                className="button button--quiet button--small"
                to={`/contenido/paginas/${item.id}`}
              >
                Editar
              </Link>
            ) : null}
            {actions.includes('publish') ? (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => {
                  setPublishError(null);
                  setPublishTarget(item);
                }}
              >
                Publicar
              </button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido</p>
        <div className="page__title-row">
          <h1 className="page__title">Páginas</h1>
          {permissions.create ? (
            <Link className="button button--primary" to="/contenido/paginas/nuevo">
              Nueva página
            </Link>
          ) : null}
        </div>
        <p className="page__lede">
          Páginas institucionales con contenido estructurado, publicación y
          revisiones. Las acciones visibles respetan los permisos de tu rol.
        </p>
      </header>

      {notice ? (
        <div className="form__notice" role="status">
          <p>{notice}</p>
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={() => setNotice(null)}
          >
            Cerrar aviso
          </button>
        </div>
      ) : null}

      <FilterBar
        onReset={resetFilters}
        active={filtersActive}
        actions={
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            Actualizar
          </button>
        }
      >
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="page-search">
            Buscar páginas
          </label>
          <input
            id="page-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por título, slug o extracto…"
          />
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="page-status-filter">
            Filtrar por estado
          </label>
          <select
            id="page-status-filter"
            className="field__input"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ContentStatus | '');
              setPage(1);
            }}
          >
            <option value="">Todos los estados</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="page-sort">
            Ordenar por
          </label>
          <select
            id="page-sort"
            className="field__input"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as PageSortField);
              setPage(1);
            }}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                Ordenar por: {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="page-order">
            Dirección del orden
          </label>
          <select
            id="page-order"
            className="field__input"
            value={order}
            onChange={(event) => {
              setOrder(event.target.value as SortOrder);
              setPage(1);
            }}
          >
            <option value="desc">Descendente</option>
            <option value="asc">Ascendente</option>
          </select>
        </div>
      </FilterBar>

      <DataTable
        caption="Páginas institucionales"
        columns={columns}
        rows={rows}
        rowKey={(item) => item.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive
            ? 'No hay páginas que coincidan con los filtros'
            : 'Todavía no hay páginas'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otro término o limpiá los filtros.'
            : permissions.create
              ? 'Creá la primera para empezar el contenido institucional.'
              : 'Cuando tu equipo cree páginas, aparecerán acá.'
        }
        emptyAction={
          filtersActive ? (
            <button
              type="button"
              className="button button--quiet"
              onClick={resetFilters}
            >
              Limpiar filtros
            </button>
          ) : permissions.create ? (
            <Link className="button button--primary" to="/contenido/paginas/nuevo">
              Crear página
            </Link>
          ) : undefined
        }
      />

      {meta && rows.length > 0 ? (
        <Pagination meta={meta} onPageChange={setPage} noun="páginas" />
      ) : null}

      <ConfirmDialog
        open={publishTarget !== null}
        title="Publicar esta página"
        confirmLabel="Publicar ahora"
        busy={publishing}
        onCancel={() => setPublishTarget(null)}
        onConfirm={() => {
          void confirmPublish();
        }}
      >
        <p>
          «{publishTarget?.title}» será visible en el sitio público de inmediato.
          Si tenía una publicación programada, se reemplaza.
        </p>
        {publishError ? (
          <p className="form__error" role="alert">
            {publishError}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
