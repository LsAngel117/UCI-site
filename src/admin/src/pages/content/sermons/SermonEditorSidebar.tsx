/**
 * Sermon editor sidebar (approved mockup): status & publication, featured
 * image, SEO shortcut and lifecycle actions.
 *
 * It preserves the current editing capabilities: the inline schedule control
 * opens the existing schedule dialog, the featured switch edits the same
 * `featured` field, the cover picker stores the media id, and the actions call
 * the existing confirmed lifecycle flows.
 */
import type { SermonAdminDto } from '@shared/cms';
import { formatInstant } from '../../../lib/format';
import type {
  SermonFormValues,
  SermonLifecycleAction,
  SermonPermissions,
} from '../../../lib/sermons-form';
import { NavIcon } from '../../../components/admin/NavIcon';
import { MediaPicker } from '../../../components/content/MediaPicker';
import { StatusBadge } from '../../../components/content/StatusBadge';

interface SermonEditorSidebarProps {
  sermon: SermonAdminDto | null;
  values: SermonFormValues;
  dirty: boolean;
  disabled: boolean;
  lifecycleLocked: boolean;
  actions: SermonLifecycleAction[];
  permissions: SermonPermissions;
  onFeaturedChange: (value: boolean) => void;
  onCoverChange: (value: string) => void;
  onOpenSchedule: () => void;
  onPublish: () => void;
  onArchive: () => void;
  onEditSeo: () => void;
}

