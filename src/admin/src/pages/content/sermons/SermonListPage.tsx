/**
 * Sermon archive — the reference list screen (docs/09 §16–§21, §22).
 *
 * Filter → list → quick action, with every action gated by the permissions the
 * server resolved for this session. Publishing and archiving from the list are
 * confirmed because they immediately change what the public site serves.
 *
 * Visual composition follows the approved sermons mockup: summary counters,
 * a compact filter card (search + status/series/preacher), the seven-column
 * table with icon actions and an overflow menu, and numbered pagination. The
 * existing refresh control stays available in the filter bar.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type {
  PersonDto,
  SermonAdminDto,
  SermonListQuery,
  SermonSeriesDto,
} from '@shared/cms';
import type { ContentStatus } from '@shared/types';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import {
  formatShortDate,
  formatShortInstant,
  STATUS_OPTIONS,
} from '../../../lib/format';
import {
  archiveSermon,
  listPeople,
  listSeries,
  listSermons,
  publishSermon,
} from '../../../lib/sermons-api';
import {
  availableLifecycleActions,
  sermonPermissions,
} from '../../../lib/sermons-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { NavIcon } from '../../../components/admin/NavIcon';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../../components/content/DataTable';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';
import { RowMenu, type RowMenuItem } from '../../../components/content/RowMenu';
import { StatusBadge } from '../../../components/content/StatusBadge';

interface SermonStats {
  total: number;
  published: number;
  drafts: number;
  scheduled: number;
}

export function SermonListPage() {
  const { hasPermission } = useAuth();
  const permissions = sermonPermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ContentStatus | ''>('');
  const [seriesId, setSeriesId] = useState('');
  const [preacher, setPreacher] = useState('');
  const [seriesOptions, setSeriesOptions] = useState<SermonSeriesDto[]>([]);
  const [peopleOptions, setPeopleOptions] = useState<PersonDto[]>([]);
  const [legacyPreacherNames, setLegacyPreacherNames] = useState<string[]>([]);
  const [stats, setStats] = useState<SermonStats | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SermonAdminDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [publishTarget, setPublishTarget] = useState<SermonAdminDto | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<SermonAdminDto | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive =
    search.trim().length > 0 ||
    status !== '' ||
    seriesId !== '' ||
    preacher !== '';

  // Picker options for the series and preacher selects. A forbidden/absent
  // collection simply leaves the select with its "Todos" option.
  useEffect(() => {
    const controller = new AbortController();
    listSeries({}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSeriesOptions(result.data);
      })
      .catch(() => undefined);
    listPeople({}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setPeopleOptions(result.data.filter((person) => person.active));
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // Summary counters are global (not filtered), so they live in a separate
  // effect that only refreshes when the operator reloads or mutates a sermon.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listSermons({ limit: 1 }, controller.signal),
      listSermons({ limit: 1, status: 'published' }, controller.signal),
      listSermons({ limit: 1, status: 'draft' }, controller.signal),
      listSermons({ limit: 1, status: 'scheduled' }, controller.signal),
    ])
      .then(([all, published, drafts, scheduled]) => {
        if (controller.signal.aborted) return;
        setStats({
          total: all.meta.total,
          published: published.meta.total,
          drafts: drafts.meta.total,
          scheduled: scheduled.meta.total,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setStats(null);
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const query: SermonListQuery = {
      page,
      limit: 20,
      status: status === '' ? undefined : status,
      series: seriesId || undefined,
      preacher: preacher || undefined,
      search: debouncedSearch.trim() || undefined,
      sort: 'updatedAt',
      order: 'desc',
    };

    listSermons(query, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.data);
        setMeta(result.meta);
        // Legacy imported sermons may carry only `preacherName`; keep those
        // names in the filter so every visible preacher can be selected.
        setLegacyPreacherNames((current) => {
          const next = new Set(current);
          for (const sermon of result.data) {
            const name = (sermon.preacher?.displayName ?? sermon.preacherName ?? '').trim();
            if (name.length > 0) next.add(name);
          }
          return next.size === current.length ? current : [...next];
        });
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
  }, [debouncedSearch, status, seriesId, preacher, page, reloadKey]);

  function resetFilters() {
    setSearch('');
    setStatus('');
    setSeriesId('');
    setPreacher('');
    setPage(1);
  }

  async function confirmPublish() {
    if (!publishTarget || publishing) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const updated = await publishSermon(publishTarget.id);
      setPublishTarget(null);
      setNotice(`«${updated.title}» se publicó y ya es visible en el sitio.`);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      setPublishError(describeError(reason));
    } finally {
      setPublishing(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget || archiving) return;
    setArchiving(true);
    setArchiveError(null);
    try {
      const updated = await archiveSermon(archiveTarget.id);
      setArchiveTarget(null);
      setNotice(`«${updated.title}» se archivó y ya no es visible en el sitio.`);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      setArchiveError(describeError(reason));
    } finally {
      setArchiving(false);
    }
  }

  const peopleNames = new Set(peopleOptions.map((person) => person.displayName));
  const legacyPreachers = legacyPreacherNames.filter(
    (name) => !peopleNames.has(name),
  );

  const columns: DataTableColumn<SermonAdminDto>[] = [
    {
      key: 'title',
      header: 'Sermón',
      render: (sermon) => (
        <div className="cell-stack">
          <Link
            className="cell-title"
            to={
              permissions.update
                ? `/contenido/sermones/${sermon.id}`
                : `/contenido/sermones/${sermon.id}/preview`
            }
          >
            {sermon.title}
          </Link>
          <span className="cell-meta">/{sermon.slug}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (sermon) => <StatusBadge status={sermon.status} />,
    },
    {
      key: 'series',
      header: 'Serie',
      render: (sermon) => sermon.series?.name ?? 'Sin serie',
    },
    {
      key: 'preacher',
      header: 'Predicador',
      render: (sermon) =>
        sermon.preacher?.displayName ?? sermon.preacherName ?? '—',
    },
    {
      key: 'date',
      header: 'Fecha',
      className: 'cell-nowrap',
      render: (sermon) => formatShortDate(sermon.sermonDate),
    },
    {
      key: 'updated',
      header: 'Última actualización',
      className: 'cell-nowrap',
      render: (sermon) => formatShortInstant(sermon.updatedAt),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (sermon) => {
        const actions = availableLifecycleActions(sermon.status, permissions);
        const menuItems: RowMenuItem[] = [];
        if (actions.includes('publish')) {
          menuItems.push({
            label: 'Publicar',
            icon: 'check-circle',
            onSelect: () => {
              setPublishError(null);
              setPublishTarget(sermon);
            },
          });
        }
        if (actions.includes('archive')) {
          menuItems.push({
            label: 'Archivar',
            icon: 'archive',
            onSelect: () => {
              setArchiveError(null);
              setArchiveTarget(sermon);
            },
          });
        }

        return (
          <div className="row-actions sermons-row-actions">
            <Link
              className="button button--quiet button--small sermons-row-action"
              to={`/contenido/sermones/${sermon.id}/preview`}
            >
              <NavIcon name="eye" className="sermons-row-action__icon" />
              Ver
            </Link>
            {permissions.update ? (
              <Link
                className="button button--quiet button--small sermons-row-action"
                to={`/contenido/sermones/${sermon.id}`}
              >
                <NavIcon name="edit" className="sermons-row-action__icon" />
                Editar
              </Link>
            ) : null}
            {menuItems.length > 0 ? (
              <RowMenu
                label={`Acciones para ${sermon.title}`}
                items={menuItems}
              />
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <section className="page sermons-page">
      <header className="page__heading sermons-heading">
        <p className="page__eyebrow">Contenido</p>
        <div className="page__title-row sermons-heading__row">
          <h1 className="page__title">Sermones</h1>
          {permissions.create ? (
            <Link
              className="button button--primary sermons-create"
              to="/contenido/sermones/nuevo"
            >
              <NavIcon name="plus" className="sermons-create__icon" />
              Nuevo sermón
            </Link>
          ) : null}
        </div>
        <p className="page__lede">
          Administra borradores, publicaciones y sermones programados.
        </p>
      </header>

      <section className="sermons-stats" aria-label="Resumen de sermones">
        <div className="sermons-stat">
          <span
            className="sermons-stat__icon sermons-stat__icon--blue"
            aria-hidden="true"
          >
            <NavIcon name="book-open" />
          </span>
          <div className="sermons-stat__copy">
            <span className="sermons-stat__value">{stats?.total ?? '—'}</span>
            <span className="sermons-stat__label">Total</span>
          </div>
        </div>
        <div className="sermons-stat">
          <span
            className="sermons-stat__icon sermons-stat__icon--green"
            aria-hidden="true"
          >
            <NavIcon name="check-circle" />
          </span>
          <div className="sermons-stat__copy">
            <span className="sermons-stat__value">{stats?.published ?? '—'}</span>
            <span className="sermons-stat__label">Publicados</span>
          </div>
        </div>
        <div className="sermons-stat">
          <span
            className="sermons-stat__icon sermons-stat__icon--gold"
            aria-hidden="true"
          >
            <NavIcon name="file-text" />
          </span>
          <div className="sermons-stat__copy">
            <span className="sermons-stat__value">{stats?.drafts ?? '—'}</span>
            <span className="sermons-stat__label">Borradores</span>
          </div>
        </div>
        <div className="sermons-stat">
          <span
            className="sermons-stat__icon sermons-stat__icon--blue"
            aria-hidden="true"
          >
            <NavIcon name="clock" />
          </span>
          <div className="sermons-stat__copy">
            <span className="sermons-stat__value">
              {stats?.scheduled ?? '—'}
            </span>
            <span className="sermons-stat__label">Programados</span>
          </div>
        </div>
      </section>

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
        actions={
          <>
            <button
              type="button"
              className="button button--quiet button--small sermons-refresh"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
            >
              <NavIcon name="refresh" className="sermons-action-icon" />
              Actualizar
            </button>
            <button
              type="button"
              className="sermons-clear"
              onClick={resetFilters}
            >
              <NavIcon name="refresh" className="sermons-action-icon" />
              Limpiar filtros
            </button>
          </>
        }
      >
        <div className="sermons-field sermons-field--search">
          <NavIcon name="search" className="sermons-field__icon" />
          <label className="field__label sr-only" htmlFor="sermon-search">
            Buscar sermones
          </label>
          <input
            id="sermon-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar sermón por título..."
          />
        </div>

        <div className="sermons-field sermons-field--select">
          <label className="field__label sr-only" htmlFor="sermon-status-filter">
            Filtrar por estado
          </label>
          <select
            id="sermon-status-filter"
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
          <NavIcon name="chevron-down" className="sermons-field__chevron" />
        </div>

        <div className="sermons-field sermons-field--select">
          <label className="field__label sr-only" htmlFor="sermon-series-filter">
            Filtrar por serie
          </label>
          <select
            id="sermon-series-filter"
            className="field__input"
            value={seriesId}
            onChange={(event) => {
              setSeriesId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas las series</option>
            {seriesOptions.map((series) => (
              <option key={series.id} value={series.id}>
                {series.name}
              </option>
            ))}
          </select>
          <NavIcon name="chevron-down" className="sermons-field__chevron" />
        </div>

        <div className="sermons-field sermons-field--select sermons-field--preacher">
          <label
            className="field__label sr-only"
            htmlFor="sermon-preacher-filter"
          >
            Filtrar por predicador
          </label>
          <select
            id="sermon-preacher-filter"
            className="field__input"
            value={preacher}
            onChange={(event) => {
              setPreacher(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos los predicadores</option>
            {peopleOptions.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
            {legacyPreachers.map((name) => (
              <option key={`legacy-${name}`} value={name}>
                {name}
              </option>
            ))}
          </select>
          <NavIcon name="chevron-down" className="sermons-field__chevron" />
        </div>
      </FilterBar>

      <DataTable
        caption="Sermones del archivo editorial"
        columns={columns}
        rows={rows}
        rowKey={(sermon) => sermon.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive
            ? 'No hay sermones que coincidan con los filtros'
            : 'Todavía no hay sermones'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otro término o limpiá los filtros.'
            : permissions.create
              ? 'Creá el primero para empezar el archivo editorial.'
              : 'Cuando tu equipo cree sermones, aparecerán acá.'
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
            <Link className="button button--primary" to="/contenido/sermones/nuevo">
              Crear sermón
            </Link>
          ) : undefined
        }
      />

      {meta && rows.length > 0 ? (
        <Pagination meta={meta} onPageChange={setPage} noun="sermones" />
      ) : null}

      <ConfirmDialog
        open={publishTarget !== null}
        title="Publicar este sermón"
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

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archivar este sermón"
        confirmLabel="Archivar"
        danger
        busy={archiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          void confirmArchive();
        }}
      >
        <p>
          «{archiveTarget?.title}» dejará de ser visible en el sitio público y
          pasará al archivo editorial.
        </p>
        {archiveError ? (
          <p className="form__error" role="alert">
            {archiveError}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
