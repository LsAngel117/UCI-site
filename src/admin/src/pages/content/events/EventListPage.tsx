/**
 * Events archive (S2, docs/09 §16–§21).
 *
 * Filter → list → quick publish, with every control gated by the `events.*`
 * permissions the server resolved. Category management is reachable from here
 * but lives on its own route. The server remains the authority.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type {
  EventAdminDto,
  EventCategoryDto,
  EventListQuery,
} from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  listEventCategories,
  listEvents,
  publishEvent,
} from '../../../lib/events-api';
import {
  availableEventLifecycleActions,
  eventPermissions,
} from '../../../lib/events-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
} from '../../../components/content/DataTable';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';
import { StatusBadge } from '../../../components/content/StatusBadge';

type SortSelection =
  | 'updatedAt:desc'
  | 'startAt:asc'
  | 'startAt:desc'
  | 'title:asc'
  | 'publishedAt:desc';

const SORT_OPTIONS: ReadonlyArray<{ value: SortSelection; label: string }> = [
  { value: 'updatedAt:desc', label: 'Última actualización' },
  { value: 'startAt:asc', label: 'Próximos primero' },
  { value: 'startAt:desc', label: 'Más recientes primero' },
  { value: 'title:asc', label: 'Título A–Z' },
  { value: 'publishedAt:desc', label: 'Publicación reciente' },
];

function splitSort(selection: SortSelection): {
  sort: string;
  order: 'asc' | 'desc';
} {
  const [sort, order] = selection.split(':');
  return { sort, order: order === 'asc' ? 'asc' : 'desc' };
}

export function EventListPage() {
  const { hasPermission } = useAuth();
  const permissions = eventPermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [categoryId, setCategoryId] = useState('');
  const [sortSelection, setSortSelection] =
    useState<SortSelection>('updatedAt:desc');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<EventAdminDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [publishTarget, setPublishTarget] = useState<EventAdminDto | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categories, setCategories] = useState<EventCategoryDto[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [categoriesReloadKey, setCategoriesReloadKey] = useState(0);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive =
    search.trim().length > 0 || status !== '' || categoryId !== '';

  useEffect(() => {
    const controller = new AbortController();
    setCategoriesLoading(true);
    setCategoriesError(null);

    listEventCategories(
      { page: 1, limit: 100, sort: 'name', order: 'asc' },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setCategories(result.data);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setCategories([]);
        setCategoriesError(describeError(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      });

    return () => controller.abort();
  }, [categoriesReloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const sort = splitSort(sortSelection);
    const query: EventListQuery = {
      page,
      limit: 20,
      status: status === '' ? undefined : status,
      search: debouncedSearch.trim() || undefined,
      categoryId: categoryId === '' ? undefined : categoryId,
      sort: sort.sort,
      order: sort.order,
    };

    listEvents(query, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.data);
        setMeta(result.meta);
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
  }, [debouncedSearch, status, categoryId, sortSelection, page, reloadKey]);

  function resetFilters() {
    setSearch('');
    setStatus('');
    setCategoryId('');
    setPage(1);
  }

  async function confirmPublish() {
    if (!publishTarget || publishing) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const updated = await publishEvent(publishTarget.id);
      setPublishTarget(null);
      setNotice(`«${updated.title}» se publicó y ya es visible en la agenda.`);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      setPublishError(describeError(reason));
    } finally {
      setPublishing(false);
    }
  }

  const columns: DataTableColumn<EventAdminDto>[] = [
    {
      key: 'title',
      header: 'Evento',
      render: (event) => (
        <div className="cell-stack">
          <Link className="cell-title" to={`/contenido/eventos/${event.id}`}>
            {event.title}
          </Link>
          <span className="cell-meta">/{event.slug}</span>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Categoría',
      render: (event) => event.category?.name ?? '—',
    },
    {
      key: 'start',
      header: 'Inicio',
      render: (event) => formatInstant(event.startAt),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (event) => <StatusBadge status={event.status} />,
    },
    {
      key: 'featured',
      header: 'Destacado',
      render: (event) => (event.featured ? 'Sí' : '—'),
    },
    {
      key: 'updated',
      header: 'Actualizado',
      render: (event) => formatInstant(event.updatedAt),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (event) => {
        const actions = availableEventLifecycleActions(event.status, permissions);
        return (
          <div className="row-actions">
            <Link
              className="button button--quiet button--small"
              to={`/contenido/eventos/${event.id}`}
            >
              {permissions.update ? 'Editar' : 'Ver'}
            </Link>
            {actions.includes('publish') ? (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => {
                  setPublishError(null);
                  setPublishTarget(event);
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
          <h1 className="page__title">Eventos</h1>
          <Link
            className="button button--quiet button--small"
            to="/contenido/eventos/categorias"
          >
            Categorías
          </Link>
          {permissions.create ? (
            <Link className="button button--primary" to="/contenido/eventos/nuevo">
              Nuevo evento
            </Link>
          ) : null}
        </div>
        <p className="page__lede">
          Agenda de eventos del sitio. Publicá, programá o archivá cada evento y
          administrá sus categorías desde el mismo módulo.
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
          <label className="field__label sr-only" htmlFor="event-search">
            Buscar eventos
          </label>
          <input
            id="event-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por título o resumen…"
          />
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="event-status-filter">
            Filtrar por estado
          </label>
          <select
            id="event-status-filter"
            className="field__input"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ContentStatus | '');
              setPage(1);
            }}
          >
            <option value="">Todos los estados</option>
            <option value="draft">Borrador</option>
            <option value="scheduled">Programado</option>
            <option value="published">Publicado</option>
            <option value="unpublished">Despublicado</option>
            <option value="archived">Archivado</option>
          </select>
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="event-category-filter">
            Filtrar por categoría
          </label>
          <select
            id="event-category-filter"
            className="field__input"
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setPage(1);
            }}
            disabled={categoriesLoading}
          >
            <option value="">Todas las categorías</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {categoriesError ? (
            <p className="field__help" role="status">
              No pudimos cargar las categorías.{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => setCategoriesReloadKey((key) => key + 1)}
              >
                Reintentar
              </button>
            </p>
          ) : null}
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="event-sort">
            Ordenar eventos
          </label>
          <select
            id="event-sort"
            className="field__input"
            value={sortSelection}
            onChange={(event) => {
              setSortSelection(event.target.value as SortSelection);
              setPage(1);
            }}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </FilterBar>

      <DataTable
        caption="Agenda de eventos"
        columns={columns}
        rows={rows}
        rowKey={(event) => event.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive ? 'No hay eventos con esos filtros' : 'Aún no hay eventos'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otra búsqueda o quitá los filtros.'
            : 'Creá el primer evento para empezar la agenda del sitio.'
        }
        emptyAction={
          permissions.create ? (
            <Link className="button button--primary" to="/contenido/eventos/nuevo">
              Nuevo evento
            </Link>
          ) : undefined
        }
      />

      {meta ? (
        <Pagination meta={meta} onPageChange={setPage} noun="eventos" />
      ) : null}

      <ConfirmDialog
        open={publishTarget !== null}
        title="Publicar este evento"
        confirmLabel="Publicar ahora"
        busy={publishing}
        onCancel={() => setPublishTarget(null)}
        onConfirm={() => {
          void confirmPublish();
        }}
      >
        <p>
          «{publishTarget?.title}» será visible en la agenda pública de
          inmediato.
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
