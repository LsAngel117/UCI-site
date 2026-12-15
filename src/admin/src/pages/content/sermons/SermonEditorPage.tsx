/**
 * Sermon create/edit screen (docs/09 §22–§38).
 *
 * One form for both modes: `/contenido/sermones/nuevo` and
 * `/contenido/sermones/:id`. Saving sends the `version` the editor loaded, so a
 * concurrent edit is answered with a 409 and never silently overwritten; the
 * screen then offers an explicit "discard and reload" path. Lifecycle actions
 * are separate confirmed operations, exactly like the API (docs/08 §22).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { SermonAdminDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  archiveSermon,
  createSermon,
  createTopic,
  getSermon,
  listPeople,
  listSeries,
  listTopics,
  publishSermon,
  scheduleSermon,
  updateSermon,
} from '../../../lib/sermons-api';
import {
  availableLifecycleActions,
  emptySermonForm,
  formToCreateInput,
  formToUpdateInput,
  formsEqual,
  isFutureDateTime,
  isoFromDateTimeLocal,
  sermonPermissions,
  sermonToForm,
  toDateTimeLocalValue,
  validateSermonForm,
  type SermonFormErrors,
  type SermonFormValues,
} from '../../../lib/sermons-form';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import { Dialog } from '../../../components/content/Dialog';
import { ErrorPanel, EmptyPanel, LoadingPanel } from '../../../components/content/States';
import { NavIcon } from '../../../components/admin/NavIcon';
import {
  SermonForm,
  type SermonEditorTab,
  type SermonTaxonomy,
} from './SermonForm';
import { SermonEditorSidebar } from './SermonEditorSidebar';
import { SermonRevisionsPanel } from './SermonRevisionsPanel';

type LoadState = 'loading' | 'ready' | 'error' | 'notfound';
type NoticeTone = 'success' | 'warning' | 'error' | 'info';

interface EditorNotice {
  tone: NoticeTone;
  message: string;
}

interface EditorLocationState {
  created?: boolean;
}

interface ConflictState {
  message: string;
}

type ConfirmAction = 'publish' | 'archive';

const BASIC_FIELDS: ReadonlyArray<keyof SermonFormValues> = [
  'title',
  'slug',
  'description',
  'preacherId',
  'preacherName',
  'seriesId',
  'sermonDate',
  'durationMinutes',
  'featured',
  'coverMediaId',
];
const CONTENT_FIELDS: ReadonlyArray<keyof SermonFormValues> = [
  'blocks',
  'scriptureReference',
  'scriptureText',
  'topicIds',
];
const RESOURCE_FIELDS: ReadonlyArray<keyof SermonFormValues> = [
  'videoProvider',
  'videoExternalId',
  'videoUrl',
  'audioUrl',
];
const SEO_FIELDS: ReadonlyArray<keyof SermonFormValues> = [
  'seoTitle',
  'seoDescription',
  'seoCanonicalUrl',
  'seoOgImageUrl',
];
const NOTES_FIELDS: ReadonlyArray<keyof SermonFormValues> = [
  'notesContent',
  'notesMediaId',
];

const EMPTY_TAXONOMY: SermonTaxonomy = {
  people: [],
  series: [],
  topics: [],
  loading: true,
  error: null,
};

export function SermonEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const permissions = sermonPermissions(hasPermission);

  const [loadState, setLoadState] = useState<LoadState>(isNew ? 'ready' : 'loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sermon, setSermon] = useState<SermonAdminDto | null>(null);
  const [values, setValues] = useState<SermonFormValues>(emptySermonForm);
  const [baseline, setBaseline] = useState<SermonFormValues>(emptySermonForm);
  const [errors, setErrors] = useState<SermonFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<EditorNotice | null>(() => {
    const state = location.state as EditorLocationState | null;
    return state?.created
      ? {
          tone: 'success',
          message: 'Sermón creado como borrador. Revisá el contenido y guardá los cambios.',
        }
      : null;
  });
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [taxonomy, setTaxonomy] = useState<SermonTaxonomy>(EMPTY_TAXONOMY);
  const [taxonomyKey, setTaxonomyKey] = useState(0);
  const [creatingTopic, setCreatingTopic] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SermonEditorTab>('content');
  const [backConfirmOpen, setBackConfirmOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleValue, setScheduleValue] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  const readOnly = !isNew && !permissions.update;
  const canSave = isNew ? permissions.create : permissions.update;
  const dirty = useMemo(() => !formsEqual(values, baseline), [values, baseline]);
  const actions = sermon
    ? availableLifecycleActions(sermon.status, permissions)
    : [];
  const lifecycleLocked = dirty || saving || readOnly;

  // Load the sermon being edited. `reloadKey` is also used after a conflict
  // reload, so the reset is always explicit and user-initiated.
  useEffect(() => {
    if (!id) {
      const empty = emptySermonForm();
      setSermon(null);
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

    getSermon(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        const form = sermonToForm(loaded);
        setSermon(loaded);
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

  // Taxonomy is independent from the sermon: a failure never blocks editing,
  // but the selects stay empty and the form says why.
  useEffect(() => {
    const controller = new AbortController();
    setTaxonomy((current) => ({ ...current, loading: true, error: null }));

    Promise.allSettled([
      listPeople({}, controller.signal),
      listSeries({}, controller.signal),
      listTopics({}, controller.signal),
    ]).then((results) => {
      if (controller.signal.aborted) return;
      const [people, series, topics] = results;
      const failures = results.flatMap((result) =>
        result.status === 'rejected' ? [describeError(result.reason)] : [],
      );
      setTaxonomy((current) => ({
        // Keep whatever loaded successfully before: a transient failure must
        // not make an existing selection look empty (and save it as such).
        people: people.status === 'fulfilled' ? people.value.data : current.people,
        series: series.status === 'fulfilled' ? series.value.data : current.series,
        topics: topics.status === 'fulfilled' ? topics.value.data : current.topics,
        loading: false,
        error:
          failures.length > 0
            ? failures[0] ?? 'No pudimos cargar parte de la taxonomía.'
            : null,
      }));
    });

    return () => controller.abort();
  }, [taxonomyKey]);

  // Browser-level guard for a refresh/close with unsaved changes (docs/09 §38).
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // In-app guard: React Router's data-router blocker is unavailable with the
  // plain BrowserRouter used by 10A, so intercept same-tab link clicks while the
  // form is dirty and ask before letting the navigation continue.
  useEffect(() => {
    if (!dirty) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as Element | null;
      const anchor = target?.closest('a');
      if (!anchor) return;
      if (anchor.getAttribute('target') === '_blank') return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      // The "Sermones" breadcrumb/sidebar link is the same destination as the
      // header back button, so it uses the same discard/save dialog.
      if (href === '/contenido/sermones') {
        event.preventDefault();
        event.stopPropagation();
        setBackConfirmOpen(true);
        return;
      }
      const leave = window.confirm(
        'Tenés cambios sin guardar. ¿Querés salir sin guardar?',
      );
      if (!leave) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  function applySermon(updated: SermonAdminDto) {
    const form = sermonToForm(updated);
    setSermon(updated);
    setValues(form);
    setBaseline(form);
    setErrors({});
  }

  function changeField<K extends keyof SermonFormValues>(
    field: K,
    value: SermonFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  /** Create (or reuse) a topic by free name and select it on the sermon. */
  async function createTopicInline(name: string): Promise<void> {
    setCreatingTopic(true);
    setTopicError(null);
    try {
      const topic = await createTopic({ name });
      setTaxonomy((current) =>
        current.topics.some((existing) => existing.id === topic.id)
          ? current
          : { ...current, topics: [...current.topics, topic] },
      );
      setValues((current) =>
        current.topicIds.includes(topic.id)
          ? current
          : { ...current, topicIds: [...current.topicIds, topic.id] },
      );
    } catch (reason) {
      setTopicError(describeError(reason));
    } finally {
      setCreatingTopic(false);
    }
  }

  async function persistSermon(
    options: { navigateToList?: boolean } = {},
  ): Promise<boolean> {
    if (!canSave || saving) return false;

    const nextErrors = validateSermonForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const errorFields = Object.keys(nextErrors) as Array<keyof SermonFormValues>;
      const hasBasicError = errorFields.some((field) =>
        BASIC_FIELDS.includes(field),
      );
      if (!hasBasicError) {
        const tabError: SermonEditorTab | null = errorFields.some((field) =>
          CONTENT_FIELDS.includes(field),
        )
          ? 'content'
          : errorFields.some((field) => RESOURCE_FIELDS.includes(field))
            ? 'resources'
            : errorFields.some((field) => SEO_FIELDS.includes(field))
              ? 'seo'
              : errorFields.some((field) => NOTES_FIELDS.includes(field))
                ? 'notes'
                : null;
        if (tabError) setActiveTab(tabError);
      }
      setNotice({
        tone: 'error',
        message: 'Revisá los campos marcados antes de guardar.',
      });
      return false;
    }

    setSaving(true);
    setNotice(null);
    setConflict(null);

    try {
      if (isNew) {
        const created = await createSermon(formToCreateInput(values));
        if (options.navigateToList) {
          navigate('/contenido/sermones');
        } else {
          setNotice({
            tone: 'success',
            message:
              'Sermón creado como borrador. Revisá el contenido y guardá los cambios.',
          });
          navigate(`/contenido/sermones/${created.id}`, {
            replace: true,
            state: { created: true } satisfies EditorLocationState,
          });
        }
        return true;
      }

      if (!sermon) return false;
      const updated = await updateSermon(
        sermon.id,
        formToUpdateInput(values, sermon.version),
      );
      applySermon(updated);
      if (options.navigateToList) {
        navigate('/contenido/sermones');
      } else {
        setNotice({
          tone: 'success',
          message: `Cambios guardados. Versión actual: ${updated.version}.`,
        });
      }
      return true;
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
          setConflict({
            message:
              'Otra persona guardó este sermón desde que lo abriste. Para no pisar su trabajo, no se guardó nada.',
          });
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
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    await persistSermon();
  }

  function handleBack() {
    if (!dirty) {
      navigate('/contenido/sermones');
      return;
    }
    setBackConfirmOpen(true);
  }

  function discardAndLeave() {
    setBackConfirmOpen(false);
    navigate('/contenido/sermones');
  }

  async function saveAndLeave() {
    if (saving) return;
    const saved = await persistSermon({ navigateToList: true });
    if (!saved) setBackConfirmOpen(false);
  }

  async function reloadLatest() {
    if (!id || reloading) return;
    setReloading(true);
    try {
      const latest = await getSermon(id);
      applySermon(latest);
      setConflict(null);
      setReloadConfirmOpen(false);
      setNotice({
        tone: 'info',
        message: `Se cargó la versión más reciente (versión ${latest.version}). Los cambios locales se descartaron.`,
      });
    } catch (reason) {
      setConflict({ message: describeError(reason) });
    } finally {
      setReloading(false);
    }
  }

  async function performAction(action: ConfirmAction) {
    if (!sermon || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated =
        action === 'publish'
          ? await publishSermon(sermon.id)
          : await archiveSermon(sermon.id);
      applySermon(updated);
      setConfirmAction(null);
      setNotice({
        tone: 'success',
        message:
          action === 'publish'
            ? `«${updated.title}» se publicó y ya es visible en el sitio.`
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
    setScheduleValue(toDateTimeLocalValue(sermon?.publishAt ?? null));
    setScheduleOpen(true);
  }

  function openSeoTab() {
    setActiveTab('seo');
    window.requestAnimationFrame(() => {
      document
        .getElementById('sermon-editor-tabs')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  async function confirmSchedule() {
    if (!sermon || scheduling) return;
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
      const updated = await scheduleSermon(sermon.id, publishAt);
      applySermon(updated);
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
          label="Cargando sermón…"
          detail="Estamos leyendo el contenido y su versión actual."
        />
      </section>
    );
  }

  if (loadState === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="Ese sermón no existe"
          message="Puede haber sido eliminado o el enlace está mal formado."
          action={
            <Link className="button button--quiet" to="/contenido/sermones">
              Volver a sermones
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
          title="No pudimos cargar el sermón"
          message={loadError ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const title = isNew ? 'Nuevo sermón' : 'Editar Sermón';
  const subtitle = isNew
    ? 'Completá la información del sermón y guardá el borrador para empezar.'
    : 'Actualiza la información del sermón y publica los cambios.';
  const formId = 'sermon-editor-form';

  return (
    <section className="page sermon-editor-page">
      <header className="sermon-editor-heading">
        <div className="sermon-editor-heading__main">
          <span className="sermon-editor-heading__icon" aria-hidden="true">
            <NavIcon name="edit" />
          </span>
          <div>
            <h1 className="sermon-editor-heading__title">{title}</h1>
            <p className="sermon-editor-heading__lede">{subtitle}</p>
            {dirty || readOnly ? (
              <div className="sermon-editor-heading__badges">
                {dirty ? (
                  <span className="badge badge--dirty">Cambios sin guardar</span>
                ) : null}
                {readOnly ? (
                  <span className="badge badge--pending">Solo lectura</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="sermon-editor-heading__actions">
          <button
            type="button"
            className="button button--quiet"
            onClick={handleBack}
            disabled={saving}
          >
            <NavIcon name="arrow-left" className="sermon-header-button__icon" />
            Volver al listado
          </button>
          {sermon ? (
            <Link
              className="button button--quiet"
              to={`/contenido/sermones/${sermon.id}/preview`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <NavIcon name="eye" className="sermon-header-button__icon" />
              Vista previa
            </Link>
          ) : null}
          {!readOnly && canSave ? (
            <>
              <button
                type="submit"
                form={formId}
                className="button button--quiet"
                disabled={saving}
              >
                <NavIcon name="save" className="sermon-header-button__icon" />
                Guardar borrador
              </button>
              <button
                type="submit"
                form={formId}
                className="button button--primary"
                disabled={saving}
              >
                <NavIcon name="check" className="sermon-header-button__icon" />
                {saving
                  ? 'Guardando…'
                  : isNew
                    ? 'Crear sermón'
                    : 'Actualizar sermón'}
              </button>
            </>
          ) : null}
        </div>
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
            Podés ver este sermón, pero tu rol no incluye <code>sermons.update</code>.
            El formulario está deshabilitado y el servidor rechazaría cualquier
            intento de guardado.
          </p>
        </div>
      ) : null}

      {conflict ? (
        <ErrorPanel title="Conflicto de versión" message={conflict.message}>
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

      <div className="sermon-editor-grid">
        <form
          className="sermon-editor-main"
          id={formId}
          onSubmit={handleSave}
          noValidate
        >
          <SermonForm
            values={values}
            errors={errors}
            taxonomy={taxonomy}
            disabled={saving || readOnly}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onChange={changeField}
            onRetryTaxonomy={() => setTaxonomyKey((key) => key + 1)}
            onCreateTopic={createTopicInline}
            creatingTopic={creatingTopic}
            topicCreateError={topicError}
          />
        </form>

        <SermonEditorSidebar
          sermon={sermon}
          values={values}
          dirty={dirty}
          disabled={saving || readOnly}
          lifecycleLocked={lifecycleLocked}
          actions={actions}
          permissions={permissions}
          onFeaturedChange={(value) => changeField('featured', value)}
          onCoverChange={(value) => changeField('coverMediaId', value)}
          onOpenSchedule={openSchedule}
          onPublish={() => {
            setActionError(null);
            setConfirmAction('publish');
          }}
          onArchive={() => {
            setActionError(null);
            setConfirmAction('archive');
          }}
          onEditSeo={openSeoTab}
        />
      </div>

      {sermon ? (
        <SermonRevisionsPanel
          sermonId={sermon.id}
          canRestore={permissions.update}
          restoreDisabledReason={
            dirty ? 'Guardá o descartá los cambios locales antes de restaurar.' : null
          }
          onRestored={(updated) => {
            applySermon(updated);
            setNotice({
              tone: 'info',
              message: `Se restauró la versión y el sermón quedó en la versión ${updated.version}.`,
            });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmAction === 'publish'}
        title="Publicar este sermón"
        confirmLabel="Publicar ahora"
        busy={actionBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('publish');
        }}
      >
        <p>
          «{sermon?.title}» será visible en el sitio público de inmediato. Si
          tenía una publicación programada, se reemplaza.
        </p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmAction === 'archive'}
        title="Archivar este sermón"
        confirmLabel="Archivar"
        busy={actionBusy}
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('archive');
        }}
      >
        <p>
          «{sermon?.title}» dejará de ser público. El contenido y sus revisiones
          se conservan y podés volver a publicarlo después.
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
        description="El sermón queda en estado Programado hasta que el proceso de publicación del servidor lo promueva."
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
          <label className="field__label" htmlFor="sermon-publish-at">
            Fecha y hora de publicación
          </label>
          <input
            id="sermon-publish-at"
            className="field__input"
            type="datetime-local"
            value={scheduleValue}
            onChange={(event) => setScheduleValue(event.target.value)}
            min={toDateTimeLocalValue(new Date().toISOString())}
            disabled={scheduling}
            aria-invalid={scheduleError ? true : undefined}
            aria-describedby={scheduleError ? 'sermon-publish-at-error' : undefined}
          />
          <p className="field__help">
            Se interpreta en la zona horaria de tu navegador y se envía como
            instante ISO-8601.
          </p>
          {scheduleError ? (
            <p className="field__error" id="sermon-publish-at-error" role="alert">
              {scheduleError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={backConfirmOpen}
        title="Hay cambios sin guardar"
        description="¿Querés descartarlos o guardarlos antes de volver al listado?"
        onClose={() => {
          if (!saving) setBackConfirmOpen(false);
        }}
        footer={
          <>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setBackConfirmOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={discardAndLeave}
              disabled={saving}
            >
              Descartar y salir
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                void saveAndLeave();
              }}
              disabled={saving}
            >
              {saving
                ? 'Guardando…'
                : isNew || sermon?.status === 'draft'
                  ? 'Guardar borrador y salir'
                  : 'Guardar cambios y salir'}
            </button>
          </>
        }
      >
        <p>
          Si salís sin guardar, se pierden los cambios que hiciste en este
          sermón. Podés guardarlos y volver al listado en un solo paso.
        </p>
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
          Se descartarán los cambios que todavía no guardaste y se cargará la
          versión más reciente del servidor. Esta acción no modifica el sermón
          guardado.
        </p>
      </ConfirmDialog>
    </section>
  );
}
