/**
 * Event categories management (S2, docs/05 §12).
 *
 * Event categories are event-owned taxonomy: the server exposes list/create/
 * update under the `events.read/create/update` permissions (no separate
 * `event-categories.*` vocabulary). This screen is the only editor for them and
 * is reachable from the events module.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { PaginationMeta } from '@shared/api';
import type { EventCategoryDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  createEventCategory,
  listEventCategories,
  updateEventCategory,
} from '../../../lib/events-api';
import {
  emptyEventCategoryForm,
  eventCategoryToForm,
  eventPermissions,
  formToCreateEventCategoryInput,
  formToUpdateEventCategoryInput,
  normalizeEventSlug,
  validateEventCategoryForm,
  type EventCategoryFormErrors,
  type EventCategoryFormValues,
} from '../../../lib/events-form';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import type { DataTableColumn } from '../../../components/content/DataTable';
import { DataTable } from '../../../components/content/DataTable';
import { Dialog } from '../../../components/content/Dialog';
import { FilterBar } from '../../../components/content/FilterBar';
import { Pagination } from '../../../components/content/Pagination';
import { ForbiddenPanel } from '../../../components/content/States';

interface Notice {
  tone: 'success' | 'error';
  message: string;
}

export function EventCategoriesPage() {
  const { hasPermission } = useAuth();
  const permissions = eventPermissions(hasPermission);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<EventCategoryDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EventCategoryDto | null>(null);
  const [values, setValues] = useState<EventCategoryFormValues>(
    emptyEventCategoryForm,
  );
  const [errors, setErrors] = useState<EventCategoryFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  const filtersActive = search.trim().length > 0;

  useEffect(() => {
    if (!permissions.read) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    listEventCategories(
      {
        page,
        limit: 20,
        search: debouncedSearch.trim() || undefined,
        sort: 'name',
        order: 'asc',
      },
      controller.signal,
    )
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
  }, [debouncedSearch, page, reloadKey, permissions.read]);

  if (!permissions.read) {
    return <ForbiddenPanel permission="events.read" />;
  }

  function openCreate() {
    setEditing(null);
    setValues(emptyEventCategoryForm());
    setErrors({});
    setSaveError(null);
    setDialogOpen(true);
  }

  function openEdit(category: EventCategoryDto) {
    setEditing(category);
    setValues(eventCategoryToForm(category));
    setErrors({});
    setSaveError(null);
    setDialogOpen(true);
  }

  function changeField<K extends keyof EventCategoryFormValues>(
    field: K,
    value: EventCategoryFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSave(eventSubmit?: FormEvent<HTMLFormElement>) {
    eventSubmit?.preventDefault();
    if (saving) return;

    const nextErrors = validateEventCategoryForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setSaveError(null);
    try {
      if (editing) {
        const updated = await updateEventCategory(
          editing.id,
          formToUpdateEventCategoryInput(values),
        );
        setNotice({
          tone: 'success',
          message: `«${updated.name}» se actualizó.`,
        });
      } else {
        const created = await createEventCategory(
          formToCreateEventCategoryInput(values),
        );
        setNotice({
          tone: 'success',
          message: `«${created.name}» se creó.`,
        });
      }
      setDialogOpen(false);
      setReloadKey((key) => key + 1);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'SLUG_TAKEN') {
        setErrors((current) => ({
          ...current,
          slug: 'Ese slug ya está en uso. Probá con otro.',
        }));
        setSaveError('No se guardó: el slug elegido ya está en uso.');
      } else {
        setSaveError(describeError(reason));
      }
    } finally {
      setSaving(false);
    }
  }

  const columns: DataTableColumn<EventCategoryDto>[] = [
    {
      key: 'name',
      header: 'Nombre',
      render: (category) => (
        <div className="cell-stack">
          <span className="cell-title">{category.name}</span>
          <span className="cell-meta">/{category.slug}</span>
        </div>
      ),
    },
    {
      key: 'updated',
      header: 'Actualizada',
      render: (category) => formatInstant(category.updatedAt),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'cell-actions',
      render: (category) =>
        permissions.update ? (
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={() => openEdit(category)}
          >
            Editar
          </button>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Eventos</p>
        <div className="page__title-row">
          <h1 className="page__title">Categorías de eventos</h1>
          <Link
            className="button button--quiet button--small"
            to="/contenido/eventos"
          >
            Volver a eventos
          </Link>
          {permissions.create ? (
            <button
              type="button"
              className="button button--primary"
              onClick={openCreate}
            >
              Nueva categoría
            </button>
          ) : null}
        </div>
        <p className="page__lede">
          Las categorías agrupan los eventos en la agenda pública. Se usan en el
          editor de eventos y no existen sin un evento que las referencie.
        </p>
      </header>

      {notice ? (
        <div
          className={`form__notice form__notice--${notice.tone}`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          <p>{notice.message}</p>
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
        onReset={() => {
          setSearch('');
          setPage(1);
        }}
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
          <label
            className="field__label sr-only"
            htmlFor="event-category-search"
          >
            Buscar categorías
          </label>
          <input
            id="event-category-search"
            className="field__input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o slug…"
          />
        </div>
      </FilterBar>

      <DataTable
        caption="Categorías de eventos"
        columns={columns}
        rows={rows}
        rowKey={(category) => category.id}
        loading={loading}
        error={error}
        onRetry={() => setReloadKey((key) => key + 1)}
        emptyTitle={
          filtersActive
            ? 'No hay categorías con esa búsqueda'
            : 'Aún no hay categorías'
        }
        emptyMessage={
          filtersActive
            ? 'Probá con otra búsqueda o quitá el filtro.'
            : 'Creá la primera categoría para organizar la agenda.'
        }
        emptyAction={
          permissions.create ? (
            <button
              type="button"
              className="button button--primary"
              onClick={openCreate}
            >
              Nueva categoría
            </button>
          ) : undefined
        }
      />

      {meta ? (
        <Pagination meta={meta} onPageChange={setPage} noun="categorías" />
      ) : null}

      <Dialog
        open={dialogOpen}
        title={editing ? 'Editar categoría' : 'Nueva categoría'}
        description={
          editing
            ? 'El slug vacío conserva el actual. Los eventos que la usan no cambian.'
            : 'Si dejás el slug vacío, se genera a partir del nombre.'
        }
        onClose={() => {
          if (!saving) setDialogOpen(false);
        }}
        footer={
          <>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                void handleSave();
              }}
              disabled={saving}
            >
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </>
        }
      >
        <form className="editor" onSubmit={handleSave} noValidate>
          {saveError ? (
            <p className="form__error" role="alert">
              {saveError}
            </p>
          ) : null}
          <div className="field">
            <label className="field__label" htmlFor="event-category-name">
              Nombre<span className="field__required"> *</span>
            </label>
            <input
              id="event-category-name"
              className="field__input"
              type="text"
              value={values.name}
              onChange={(event) => changeField('name', event.target.value)}
              disabled={saving}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'event-category-name-error' : undefined}
            />
            {errors.name ? (
              <p
                className="field__error"
                id="event-category-name-error"
                role="alert"
              >
                {errors.name}
              </p>
            ) : null}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="event-category-slug">
              Slug
            </label>
            <div className="field__inline">
              <input
                id="event-category-slug"
                className="field__input field__input--mono"
                type="text"
                value={values.slug}
                onChange={(event) => changeField('slug', event.target.value)}
                onBlur={() =>
                  changeField('slug', normalizeEventSlug(values.slug))
                }
                placeholder="musica-y-arte"
                disabled={saving}
                aria-invalid={errors.slug ? true : undefined}
                aria-describedby={
                  errors.slug ? 'event-category-slug-error' : undefined
                }
              />
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() =>
                  changeField('slug', normalizeEventSlug(values.name))
                }
                disabled={saving || values.name.trim().length === 0}
              >
                Generar desde el nombre
              </button>
            </div>
            {errors.slug ? (
              <p
                className="field__error"
                id="event-category-slug-error"
                role="alert"
              >
                {errors.slug}
              </p>
            ) : null}
          </div>
        </form>
      </Dialog>
    </section>
  );
}
