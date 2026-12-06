/**
 * Person create/edit screen (S4, docs/05 §7).
 *
 * One form for `/contenido/personas/nuevo` and `/contenido/personas/:id`.
 * People are the public presence of preachers and leaders — not a members
 * database — so the form only holds publication-safe fields. The taxonomy API
 * has no delete endpoint, so this screen offers none. Edits are gated by
 * `sermons.update`, matching the `sermons.*` vocabulary the API enforces.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { PersonDto } from '@shared/cms';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { describeError } from '../../../lib/errors';
import { formatInstant } from '../../../lib/format';
import { createPerson, findPerson, updatePerson } from '../../../lib/people-api';
import {
  effectiveDisplayName,
  emptyPersonForm,
  formToCreatePersonInput,
  formToUpdatePersonInput,
  personFormsEqual,
  personPermissions,
  personToForm,
  validatePersonForm,
  type PersonFormErrors,
  type PersonFormValues,
} from '../../../lib/people-form';
import { MediaPicker } from '../../../components/content/MediaPicker';
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
} from '../../../components/content/States';

type LoadState = 'loading' | 'ready' | 'error' | 'notfound';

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
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? <span className="field__required"> *</span> : null}
      </label>
      <input
        id={id}
        className="field__input"
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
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

export function PersonEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const permissions = personPermissions(hasPermission);

  const [loadState, setLoadState] = useState<LoadState>(
    isNew ? 'ready' : 'loading',
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [person, setPerson] = useState<PersonDto | null>(null);
  const [values, setValues] = useState<PersonFormValues>(emptyPersonForm);
  const [baseline, setBaseline] = useState<PersonFormValues>(emptyPersonForm);
  const [errors, setErrors] = useState<PersonFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => {
    const state = location.state as { created?: boolean } | null;
    return state?.created
      ? {
          tone: 'success',
          message:
            'Persona creada. Revisá el nombre visible y el resto de los datos.',
        }
      : null;
  });

  const readOnly = !isNew && !permissions.update;
  const canSave = isNew ? permissions.create : permissions.update;
  const dirty = useMemo(
    () => !personFormsEqual(values, baseline),
    [values, baseline],
  );

  useEffect(() => {
    if (!id) {
      const empty = emptyPersonForm();
      setPerson(null);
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

    findPerson(id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        if (!loaded) {
          setLoadState('notfound');
          return;
        }
        const form = personToForm(loaded);
        setPerson(loaded);
        setValues(form);
        setBaseline(form);
        setErrors({});
        setLoadState('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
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

  function applyPerson(updated: PersonDto) {
    const form = personToForm(updated);
    setPerson(updated);
    setValues(form);
    setBaseline(form);
    setErrors({});
  }

  function changeField<K extends keyof PersonFormValues>(
    field: K,
    value: PersonFormValues[K],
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

    const nextErrors = validatePersonForm(values);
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

    try {
      if (isNew) {
        const created = await createPerson(formToCreatePersonInput(values));
        navigate(`/contenido/personas/${created.id}`, {
          replace: true,
          state: { created: true },
        });
        return;
      }

      if (!person) return;
      const updated = await updatePerson(
        person.id,
        formToUpdatePersonInput(values),
      );
      applyPerson(updated);
      setNotice({ tone: 'success', message: 'Cambios guardados.' });
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 404) {
        setLoadState('notfound');
      } else {
        setNotice({ tone: 'error', message: describeError(reason) });
      }
    } finally {
      setSaving(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <section className="page">
        <LoadingPanel
          label="Cargando persona…"
          detail="Estamos leyendo la ficha y sus datos actuales."
        />
      </section>
    );
  }

  if (loadState === 'notfound') {
    return (
      <section className="page">
        <EmptyPanel
          title="Esa persona no existe"
          message="Puede haber sido eliminada o el enlace está mal formado."
          action={
            <Link className="button button--quiet" to="/contenido/personas">
              Volver a personas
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
          title="No pudimos cargar la persona"
          message={loadError ?? 'Intentá de nuevo en unos minutos.'}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </section>
    );
  }

  const title = isNew
    ? 'Nueva persona'
    : person?.displayName ?? 'Editar persona';
  const displayNameHint =
    values.displayName.trim().length > 0
      ? 'Se usa tal cual en el sitio público.'
      : effectiveDisplayName(values).length > 0
        ? `Si lo dejás vacío se guarda como «${effectiveDisplayName(values)}».`
        : 'Si lo dejás vacío se usa «Nombre Apellido».';

  return (
    <section className="page">
      <header className="page__heading">
        <p className="page__eyebrow">Contenido · Personas</p>
        <div className="page__title-row">
          <h1 className="page__title">{title}</h1>
          {dirty ? (
            <span className="badge badge--dirty">Cambios sin guardar</span>
          ) : null}
          {readOnly ? (
            <span className="badge badge--pending">Solo lectura</span>
          ) : null}
        </div>
        <p className="page__lede">
          {isNew
            ? 'Cargá el nombre y el rol de la persona. Es una ficha pública, sin datos privados.'
            : 'Revisá la ficha pública de esta persona.'}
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

      <div className="panel panel--notice">
        <p>
          Personas es la presencia pública de predicadores y líderes, no una base
          de datos de miembros. No agregues datos sensibles de contacto ni
          información privada.
        </p>
      </div>

      {readOnly ? (
        <div className="panel panel--notice">
          <p>
            Podés ver esta persona, pero tu rol no incluye{' '}
            <code>sermons.update</code>. El formulario está deshabilitado y el
            servidor rechazaría cualquier intento de guardado.
          </p>
        </div>
      ) : null}

      {person ? (
        <div className="editor-meta">
          <div>
            <span className="editor-meta__label">Nombre visible</span>
            <span>{person.displayName}</span>
          </div>
          <div>
            <span className="editor-meta__label">Rol</span>
            <span>{person.role ?? '—'}</span>
          </div>
          <div>
            <span className="editor-meta__label">Estado</span>
            <span>{person.active ? 'Activa' : 'Inactiva'}</span>
          </div>
          <div>
            <span className="editor-meta__label">Actualizada</span>
            <span>{formatInstant(person.updatedAt)}</span>
          </div>
        </div>
      ) : null}

      <form className="editor" onSubmit={handleSave} noValidate>
        <div className="form-sections">
          <section className="form-section" aria-labelledby="person-basic">
            <div className="form-section__head">
              <h2 className="form-section__title" id="person-basic">
                Información personal
              </h2>
              <p className="form-section__hint">
                Nombre, apellido y el nombre que se muestra en el sitio.
              </p>
            </div>
            <div className="form-grid">
              <TextField
                id="person-first-name"
                label="Nombre"
                value={values.firstName}
                onChange={(value) => changeField('firstName', value)}
                error={errors.firstName}
                required
                disabled={saving || readOnly}
              />
              <TextField
                id="person-last-name"
                label="Apellido"
                value={values.lastName}
                onChange={(value) => changeField('lastName', value)}
                error={errors.lastName}
                required
                disabled={saving || readOnly}
              />
              <TextField
                id="person-display-name"
                label="Nombre visible"
                value={values.displayName}
                onChange={(value) => changeField('displayName', value)}
                hint={displayNameHint}
                disabled={saving || readOnly}
              />
              <TextField
                id="person-role"
                label="Rol"
                value={values.role}
                onChange={(value) => changeField('role', value)}
                hint="Por ejemplo: Predicadora, Pastor, Líder de jóvenes."
                disabled={saving || readOnly}
              />
            </div>
          </section>

          <section className="form-section" aria-labelledby="person-photo">
            <div className="form-section__head">
              <h2 className="form-section__title" id="person-photo">
                Foto
              </h2>
              <p className="form-section__hint">
                Retrato público de la persona, tomado de la biblioteca multimedia.
              </p>
            </div>
            <MediaPicker
              id="person-photo"
              label="Foto"
              accept="IMAGE"
              value={values.photoMediaId}
              onChange={(value) => changeField('photoMediaId', value)}
              description="Opcional. Se muestra junto a sus mensajes cuando el sitio la use."
              disabled={saving || readOnly}
            />
          </section>

          <section className="form-section" aria-labelledby="person-visibility">
            <div className="form-section__head">
              <h2 className="form-section__title" id="person-visibility">
                Visibilidad
              </h2>
              <p className="form-section__hint">
                El estado activo indica si la persona está vigente en el
                directorio.
              </p>
            </div>
            <div className="field field--checkbox">
              <input
                id="person-active"
                type="checkbox"
                checked={values.active}
                onChange={(event) =>
                  changeField('active', event.target.checked)
                }
                disabled={saving || readOnly}
              />
              <label htmlFor="person-active">Persona activa</label>
            </div>
            <p className="field__help">
              Desmarcala para retirar a la persona de la selección de contenido
              nuevo sin borrar el registro.
            </p>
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
                : isNew
                  ? 'Crear persona'
                  : 'Guardar cambios'}
            </button>
            <Link className="button button--quiet" to="/contenido/personas">
              Volver al listado
            </Link>
          </div>
        ) : null}
      </form>
    </section>
  );
}
