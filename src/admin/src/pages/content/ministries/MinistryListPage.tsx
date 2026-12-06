/**
 * Ministries directory (S3, docs/09 §16–§21).
 *
 * Filter → list → quick publish, with every control gated by the
 * `ministries.*` permissions the server resolved. The server stays the
 * authority on authorization and lifecycle rules.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type { MinistryAdminDto, MinistryListQuery } from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant, STATUS_OPTIONS } from '../../../lib/format';
import { listMinistries, publishMinistry } from '../../../lib/ministries-api';
import {
  availableMinistryLifecycleActions,
  ministryPermissions,
} from '../../../lib/ministries-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
} from '../../../components/content/DataTable';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';
import { StatusBadge } from '../../../components/content/StatusBadge';

export function MinistryListPage() {
  const { hasPermission } = useAuth();
  const permissions = ministryPermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<MinistryAdminDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [publishTarget, setPublishTarget] = useState<MinistryAdminDto | null>(
    null,
  );
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive = search.trim().length > 0 || status !== '';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const query: MinistryListQuery = {
      page,
      limit: 20,
      status: status === '' ? undefined : status,
      search: debouncedSearch.trim() || undefined,
      sort: 'updatedAt',
      order: 'desc',
    };

    listMinistries(query, controller.signal)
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
  }, [debouncedSearch, status, page, reloadKey]);

  function resetFilters() {
    setSearch('');
    setStatus('');
    setPage(1);
  }

  async function confirmPublish() {
    if (!publishTarget || publishing) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const updated = await publishMinistry(publishTarget.id);
      setPublishTarget(null);
      setNotice(`«${updated.name}» se publicó y ya es visible en el sitio.`);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      setPublishError(describeError(reason));
    } finally {
      setPublishing(false);
    }
  }

  const columns: DataTableColumn<MinistryAdminDto>[] = [
    {
      key: 'name',
      header: 'Ministerio',
      render: (ministry) => (
        <div className="cell-stack">
          <Link
            className="cell-title"
            to={`/contenido/ministerios/${ministry.id}`}
          >
            {ministry.name}
          </Link>
          <span className="cell-meta">/{ministry.slug}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (ministry) => <StatusBadge status={ministry.status} />,
    },
    {
      key: 'featured',
      header: 'Destacado',
      render: (ministry) => (ministry.featured ? 'Sí' : '—'),
    },
    {
      key: 'contact',
      header: 'Contacto',
      render: (ministry) => ministry.contactEmail ?? '—',
    },
    {
      key: 'updated',
      header: 'Actualizado',
      render: (ministry) => formatInstant(ministry.updatedAt),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (ministry) => {
        const actions = availableMinistryLifecycleActions(
          ministry.status,
          permissions,
        );
        return (
          <div className="row-actions">
            <Link
              className="button button--quiet button--small"
              to={`/contenido/ministerios/${ministry.id}`}
            >
              {permissions.update ? 'Editar' : 'Ver'}
            </Link>
            {actions.includes('publish') ? (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => {
                  setPublishError(null);
                  setPublishTarget(ministry);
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
          <h1 className="page__title">Ministerios</h1>
          {permissions.create ? (
            <Link
              className="button button--primary"
              to="/contenido/ministerios/nuevo"
            >
              Nuevo ministerio
            </Link>
          ) : null}
        </div>
        <p className="page__lede">
          Ministerios y espacios de la iglesia. Solo los publicados son visibles
          en el sitio público.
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
          <label className="field__label sr-only" htmlFor="ministry-search">
            Buscar ministerios
          </label>
          <input
            id="ministry-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o descripción…"
          />
        </div>
        <div className="field field--inline">
          <label
            className="field__label sr-only"
            htmlFor="ministry-status-filter"
          >
            Filtrar por estado
          </label>
          <select
            id="ministry-status-filter"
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
      </FilterBar>

      <DataTable
        caption="Directorio de ministerios"
        columns={columns}
        rows={rows}
        rowKey={(ministry) => ministry.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive
            ? 'No hay ministerios con esos filtros'
            : 'Aún no hay ministerios'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otra búsqueda o quitá los filtros.'
            : 'Creá el primer ministerio para empezar el directorio.'
        }
        emptyAction={
          permissions.create ? (
            <Link
              className="button button--primary"
              to="/contenido/ministerios/nuevo"
            >
              Nuevo ministerio
            </Link>
          ) : undefined
        }
      />

      {meta ? (
        <Pagination meta={meta} onPageChange={setPage} noun="ministerios" />
      ) : null}

      <ConfirmDialog
        open={publishTarget !== null}
        title="Publicar este ministerio"
        confirmLabel="Publicar ahora"
        busy={publishing}
        onCancel={() => setPublishTarget(null)}
        onConfirm={() => {
          void confirmPublish();
        }}
      >
        <p>
          «{publishTarget?.name}» será visible en el sitio público de inmediato.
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