export function SermonEditorSidebar({
  sermon,
  values,
  dirty,
  disabled,
  lifecycleLocked,
  actions,
  permissions,
  onFeaturedChange,
  onCoverChange,
  onOpenSchedule,
  onPublish,
  onArchive,
  onEditSeo,
}: SermonEditorSidebarProps) {
  const canSchedule = Boolean(sermon) && actions.includes('schedule') && !lifecycleLocked;
  const scheduleLabel = sermon?.publishAt
    ? formatInstant(sermon.publishAt)
    : 'Seleccionar fecha (opcional)';

  return (
    <aside className="sermon-editor-side" aria-label="Estado y acciones del sermón">
      <section
        className="sermon-side-card sermon-status-card"
        aria-labelledby="sermon-status-title"
      >
        <div className="sermon-side-card__banner">
          <h2 className="sermon-side-card__banner-title" id="sermon-status-title">
            Estado y publicación
          </h2>
        </div>
        <div className="sermon-side-card__body">
          <div className="field">
            <span className="field__label">Estado *</span>
            <div
              className="sermon-status-field"
              title="El estado se cambia desde las acciones de publicación."
            >
              {sermon ? (
                <StatusBadge status={sermon.status} />
              ) : (
                <span className="sermon-status-field__empty">Borrador al guardar</span>
              )}
              <NavIcon name="chevron-down" className="sermon-status-field__chevron" />
            </div>
          </div>

          <div className="field">
            <span className="field__label">Programar publicación</span>
            <button
              type="button"
              className="sermon-date-button"
              onClick={onOpenSchedule}
              disabled={!canSchedule}
              title={
                !sermon
                  ? 'Guardá el borrador para programar una publicación.'
                  : !permissions.publish || !actions.includes('schedule')
                    ? 'La programación no está disponible en este estado.'
                    : lifecycleLocked
                      ? 'Guardá o descartá los cambios locales antes de programar.'
                      : undefined
              }
            >
              <NavIcon name="calendar" className="sermon-date-button__icon" />
              <span>{scheduleLabel}</span>
            </button>
          </div>

          <label className="sermon-featured-toggle" htmlFor="sermon-featured">
            <input
              id="sermon-featured"
              type="checkbox"
              checked={values.featured}
              onChange={(event) => onFeaturedChange(event.target.checked)}
              disabled={disabled}
            />
            <span className="sermon-featured-toggle__track" aria-hidden="true">
              <span className="sermon-featured-toggle__thumb" />
            </span>
            <NavIcon
              name="star"
              className="sermon-featured-toggle__star"
            />
            <span className="sermon-featured-toggle__copy">
              <span className="sermon-featured-toggle__label">
                Destacar este sermón
              </span>
              <span className="sermon-featured-toggle__help">
                Se mostrará en la sección principal.
              </span>
            </span>
          </label>

          {sermon ? (
            <p className="sermon-side-card__hint">
              Versión {sermon.version} · Publicado {formatInstant(sermon.publishedAt)} ·
              Programado {formatInstant(sermon.publishAt)} · Actualizado{' '}
              {formatInstant(sermon.updatedAt)}
            </p>
          ) : null}
        </div>
      </section>

      <section className="sermon-side-card" aria-labelledby="sermon-cover-title">
        <div className="sermon-side-card__body">
          <div className="sermon-side-card__head">
            <NavIcon name="image" className="sermon-side-card__icon" />
            <h2 className="sermon-side-card__title" id="sermon-cover-title">
              Imagen destacada
            </h2>
          </div>
          <MediaPicker
            id="sermon-cover"
            label="Imagen destacada"
            variant="cover"
            accept="IMAGE"
            value={values.coverMediaId}
            onChange={onCoverChange}
            description="Recomendado: 1200 x 630 px."
            disabled={disabled}
            uploadMetadata={{
              folder: 'sermons',
              title: `${values.title.trim() || 'Sermón'} | Portada`,
            }}
          />
        </div>
      </section>

      <section className="sermon-side-card" aria-labelledby="sermon-seo-shortcut-title">
        <div className="sermon-side-card__body">
          <div className="sermon-side-card__head">
            <NavIcon name="search" className="sermon-side-card__icon" />
            <h2 className="sermon-side-card__title" id="sermon-seo-shortcut-title">
              Configuración SEO
            </h2>
          </div>
          <p className="sermon-side-card__hint">
            Optimiza la visibilidad en buscadores.
          </p>
          <div className="sermon-side-card__actions">
            <button
              type="button"
              className="button button--quiet button--small"
              onClick={onEditSeo}
            >
              <NavIcon name="edit" className="sermon-side-button__icon" />
              Editar SEO
            </button>
          </div>
        </div>
      </section>

      <section className="sermon-side-card" aria-labelledby="sermon-actions-title">
        <div className="sermon-side-card__body">
          <div className="sermon-side-card__head">
            <NavIcon
              name="archive"
              className="sermon-side-card__icon sermon-side-card__icon--danger"
            />
            <h2 className="sermon-side-card__title" id="sermon-actions-title">
              Acciones
            </h2>
          </div>

          {!sermon ? (
            <p className="sermon-side-card__hint">
              Guardá el borrador para habilitar las acciones de publicación.
            </p>
          ) : null}

          {sermon && actions.length === 0 ? (
            <p className="sermon-side-card__hint">
              Tu rol no tiene acciones de publicación disponibles en este estado.
            </p>
          ) : null}

          {sermon && actions.length > 0 ? (
            <>
              {dirty ? (
                <p className="sermon-side-card__hint">
                  Tenés cambios sin guardar. Guardá antes de publicar, programar o
                  archivar.
                </p>
              ) : null}
              <div className="sermon-side-actions">
                {actions.includes('publish') ? (
                  <button
                    type="button"
                    className="button button--primary button--small"
                    onClick={onPublish}
                    disabled={lifecycleLocked}
                  >
                    Publicar
                  </button>
                ) : null}
                {actions.includes('schedule') ? (
                  <button
                    type="button"
                    className="button button--quiet button--small"
                    onClick={onOpenSchedule}
                    disabled={lifecycleLocked}
                  >
                    Programar
                  </button>
                ) : null}
                {actions.includes('archive') ? (
                  <button
                    type="button"
                    className="button button--danger button--small"
                    onClick={onArchive}
                    disabled={lifecycleLocked}
                  >
                    Archivar
                  </button>
                ) : null}
              </div>
            </>
          ) : null}

        </div>
      </section>
    </aside>
  );
}
