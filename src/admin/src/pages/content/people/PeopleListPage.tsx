/**
 * People directory (S4, docs/05 §7).
 *
 * Preachers and leaders as public presence — not a members database. The list
 * is gated by `sermons.read` at the route; the create action additionally asks
 * for `sermons.create`. There is deliberately no delete action: the taxonomy
 * API does not expose one.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type { PersonDto } from '@shared/cms';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { listPeople } from '../../../lib/people-api';
import {
  buildPersonListQuery,
  PERSON_SORT_OPTIONS,
  personPermissions,
} from '../../../lib/people-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { DataTable, type DataTableColumn } from '../../../components/content/DataTable';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';

type ActiveFilter = '' | 'true' | 'false';

function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="badge badge--status-published">Activa</span>
  ) : (
    <span className="badge badge--pending">Inactiva</span>
  );
}

export function PeopleListPage() {
  const { hasPermission } = useAuth();
  const permissions = personPermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('');
  const [sort, setSort] = useState('displayName');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PersonDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive =
    search.trim().length > 0 ||
    activeFilter !== '' ||
    sort !== 'displayName' ||
    order !== 'asc';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const query = buildPersonListQuery({
      page,
      limit: 20,
      search: debouncedSearch,
      active: activeFilter === '' ? undefined : activeFilter === 'true',
      sort,
      order,
    });

    listPeople(query, controller.signal)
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
  }, [debouncedSearch, activeFilter, sort, order, page, reloadKey]);

  function resetFilters() {
    setSearch('');
    setActiveFilter('');
    setSort('displayName');
    setOrder('asc');
    setPage(1);
  }

  const columns: DataTableColumn<PersonDto>[] = [
    {
      key: 'name',
      header: 'Nombre',
      render: (person) => (
        <div className="cell-stack">
          <Link
            className="cell-title"
            to={`/contenido/personas/${person.id}`}
          >
            {person.firstName} {person.lastName}
          </Link>
        </div>
      ),
    },
    {
      key: 'displayName',
      header: 'Nombre visible',
      render: (person) => person.displayName,
    },
    {
      key: 'role',
      header: 'Rol',
      render: (person) => person.role ?? '—',
    },
    {
      key: 'active',
      header: 'Activa',
      render: (person) => <ActiveBadge active={person.active} />,
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (person) => (
        <div className="row-actions">
          <Link
            className="button button--quiet button--small"
            to={`/contenido/personas/${person.id}`}
          >
            {permissions.update ? 'Editar' : 'Ver'}
          </Link>
        </div>
      ),
    },
  ];

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido</p>
        <div className="page__title-row">
          <h1 className="page__title">Personas</h1>
          {permissions.create ? (
            <Link className="button button--primary" to="/contenido/personas/nuevo">
              Nueva persona
            </Link>
          ) : null}
        </div>
        <p className="page__lede">
          Predicadores y líderes que aparecen en el sitio público.
        </p>
      </header>

      <div className="panel panel--notice">
        <p>
          Personas es la presencia pública de predicadores y líderes, no una base
          de datos de miembros. Por eso no incluye datos sensibles de contacto ni
          información privada.
        </p>
      </div>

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
          <label className="field__label sr-only" htmlFor="person-search">
            Buscar personas
          </label>
          <input
            id="person-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o apellido…"
          />
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="person-active-filter">
            Filtrar por estado
          </label>
          <select
            id="person-active-filter"
            className="field__input"
            value={activeFilter}
            onChange={(event) => {
              setActiveFilter(event.target.value as ActiveFilter);
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            <option value="true">Activas</option>
            <option value="false">Inactivas</option>
          </select>
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="person-sort">
            Ordenar por
          </label>
          <select
            id="person-sort"
            className="field__input"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
          >
            {PERSON_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field field--inline">
          <label className="field__label sr-only" htmlFor="person-order">
            Dirección del orden
          </label>
          <select
            id="person-order"
            className="field__input"
            value={order}
            onChange={(event) => {
              setOrder(event.target.value as 'asc' | 'desc');
              setPage(1);
            }}
          >
            <option value="asc">Ascendente</option>
            <option value="desc">Descendente</option>
          </select>
        </div>
      </FilterBar>

      <DataTable
        caption="Directorio de personas"
        columns={columns}
        rows={rows}
        rowKey={(person) => person.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive ? 'No hay personas con esos filtros' : 'Aún no hay personas'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otra búsqueda o quitá los filtros.'
            : 'Creá la primera persona para empezar el directorio de predicadores y líderes.'
        }
        emptyAction={
          permissions.create ? (
            <Link className="button button--primary" to="/contenido/personas/nuevo">
              Nueva persona
            </Link>
          ) : undefined
        }
      />

      {meta ? (
        <Pagination meta={meta} onPageChange={setPage} noun="personas" />
      ) : null}
    </section>
  );
}
