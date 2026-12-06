/**
 * Page create/edit screen (docs/09 §22–§38, docs/05 §20).
 *
 * One form for both modes: `/contenido/paginas/nuevo` and
 * `/contenido/paginas/:id`. Saving sends the `version` the editor loaded, so a
 * concurrent edit is answered with a 409 and never silently overwritten; the
 * screen then offers an explicit "discard and reload" path. Lifecycle actions
 * are separate confirmed operations, exactly like the API (docs/08 §22).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { PageAdminDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import {
  archivePage,
  createPage,
  getPage,
  publishPage,
  updatePage,
} from '../../../lib/pages-api';
import {
  availablePageLifecycleActions,
  emptyPageForm,
  formToCreatePageInput,
  formToUpdatePageInput,
  pageFormsEqual,
  pagePermissions,
  pageToForm,
  validatePageForm,
  type PageFormErrors,
  type PageFormValues,
} from '../../../lib/pages-form';
import { ConfirmDialog } from '../../../components/content/ConfirmDialog';
import { ErrorPanel, EmptyPanel, LoadingPanel } from '../../../components/content/States';
import { StatusBadge } from '../../../components/content/StatusBadge';
import { PageForm } from './PageForm';
import { PageRevisionsPanel } from './PageRevisionsPanel';

type LoadState = 'loading' | 'ready' | 'error' | 'notfound';
type NoticeTone = 'success' | 'warning' | 'error' | 'info';

interface EditorNotice {
  tone: NoticeTone;
  message: string;
}

interface EditorLocationState {
  created?: boolean;
}

type ConfirmAction = 'publish' | 'archive';

export function PageEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const permissions = pagePermissions(hasPermission);

  const [loadState, setLoadState] = useState<LoadState>(isNew ? 'ready' : 'loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState<PageAdminDto | null>(null);
  const [values, setValues] = useState<PageFormValues>(emptyPageForm);
  const [baseline, setBaseline] = useState<PageFormValues>(emptyPageForm);
  const [errors, setErrors] = useState<PageFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<EditorNotice | null>(() => {
    const state = location.state as EditorLocationState | null;
    return state?.created
      ? {
          tone: 'success',
          message:
            'Página creada como borrador. Revisá el contenido y guardá los cambios.',
        }
      : null;
  });
  const [conflict, setConflict] = useState<string | null>(null);
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const readOnly = !isNew && !permissions.update;
  const canSave = isNew ? permissions.create : permissions.update;
  const dirty = useMemo(() => !pageFormsEqual(values, baseline), [values, baseline]);
  const actions = page
    ? availablePageLifecycleActions(page.status, permissions)
    : [];
  const lifecycleLocked = dirty || saving || readOnly;

  // Load the page being edited. `reloadKey` is also used after a conflict
  // reload, so the reset is always explicit and user-initiated.
  useEffect(() => {
    if (!id) {
      const empty = emptyPageForm();
      setPage(null);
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

    getPage(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        const form = pageToForm(loaded);
        setPage(loaded);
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

  // In-app guard: the plain BrowserRouter used by 10A has no data-router blocker,
  // so intercept same-tab link clicks while the form is dirty and ask first.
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

  function applyPage(updated: PageAdminDto) {
    const form = pageToForm(updated);
    setPage(updated);
    setValues(form);
    setBaseline(form);
    setErrors({});
  }

  function changeField<K extends keyof PageFormValues>(
    field: K,
    value: PageFormValues[K],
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

    const nextErrors = validatePageForm(values);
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
        const created = await createPage(formToCreatePageInput(values));
        setNotice({
          tone: 'success',
          message:
            'Página creada como borrador. Revisá el contenido y guardá los cambios.',
        });
        navigate(`/contenido/paginas/${created.id}`, {
          replace: true,
          state: { created: true } satisfies EditorLocationState,
        });
        return;
      }

      if (!page) return;
      const updated = await updatePage(
        page.id,
        formToUpdatePageInput(values, page.version),
      );
      applyPage(updated);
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
            'Otra persona guardó esta página desde que la abriste. Para no pisar su trabajo, no se guardó nada.',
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
      const latest = await getPage(id);
      applyPage(latest);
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
    if (!page || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated =
        action === 'publish'
          ? await publishPage(page.id)
          : await archivePage(page.id);
      applyPage(updated);
      setConfirmAction(null);
      setNotice({
        tone: 'success',
        message:
          action === 'publish'
            ? `«${updated.title}» se publicó y ya es visible en el sitio.`
            : `«${updated.title}» se archivó y dejó de ser pública.`,
      });
    } catch (reason) {
      setActionError(describeError(reason));
    } finally {
      setActionBusy(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <section className="page">
        <LoadingPanel
          label="Cargando página…"
          detail="Estamos leyendo el contenido y su versión actual."
        />
      </section>
    );
  }

  if (loadState === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="Esa página no existe"
          message="Puede haber sido eliminada o el enlace está mal formado."
          action={
            <Link className="button button--quiet" to="/contenido/paginas">
              Volver a páginas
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
          title="No pudimos cargar la página"
          message={loadError ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const title = isNew ? 'Nueva página' : page?.title ?? 'Editar página';

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Páginas</p>
        <div className="page__title-row">
          <h1 className="page__title">{title}</h1>
          {page ? <StatusBadge status={page.status} /> : null}
          {dirty ? <span className="badge badge--dirty">Cambios sin guardar</span> : null}
          {readOnly ? <span className="badge badge--pending">Solo lectura</span> : null}
        </div>
        <p className="page__lede">
          {isNew
            ? 'La página se crea como borrador. Las acciones de publicación aparecen después del primer guardado.'
            : `Ruta pública: /${page?.slug ?? ''}. Versión ${page?.version ?? '—'}.`}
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
            Podés ver esta página, pero tu rol no incluye <code>pages.update</code>.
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

      {page ? (
        <div className="editor-meta">
          <div>
            <span className="editor-meta__label">Estado</span>
            <StatusBadge status={page.status} />
          </div>
          <div>
            <span className="editor-meta__label">Versión</span>
            <span>{page.version}</span>
          </div>
          <div>
            <span className="editor-meta__label">Publicado</span>
            <span>{formatInstant(page.publishedAt)}</span>
          </div>
          <div>
            <span className="editor-meta__label">Programado</span>
            <span>{formatInstant(page.publishAt)}</span>
          </div>
          <div>
            <span className="editor-meta__label">Actualizado</span>
            <span>{formatInstant(page.updatedAt)}</span>
          </div>
        </div>
      ) : null}

      {page && actions.length > 0 ? (
        <section className="publish-bar" aria-labelledby="page-publish-title">
          <div>
            <h2 className="publish-bar__title" id="page-publish-title">
              Publicación
            </h2>
            <p className="publish-bar__hint">
              {dirty
                ? 'Tenés cambios sin guardar. Guardá antes de publicar o archivar.'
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
        <PageForm
          values={values}
          errors={errors}
          disabled={saving || readOnly}
          onChange={changeField}
        />

        {!readOnly ? (
          <div className="editor-actions">
            <button
              type="submit"
              className="button button--primary"
              disabled={saving || !canSave}
            >
              {saving
                ? 'Guardando…'
                : isNew || page?.status === 'draft'
                  ? 'Guardar borrador'
                  : 'Guardar cambios'}
            </button>
            <Link className="button button--quiet" to="/contenido/paginas">
              Volver al listado
            </Link>
            {page ? (
              <Link
                className="button button--quiet"
                to={`/contenido/paginas/${page.id}/preview`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Vista previa
              </Link>
            ) : null}
          </div>
        ) : null}
      </form>

      {page ? (
        <PageRevisionsPanel
          pageId={page.id}
          canRestore={permissions.update}
          restoreDisabledReason={
            dirty ? 'Guardá o descartá los cambios locales antes de restaurar.' : null
          }
          onRestored={(updated) => {
            applyPage(updated);
            setNotice({
              tone: 'info',
              message: `Se restauró la versión y la página quedó en la versión ${updated.version}.`,
            });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmAction === 'publish'}
        title="Publicar esta página"
        confirmLabel="Publicar ahora"
        busy={actionBusy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('publish');
        }}
      >
        <p>
          «{page?.title}» será visible en el sitio público de inmediato. Si tenía
          una publicación programada, se reemplaza.
        </p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmAction === 'archive'}
        title="Archivar esta página"
        confirmLabel="Archivar"
        busy={actionBusy}
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          void performAction('archive');
        }}
      >
        <p>
          «{page?.title}» dejará de ser pública. El contenido y sus revisiones se
          conservan y podés volver a publicarla después.
        </p>
        {actionError ? (
          <p className="form__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </ConfirmDialog>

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
          versión más reciente del servidor. Esta acción no modifica la página
          guardada.
        </p>
      </ConfirmDialog>
    </section>
  );
}
