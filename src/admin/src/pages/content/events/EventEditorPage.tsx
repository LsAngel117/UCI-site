/**
 * Event create/edit screen (S2, docs/09 §22–§38).
 *
 * One form for `/contenido/eventos/nuevo` and `/contenido/eventos/:id`.
 * Saving sends the version the editor loaded, so a concurrent edit answers 409
 * and is never silently overwritten. Lifecycle actions are explicit and
 * confirmed, exactly like the API.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { EventAdminDto, EventCategoryDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  archiveEvent,
  createEvent,
  getEvent,
  listEventCategories,
  publishEvent,
  scheduleEvent,
  updateEvent,
} from '../../../lib/events-api';
import {
  availableEventLifecycleActions,
  emptyEventForm,
  eventFormsEqual,
  eventPermissions,
  eventToForm,
  formToCreateEventInput,
  formToUpdateEventInput,
  normalizeEventSlug,
  validateEventForm,
  type EventFormErrors,
  type EventFormValues,
} from '../../../lib/events-form';
import {
  isFutureDateTime,
  isoFromDateTimeLocal,
  toDateTimeLocalValue,
} from '../../../lib/sermons-form';
import { MediaPicker } from '../../../components/content/MediaPicker';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import { Dialog } from '../../../components/content/Dialog';
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
} from '../../../components/content/States';
import { StatusBadge } from '../../../components/content/StatusBadge';

type LoadState = 'loading' | 'ready' | 'error' | 'notfound';
type ConfirmAction = 'publish' | 'archive';
type TextFieldType = 'text' | 'url' | 'datetime-local';

interface Notice {
  tone: 'success' | 'warning' | 'error' | 'info';
  message: string;
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  required,
  disabled,
  type = 'text',
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  type?: TextFieldType;
  placeholder?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? <span className="field__required"> *</span> : null}
      </label>
      <input
        id={id}
        className="field__input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      />
      {hint ? (
        <p className="field__help" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function EventEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const permissions = eventPermissions(hasPermission);

  const [loadState, setLoadState] = useState<LoadState>(isNew ? 'ready' : 'loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [event, setEvent] = useState<EventAdminDto | null>(null);
  const [values, setValues] = useState<EventFormValues>(emptyEventForm);
  const [baseline, setBaseline] = useState<EventFormValues>(emptyEventForm);
  const [errors, setErrors] = useState<EventFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => {
    const state = location.state as { created?: boolean } | null;
    return state?.created
      ? {
          tone: 'success',
          message: 'Evento creado como borrador. Revisá el contenido y guardá los cambios.',
        }
      : null;
  });
  const [conflict, setConflict] = useState<string | null>(null);
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleValue, setScheduleValue] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  const [categories, setCategories] = useState<EventCategoryDto[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [categoriesReloadKey, setCategoriesReloadKey] = useState(0);

  const readOnly = !isNew && !permissions.update;
  const canSave = isNew ? permissions.create : permissions.update;
  const dirty = useMemo(() => !eventFormsEqual(values, baseline), [values, baseline]);
  const actions = event
    ? availableEventLifecycleActions(event.status, permissions)
    : [];
  const lifecycleLocked = dirty || saving || readOnly;
  const selectedCategoryMissing =
    values.categoryId !== '' &&
    !categories.some((category) => category.id === values.categoryId);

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
    if (!id) {
      const empty = emptyEventForm();
      setEvent(null);
      setValues(empty);
      setBaseline(empty);
      setErrors({});
      setLoadState('ready');
      setLoadError(null);
      return;
    }

    const controller = new AbortController();
    setLoadState('loading');
    setLoadError(null);

    getEvent(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        const form = eventToForm(loaded);
        setEvent(loaded);
        setValues(form);
        setBaseline(form);
        setErrors({});
        setLoadState('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof ApiError && reason.status === 404) {
          setLoadState('notfound');
          return;
        }
        setLoadError(describeError(reason));
        setLoadState('error');
      });

    return () => controller.abort();
  }, [id, reloadKey]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function applyEvent(updated: EventAdminDto) {
    const form = eventToForm(updated);
    setEvent(updated);
    setValues(form);
    setBaseline(form);
    setErrors({});
  }

  function changeField<K extends keyof EventFormValues>(
    field: K,
    value: EventFormValues[K],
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
    if (!canSave || saving) return;

    const nextErrors = validateEventForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setNotice({
        tone: 'error',
        message: 'Revisá los campos marcados antes de guardar.',
      });
      return;
    }

    setSaving(true);
    setNotice(null);
    setConflict(null);

    try {
      if (isNew) {
        const created = await createEvent(formToCreateEventInput(values));
        setNotice({
          tone: 'success',
          message: 'Evento creado como borrador. Revisá el contenido y guardá los cambios.',
        });
        navigate(`/contenido/eventos/${created.id}`, {
          replace: true,
          state: { created: true },
        });
        return;
      }

      if (!event) return;
      const updated = await updateEvent(
        event.id,
        formToUpdateEventInput(values, event.version),
      );
      applyEvent(updated);
      setNotice({
        tone: 'success',
        message: `Cambios guardados. Versión actual: ${updated.version}.`,
      });
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        if (reason.code === 'SLUG_TAKEN') {
          setErrors((current) => ({
            ...current,
            slug: 'Ese slug ya está en uso. Probá con otro.',
          }));
          setNotice({
            tone: 'error',
            message: 'No se guardó: el slug elegido ya está en uso.',
          });
        } else {
          setConflict(
            'Otra persona guardó este evento desde que lo abriste. Para no pisar su trabajo, no se guardó nada.',
          );
          setNotice({
            tone: 'warning',
            message: 'Conflicto de versión: tus cambios siguen en el formulario.',
          });
        }
      } else if (reason instanceof ApiError && reason.status === 404) {
        setLoadState('notfound');
      } else {
        setNotice({ tone: 'error', message: describeError(reason) });
      }
    } finally {
      setSaving(false);
    }
  }

  async function reloadLatest() {
    if (!id || reloading) return;
    setReloading(true);
    try {
      const latest = await getEvent(id);
      applyEvent(latest);
      setConflict(null);
      setReloadConfirmOpen(false);
      setNotice({
        tone: 'info',
        message: `Se cargó la versión más reciente (versión ${latest.version}). Los cambios locales se descartaron.`,
      });
    } catch (reason) {
      setConflict(describeError(reason));
    } finally {
      setReloading(false);
    }
  }

  async function performAction(action: ConfirmAction) {
    if (!event || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated =
        action === 'publish'
          ? await publishEvent(event.id)
          : await archiveEvent(event.id);
      applyEvent(updated);
      setConfirmAction(null);
      setNotice({
        tone: 'success',
        message:
          action === 'publish'
            ? `«${updated.title}» se publicó y ya es visible en la agenda.`
            : `«${updated.title}» se archivó y dejó de ser público.`,
      });
    } catch (reason) {
      setActionError(describeError(reason));
    } finally {
      setActionBusy(false);
    }
  }

  function openSchedule() {
    setActionError(null);
    setScheduleError(null);
    setScheduleValue(toDateTimeLocalValue(event?.publishAt ?? null));
    setScheduleOpen(true);
  }

  async function confirmSchedule() {
    if (!event || scheduling) return;
    if (!isFutureDateTime(scheduleValue)) {
      setScheduleError('Elegí una fecha y hora futuras.');
      return;
    }
    const publishAt = isoFromDateTimeLocal(scheduleValue);
    if (!publishAt) {
      setScheduleError('La fecha y hora no son válidas.');
      return;
    }

    setScheduling(true);
    setScheduleError(null);
    try {
      const updated = await scheduleEvent(event.id, publishAt);
      applyEvent(updated);
      setScheduleOpen(false);
      setNotice({
        tone: 'success',
        message: `Publicación programada para ${formatInstant(updated.publishAt)}.`,
      });
    } catch (reason) {
      setScheduleError(describeError(reason));
    } finally {
      setScheduling(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <section className="page">
        <LoadingPanel
          label="Cargando evento…"
          detail="Estamos leyendo el contenido y su versión actual."
        />
      </section>
    );
  }

  if (loadState === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="Ese evento no existe"
          message="Puede haber sido eliminado o el enlace está mal formado."
          action={
            <Link className="button button--quiet" to="/contenido/eventos">
              Volver a eventos
            </Link>
          }
        />
      </section>
    );
  }

  if (loadState === 'error') {
    return (
      <section className="page">
        <ErrorPanel
          title="No pudimos cargar el evento"
          message={loadError ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const title = isNew ? 'Nuevo evento' : event?.title ?? 'Editar evento';

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Eventos</p>
        <div className="page__title-row">
          <h1 className="page__title">{title}</h1>
          {event ? <StatusBadge status={event.status} /> : null}
          {dirty ? <span className="badge badge--dirty">Cambios sin guardar</span> : null}
          {readOnly ? <span className="badge badge--pending">Solo lectura</span> : null}
        </div>
        <p className="page__lede">
          {isNew
            ? 'El evento se crea como borrador. La publicación y la programación se confirman por separado.'
            : `Slug público: /eventos/${event?.slug ?? ''}. Versión ${event?.version ?? '—'}.`}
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

      {readOnly ? (
        <div className="panel panel--notice">
          <p>
            Podés ver este evento, pero tu rol no incluye <code>events.update</code>.
            El formulario está deshabilitado y el servidor rechazaría cualquier
            intento de guardado.
          </p>
        </div>
      ) : null}

      {conflict ? (
        <ErrorPanel title="Conflicto de versión" message={conflict}>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setReloadConfirmOpen(true)}
            disabled={reloading}
          >
            Descartar mis cambios y recargar
          </button>
        </ErrorPanel>
      ) : null}

      {event ? (
        <div className="editor-meta">
          <div>
            <span className="editor-meta__label">Estado</span>
            <StatusBadge status={event.status} />
          </div>
          <div>
            <span className="editor-meta__label">Versión</span>
            <span>{event.version}</span>
          </div>
          <div>
            <span className="editor-meta__label">Inicio</span>
            <span>{formatInstant(event.startAt)}</span>
          </div>
          <div>
            <span className="editor-meta__label">Publicado</span>
            <span>{formatInstant(event.publishedAt)}</span>
          </div>
          <div>
            <span className="editor-meta__label">Programado</span>
            <span>{formatInstant(event.publishAt)}</span>
          </div>
        </div>
      ) : null}

      {event && actions.length > 0 ? (
        <section className="publish-bar" aria-labelledby="event-publish-title">
          <div>
            <h2 className="publish-bar__title" id="event-publish-title">
              Publicación
            </h2>
            <p className="publish-bar__hint">
              {dirty
                ? 'Tenés cambios sin guardar. Guardá antes de publicar, programar o archivar.'
                : 'Estas acciones cambian el estado editorial de inmediato.'}
            </p>
          </div>
          <div className="row-actions">
            {actions.includes('publish') ? (
              <button
                type="button"
                className="button button--primary button--small"
                onClick={() => {
                  setActionError(null);
                  setConfirmAction('publish');
                }}
                disabled={lifecycleLocked}
              >
                Publicar
              </button>
            ) : null}
            {actions.includes('schedule') ? (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={openSchedule}
                disabled={lifecycleLocked}
              >
                Programar
              </button>
            ) : null}
            {actions.includes('archive') ? (
              <button
                type="button"
                className="button button--danger button--small"
                onClick={() => {
                  setActionError(null);
                  setConfirmAction('archive');
                }}
                disabled={lifecycleLocked}
              >
                Archivar
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <form className="editor" onSubmit={handleSave} noValidate>
        <div className="form-sections">
          <section className="form-section" aria-labelledby="event-basic">
            <div className="form-section__head">
              <h2 className="form-section__title" id="event-basic">
                Información básica
              </h2>
              <p className="form-section__hint">
                Título, slug, categoría y descripción del evento.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="event-title"
                label="Título"
                value={values.title}
                onChange={(value) => changeField('title', value)}
                error={errors.title}
                required
                disabled={saving || readOnly}
              />
              <div className="field">
                <label className="field__label" htmlFor="event-slug">
                  Slug
                </label>
                <div className="field__inline">
                  <input
                    id="event-slug"
                    className="field__input field__input--mono"
                    type="text"
                    value={values.slug}
                    onChange={(event) => changeField('slug', event.target.value)}
                    onBlur={() => changeField('slug', normalizeEventSlug(values.slug))}
                    placeholder="concierto-de-navidad"
                    disabled={saving || readOnly}
                    aria-invalid={errors.slug ? true : undefined}
                    aria-describedby={errors.slug ? 'event-slug-error' : undefined}
                  />
                  <button
                    type="button"
                    className="button button--quiet button--small"
                    onClick={() => changeField('slug', normalizeEventSlug(values.title))}
                    disabled={saving || readOnly || values.title.trim().length === 0}
                  >
                    Generar desde el título
                  </button>
                </div>
                {errors.slug ? (
                  <p className="field__error" id="event-slug-error" role="alert">
                    {errors.slug}
                  </p>
                ) : null}
              </div>
              <div className="field">
                <label className="field__label" htmlFor="event-category">
                  Categoría
                </label>
                <select
                  id="event-category"
                  className="field__input"
                  value={values.categoryId}
                  onChange={(event) => changeField('categoryId', event.target.value)}
                  disabled={saving || readOnly || categoriesLoading}
                >
                  <option value="">Sin categoría</option>
                  {selectedCategoryMissing ? (
                    <option value={values.categoryId}>
                      Categoría actual (no está en la lista)
                    </option>
                  ) : null}
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                {categoriesLoading ? (
                  <p className="field__help">Cargando categorías…</p>
                ) : null}
                {categoriesError ? (
                  <p className="field__error" role="alert">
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
                <p className="field__help">
                  Se administran en{' '}
                  <Link to="/contenido/eventos/categorias">Categorías de eventos</Link>.
                </p>
              </div>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="event-summary">
                Resumen
              </label>
              <textarea
                id="event-summary"
                className="field__input field__textarea"
                rows={3}
                value={values.summary}
                onChange={(event) => changeField('summary', event.target.value)}
                disabled={saving || readOnly}
              />
              <p className="field__help">
                Texto corto para listados y tarjetas de la agenda.
              </p>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="event-description">
                Descripción
              </label>
              <textarea
                id="event-description"
                className="field__input field__textarea"
                rows={8}
                value={values.description}
                onChange={(event) => changeField('description', event.target.value)}
                disabled={saving || readOnly}
              />
            </div>
            <MediaPicker
              id="event-cover"
              label="Imagen de portada"
              accept="IMAGE"
              value={values.coverMediaId}
              onChange={(value) => changeField('coverMediaId', value)}
              description="Imagen que acompaña al evento en la agenda."
              disabled={saving || readOnly}
            />
          </section>

          <section className="form-section" aria-labelledby="event-when">
            <div className="form-section__head">
              <h2 className="form-section__title" id="event-when">
                Fecha y hora
              </h2>
              <p className="form-section__hint">
                Se guardan como el momento exacto que elegís; el navegador los
                muestra en tu hora local.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="event-start"
                label="Inicio"
                type="datetime-local"
                value={values.startAt}
                onChange={(value) => changeField('startAt', value)}
                error={errors.startAt}
                disabled={saving || readOnly}
              />
              <TextField
                id="event-end"
                label="Fin"
                type="datetime-local"
                value={values.endAt}
                onChange={(value) => changeField('endAt', value)}
                error={errors.endAt}
                hint="Debe ser posterior al inicio."
                disabled={saving || readOnly}
              />
            </div>
          </section>

          <section className="form-section" aria-labelledby="event-where">
            <div className="form-section__head">
              <h2 className="form-section__title" id="event-where">
                Ubicación e inscripción
              </h2>
              <p className="form-section__hint">
                Dónde ocurre y, si hace falta, el enlace para inscribirse.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="event-location"
                label="Lugar"
                value={values.locationName}
                onChange={(value) => changeField('locationName', value)}
                placeholder="Salón principal"
                disabled={saving || readOnly}
              />
              <TextField
                id="event-city"
                label="Ciudad"
                value={values.city}
                onChange={(value) => changeField('city', value)}
                disabled={saving || readOnly}
              />
            </div>
            <TextField
              id="event-address"
              label="Dirección"
              value={values.address}
              onChange={(value) => changeField('address', value)}
              disabled={saving || readOnly}
            />
            <TextField
              id="event-registration"
              label="URL de inscripción"
              type="url"
              value={values.registrationUrl}
              onChange={(value) => changeField('registrationUrl', value)}
              error={errors.registrationUrl}
              placeholder="https://…"
              hint="Opcional. Solo se aceptan enlaces http(s)."
              disabled={saving || readOnly}
            />
            <div className="field field--checkbox">
              <input
                id="event-featured"
                type="checkbox"
                checked={values.featured}
                onChange={(event) => changeField('featured', event.target.checked)}
                disabled={saving || readOnly}
              />
              <label htmlFor="event-featured">Destacar en la agenda</label>
            </div>
          </section>

          <section className="form-section" aria-labelledby="event-seo">
            <div className="form-section__head">
              <h2 className="form-section__title" id="event-seo">
                SEO
              </h2>
              <p className="form-section__hint">
                Metadatos para buscadores y redes sociales. El canonical por
                defecto es <code>/eventos/&lt;slug&gt;</code>.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="event-seo-title"
                label="Título SEO"
                value={values.seoTitle}
                onChange={(value) => changeField('seoTitle', value)}
                disabled={saving || readOnly}
              />
              <TextField
                id="event-seo-description"
                label="Descripción SEO"
                value={values.seoDescription}
                onChange={(value) => changeField('seoDescription', value)}
                disabled={saving || readOnly}
              />
            </div>
            <TextField
              id="event-seo-canonical"
              label="URL canónica"
              type="url"
              value={values.seoCanonicalUrl}
              onChange={(value) => changeField('seoCanonicalUrl', value)}
              error={errors.seoCanonicalUrl}
              placeholder="https://uci.example.org/eventos/…"
              disabled={saving || readOnly}
            />
            <TextField
              id="event-seo-og-image"
              label="Imagen Open Graph (URL)"
              type="url"
              value={values.seoOgImageUrl}
              onChange={(value) => changeField('seoOgImageUrl', value)}
              error={errors.seoOgImageUrl}
              placeholder="https://…"
              disabled={saving || readOnly}
            />
          </section>
        </div>

        {!readOnly ? (
          <div className="editor-actions">
            <button
              type="submit"
              className="button button--primary"
              disabled={saving || !canSave}
            >
              {saving
                ? 'Guardando…'
                : isNew || event?.status === 'draft'
                  ? 'Guardar borrador'
                  : 'Guardar cambios'}
            </button>
            <Link className="button button--quiet" to="/contenido/eventos">
              Volver al listado
            </Link>
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={confirmAction === 'publish'}
        title="Publicar este evento"
        confirmLabel="Publicar ahora"
        busy={actionBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('publish');
        }}
      >
        <p>«{event?.title}» será visible en la agenda pública de inmediato.</p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmAction === 'archive'}
        title="Archivar este evento"
        confirmLabel="Archivar"
        busy={actionBusy}
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('archive');
        }}
      >
        <p>
          «{event?.title}» dejará de ser público. El contenido se conserva y
          podés volver a publicarlo después.
        </p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

      <Dialog
        open={scheduleOpen}
        title="Programar publicación"
        description="El evento queda en estado Programado hasta que el proceso de publicación del servidor lo promueva."
        onClose={() => {
          if (!scheduling) setScheduleOpen(false);
        }}
        footer={
          <>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setScheduleOpen(false)}
              disabled={scheduling}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                void confirmSchedule();
              }}
              disabled={scheduling}
            >
              {scheduling ? 'Programando…' : 'Programar'}
            </button>
          </>
        }
      >
        <div className="field">
          <label className="field__label" htmlFor="event-schedule">
            Fecha y hora
          </label>
          <input
            id="event-schedule"
            className="field__input"
            type="datetime-local"
            value={scheduleValue}
            onChange={(event) => setScheduleValue(event.target.value)}
            aria-invalid={scheduleError ? true : undefined}
            aria-describedby={scheduleError ? 'event-schedule-error' : undefined}
          />
          {scheduleError ? (
            <p className="field__error" id="event-schedule-error" role="alert">
              {scheduleError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <ConfirmDialog
        open={reloadConfirmOpen}
        title="Descartar cambios locales"
        confirmLabel="Descartar y recargar"
        busy={reloading}
        danger
        onCancel={() => setReloadConfirmOpen(false)}
        onConfirm={() => {
          void reloadLatest();
        }}
      >
        <p>
          Se perderán los cambios sin guardar y se cargará la versión más
          reciente del servidor.
        </p>
      </ConfirmDialog>
    </section>
  );
}
