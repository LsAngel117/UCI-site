/**
 * Ministry create/edit screen (S3, docs/09 §22–§38).
 *
 * One form for `/contenido/ministerios/nuevo` and
 * `/contenido/ministerios/:id`. Saving sends the version the editor loaded, so a
 * concurrent edit answers 409 and is never silently overwritten. Lifecycle
 * actions are explicit and confirmed, exactly like the API.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { MinistryAdminDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  archiveMinistry,
  createMinistry,
  getMinistry,
  publishMinistry,
  scheduleMinistry,
  updateMinistry,
} from '../../../lib/ministries-api';
import {
  availableMinistryLifecycleActions,
  emptyMinistryForm,
  formToCreateMinistryInput,
  formToUpdateMinistryInput,
  ministryFormsEqual,
  ministryPermissions,
  ministryToForm,
  normalizeMinistrySlug,
  validateMinistryForm,
  type MinistryFormErrors,
  type MinistryFormValues,
} from '../../../lib/ministries-form';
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
  type?: 'text' | 'url' | 'email' | 'tel';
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

export function MinistryEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const permissions = ministryPermissions(hasPermission);

  const [loadState, setLoadState] = useState<LoadState>(
    isNew ? 'ready' : 'loading',
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [ministry, setMinistry] = useState<MinistryAdminDto | null>(null);
  const [values, setValues] = useState<MinistryFormValues>(emptyMinistryForm);
  const [baseline, setBaseline] =
    useState<MinistryFormValues>(emptyMinistryForm);
  const [errors, setErrors] = useState<MinistryFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => {
    const state = location.state as { created?: boolean } | null;
    return state?.created
      ? {
          tone: 'success',
          message:
            'Ministerio creado como borrador. Revisá el contenido y guardá los cambios.',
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

  const readOnly = !isNew && !permissions.update;
  const canSave = isNew ? permissions.create : permissions.update;
  const dirty = useMemo(
    () => !ministryFormsEqual(values, baseline),
    [values, baseline],
  );
  const actions = ministry
    ? availableMinistryLifecycleActions(ministry.status, permissions)
    : [];
  const lifecycleLocked = dirty || saving || readOnly;

  useEffect(() => {
    if (!id) {
      const empty = emptyMinistryForm();
      setMinistry(null);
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

    getMinistry(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        const form = ministryToForm(loaded);
        setMinistry(loaded);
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

  function applyMinistry(updated: MinistryAdminDto) {
    const form = ministryToForm(updated);
    setMinistry(updated);
    setValues(form);
    setBaseline(form);
    setErrors({});
  }

  function changeField<K extends keyof MinistryFormValues>(
    field: K,
    value: MinistryFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSave(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!canSave || saving) return;

    const nextErrors = validateMinistryForm(values);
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
        const created = await createMinistry(
          formToCreateMinistryInput(values),
        );
        setNotice({
          tone: 'success',
          message:
            'Ministerio creado como borrador. Revisá el contenido y guardá los cambios.',
        });
        navigate(`/contenido/ministerios/${created.id}`, {
          replace: true,
          state: { created: true },
        });
        return;
      }

      if (!ministry) return;
      const updated = await updateMinistry(
        ministry.id,
        formToUpdateMinistryInput(values, ministry.version),
      );
      applyMinistry(updated);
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
            'Otra persona guardó este ministerio desde que lo abriste. Para no pisar su trabajo, no se guardó nada.',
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
      const latest = await getMinistry(id);
      applyMinistry(latest);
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
    if (!ministry || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated =
        action === 'publish'
          ? await publishMinistry(ministry.id)
          : await archiveMinistry(ministry.id);
      applyMinistry(updated);
      setConfirmAction(null);
      setNotice({
        tone: 'success',
        message:
          action === 'publish'
            ? `«${updated.name}» se publicó y ya es visible en el sitio.`
            : `«${updated.name}» se archivó y dejó de ser público.`,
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
    setScheduleValue(toDateTimeLocalValue(ministry?.publishAt ?? null));
    setScheduleOpen(true);
  }

  async function confirmSchedule() {
    if (!ministry || scheduling) return;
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
      const updated = await scheduleMinistry(ministry.id, publishAt);
      applyMinistry(updated);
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
          label="Cargando ministerio…"
          detail="Estamos leyendo el contenido y su versión actual."
        />
      </section>
    );
  }

  if (loadState === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="Ese ministerio no existe"
          message="Puede haber sido eliminado o el enlace está mal formado."
          action={
            <Link className="button button--quiet" to="/contenido/ministerios">
              Volver a ministerios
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
          title="No pudimos cargar el ministerio"
          message={loadError ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const title = isNew
    ? 'Nuevo ministerio'
    : ministry?.name ?? 'Editar ministerio';

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Ministerios</p>
        <div className="page__title-row">
          <h1 className="page__title">{title}</h1>
          {ministry ? <StatusBadge status={ministry.status} /> : null}
          {dirty ? (
            <span className="badge badge--dirty">Cambios sin guardar</span>
          ) : null}
          {readOnly ? (
            <span className="badge badge--pending">Solo lectura</span>
          ) : null}
        </div>
        <p className="page__lede">
          {isNew
            ? 'El ministerio se crea como borrador. La publicación se confirma por separado.'
            : `Slug público: /ministerios/${ministry?.slug ?? ''}. Versión ${
                ministry?.version ?? '—'
              }.`}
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
            Podés ver este ministerio, pero tu rol no incluye{' '}
            <code>ministries.update</code>. El formulario está deshabilitado y el
            servidor rechazaría cualquier intento de guardado.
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

      {ministry ? (
        <div className="editor-meta">
          <div>
            <span className="editor-meta__label">Estado</span>
            <StatusBadge status={ministry.status} />
          </div>
          <div>
            <span className="editor-meta__label">Versión</span>
            <span>{ministry.version}</span>
          </div>
          <div>
            <span className="editor-meta__label">Publicado</span>
            <span>{formatInstant(ministry.publishedAt)}</span>
          </div>
          <div>
            <span className="editor-meta__label">Programado</span>
            <span>{formatInstant(ministry.publishAt)}</span>
          </div>
        </div>
      ) : null}

      {ministry && actions.length > 0 ? (
        <section className="publish-bar" aria-labelledby="ministry-publish-title">
          <div>
            <h2 className="publish-bar__title" id="ministry-publish-title">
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
          <section className="form-section" aria-labelledby="ministry-basic">
            <div className="form-section__head">
              <h2 className="form-section__title" id="ministry-basic">
                Información básica
              </h2>
              <p className="form-section__hint">
                Nombre, slug y una descripción breve para los listados.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="ministry-name"
                label="Nombre"
                value={values.name}
                onChange={(value) => changeField('name', value)}
                error={errors.name}
                required
                disabled={saving || readOnly}
              />
              <div className="field">
                <label className="field__label" htmlFor="ministry-slug">
                  Slug
                </label>
                <div className="field__inline">
                  <input
                    id="ministry-slug"
                    className="field__input field__input--mono"
                    type="text"
                    value={values.slug}
                    onChange={(event) =>
                      changeField('slug', event.target.value)
                    }
                    onBlur={() =>
                      changeField('slug', normalizeMinistrySlug(values.slug))
                    }
                    placeholder="jovenes"
                    disabled={saving || readOnly}
                    aria-invalid={errors.slug ? true : undefined}
                    aria-describedby={
                      errors.slug ? 'ministry-slug-error' : undefined
                    }
                  />
                  <button
                    type="button"
                    className="button button--quiet button--small"
                    onClick={() =>
                      changeField('slug', normalizeMinistrySlug(values.name))
                    }
                    disabled={
                      saving || readOnly || values.name.trim().length === 0
                    }
                  >
                    Generar desde el nombre
                  </button>
                </div>
                {errors.slug ? (
                  <p
                    className="field__error"
                    id="ministry-slug-error"
                    role="alert"
                  >
                    {errors.slug}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="ministry-short">
                Descripción breve
              </label>
              <textarea
                id="ministry-short"
                className="field__input field__textarea"
                rows={2}
                value={values.shortDescription}
                onChange={(event) =>
                  changeField('shortDescription', event.target.value)
                }
                disabled={saving || readOnly}
              />
              <p className="field__help">
                Se muestra en el listado de ministerios y en los resultados de
                búsqueda.
              </p>
            </div>
          </section>

          <section className="form-section" aria-labelledby="ministry-content">
            <div className="form-section__head">
              <h2 className="form-section__title" id="ministry-content">
                Contenido
              </h2>
              <p className="form-section__hint">
                Descripción completa e imagen de portada del ministerio.
              </p>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="ministry-description">
                Descripción
              </label>
              <textarea
                id="ministry-description"
                className="field__input field__textarea"
                rows={10}
                value={values.description}
                onChange={(event) =>
                  changeField('description', event.target.value)
                }
                disabled={saving || readOnly}
              />
            </div>
            <MediaPicker
              id="ministry-cover"
              label="Imagen de portada"
              accept="IMAGE"
              value={values.coverMediaId}
              onChange={(value) => changeField('coverMediaId', value)}
              description="Imagen que acompaña al ministerio en el sitio."
              disabled={saving || readOnly}
            />
          </section>

          <section className="form-section" aria-labelledby="ministry-contact">
            <div className="form-section__head">
              <h2 className="form-section__title" id="ministry-contact">
                Contacto y reuniones
              </h2>
              <p className="form-section__hint">
                Datos de contacto e información de encuentro. Son opcionales.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="ministry-email"
                label="Correo electrónico"
                type="email"
                value={values.contactEmail}
                onChange={(value) => changeField('contactEmail', value)}
                error={errors.contactEmail}
                placeholder="contacto@uci.example.org"
                disabled={saving || readOnly}
              />
              <TextField
                id="ministry-phone"
                label="Teléfono"
                type="tel"
                value={values.contactPhone}
                onChange={(value) => changeField('contactPhone', value)}
                placeholder="+54 11 5555-5555"
                disabled={saving || readOnly}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="ministry-meeting">
                Información de reuniones
              </label>
              <textarea
                id="ministry-meeting"
                className="field__input field__textarea"
                rows={3}
                value={values.meetingInfo}
                onChange={(event) =>
                  changeField('meetingInfo', event.target.value)
                }
                placeholder="Días, horarios y lugar de encuentro."
                disabled={saving || readOnly}
              />
            </div>
          </section>

          <section className="form-section" aria-labelledby="ministry-cta">
            <div className="form-section__head">
              <h2 className="form-section__title" id="ministry-cta">
                Llamada a la acción
              </h2>
              <p className="form-section__hint">
                Texto del botón y enlace de destino. Ambos opcionales.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="ministry-cta-label"
                label="Texto del botón"
                value={values.ctaLabel}
                onChange={(value) => changeField('ctaLabel', value)}
                placeholder="Sumate"
                disabled={saving || readOnly}
              />
              <TextField
                id="ministry-cta-url"
                label="Enlace del botón"
                type="url"
                value={values.ctaUrl}
                onChange={(value) => changeField('ctaUrl', value)}
                error={errors.ctaUrl}
                placeholder="https://…"
                disabled={saving || readOnly}
              />
            </div>
            <div className="field field--checkbox">
              <input
                id="ministry-featured"
                type="checkbox"
                checked={values.featured}
                onChange={(event) =>
                  changeField('featured', event.target.checked)
                }
                disabled={saving || readOnly}
              />
              <label htmlFor="ministry-featured">Destacar en el inicio</label>
            </div>
          </section>

          <section className="form-section" aria-labelledby="ministry-seo">
            <div className="form-section__head">
              <h2 className="form-section__title" id="ministry-seo">
                SEO
              </h2>
              <p className="form-section__hint">
                Metadatos para buscadores y redes sociales. El canonical por
                defecto es <code>/ministerios/&lt;slug&gt;</code>.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="ministry-seo-title"
                label="Título SEO"
                value={values.seoTitle}
                onChange={(value) => changeField('seoTitle', value)}
                disabled={saving || readOnly}
              />
              <TextField
                id="ministry-seo-description"
                label="Descripción SEO"
                value={values.seoDescription}
                onChange={(value) => changeField('seoDescription', value)}
                disabled={saving || readOnly}
              />
            </div>
            <TextField
              id="ministry-seo-canonical"
              label="URL canónica"
              type="url"
              value={values.seoCanonicalUrl}
              onChange={(value) => changeField('seoCanonicalUrl', value)}
              error={errors.seoCanonicalUrl}
              placeholder="https://uci.example.org/ministerios/…"
              disabled={saving || readOnly}
            />
            <TextField
              id="ministry-seo-og-image"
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
                : isNew || ministry?.status === 'draft'
                  ? 'Guardar borrador'
                  : 'Guardar cambios'}
            </button>
            <Link className="button button--quiet" to="/contenido/ministerios">
              Volver al listado
            </Link>
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={confirmAction === 'publish'}
        title="Publicar este ministerio"
        confirmLabel="Publicar ahora"
        busy={actionBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('publish');
        }}
      >
        <p>
          «{ministry?.name}» será visible en el sitio público de inmediato.
        </p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmAction === 'archive'}
        title="Archivar este ministerio"
        confirmLabel="Archivar"
        busy={actionBusy}
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('archive');
        }}
      >
        <p>
          «{ministry?.name}» dejará de ser público. El contenido se conserva y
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
        description="El ministerio queda en estado Programado hasta que el proceso de publicación del servidor lo promueva."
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
          <label className="field__label" htmlFor="ministry-schedule">
            Fecha y hora
          </label>
          <input
            id="ministry-schedule"
            className="field__input"
            type="datetime-local"
            value={scheduleValue}
            onChange={(event) => setScheduleValue(event.target.value)}
            aria-invalid={scheduleError ? true : undefined}
            aria-describedby={
              scheduleError ? 'ministry-schedule-error' : undefined
            }
          />
          {scheduleError ? (
            <p
              className="field__error"
              id="ministry-schedule-error"
              role="alert"
            >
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
