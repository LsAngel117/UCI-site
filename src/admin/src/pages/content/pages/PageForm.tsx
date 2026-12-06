/**
 * Page editor form (docs/09 §22–§27, docs/05 §20).
 *
 * The form is a set of sections, not a wizard: every field is visible and
 * reachable with the keyboard, errors are tied to their input, and the cover
 * field stores an asset id. Saving is the page's responsibility; this component
 * only renders values and reports edits.
 */
import type { PageFormErrors, PageFormValues } from '../../../lib/pages-form';
import { normalizePageSlug } from '../../../lib/pages-form';
import { validatePageBlocks } from '../../../lib/pages-blocks';
import { MediaPicker } from '../../../components/content/MediaPicker';
import { PageBlocksEditor } from './PageBlocksEditor';

interface PageFormProps {
  values: PageFormValues;
  errors: PageFormErrors;
  disabled: boolean;
  onChange: <K extends keyof PageFormValues>(
    field: K,
    value: PageFormValues[K],
  ) => void;
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  type?: 'text' | 'url';
  placeholder?: string;
  mono?: boolean;
  onBlur?: () => void;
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
  mono,
  onBlur,
}: TextFieldProps) {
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
        className={`field__input${mono ? ' field__input--mono' : ''}`}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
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

function TextAreaField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  rows = 4,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  rows?: number;
  disabled?: boolean;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="field__input field__textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        disabled={disabled}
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

export function PageForm({
  values,
  errors,
  disabled,
  onChange,
}: PageFormProps) {
  return (
    <div className="form-sections">
      <section className="form-section" aria-labelledby="page-basic">
        <div className="form-section__head">
          <h2 className="form-section__title" id="page-basic">
            Información básica
          </h2>
          <p className="form-section__hint">
            Título, dirección pública, extracto y portada de la página.
          </p>
        </div>
        <div className="form-grid">
          <TextField
            id="page-title"
            label="Título"
            value={values.title}
            onChange={(value) => onChange('title', value)}
            error={errors.title}
            required
            disabled={disabled}
          />
          <div className="field">
            <label className="field__label" htmlFor="page-slug">
              Slug
            </label>
            <div className="field__inline">
              <input
                id="page-slug"
                className="field__input field__input--mono"
                type="text"
                value={values.slug}
                onChange={(event) => onChange('slug', event.target.value)}
                onBlur={() => onChange('slug', normalizePageSlug(values.slug))}
                placeholder="quienes-somos"
                disabled={disabled}
                aria-invalid={errors.slug ? true : undefined}
                aria-describedby={
                  errors.slug
                    ? 'page-slug-error'
                    : values.title.trim().length > 0
                      ? 'page-slug-hint'
                      : undefined
                }
              />
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => onChange('slug', normalizePageSlug(values.title))}
                disabled={disabled || values.title.trim().length === 0}
              >
                Generar desde el título
              </button>
            </div>
            <p className="field__help" id="page-slug-hint">
              Se genera solo si lo dejás vacío. Al salir del campo se normaliza a
              minúsculas con guiones.
            </p>
            {errors.slug ? (
              <p className="field__error" id="page-slug-error" role="alert">
                {errors.slug}
              </p>
            ) : null}
          </div>
        </div>

        <TextAreaField
          id="page-excerpt"
          label="Extracto"
          value={values.excerpt}
          onChange={(value) => onChange('excerpt', value)}
          rows={3}
          hint="Resumen que aparece en los listados y en los resultados de búsqueda."
          disabled={disabled}
        />

        <MediaPicker
          id="page-cover"
          label="Imagen principal"
          accept="IMAGE"
          value={values.coverMediaId}
          onChange={(value) => onChange('coverMediaId', value)}
          description="Portada de la página en listados y detalle. Se guarda como id del archivo, no como URL."
          disabled={disabled}
        />
      </section>

      <PageBlocksEditor
        blocks={values.blocks}
        errors={validatePageBlocks(values.blocks)}
        disabled={disabled}
        onChange={(blocks) => onChange('blocks', blocks)}
      />

      <section className="form-section" aria-labelledby="page-seo">
        <div className="form-section__head">
          <h2 className="form-section__title" id="page-seo">
            SEO
          </h2>
          <p className="form-section__hint">
            Si se dejan vacíos, el sitio usa el título, el extracto y la ruta
            canónica de la página.
          </p>
        </div>
        <div className="form-grid">
          <TextField
            id="page-seo-title"
            label="Título SEO"
            value={values.seoTitle}
            onChange={(value) => onChange('seoTitle', value)}
            disabled={disabled}
          />
          <TextField
            id="page-seo-description"
            label="Descripción SEO"
            value={values.seoDescription}
            onChange={(value) => onChange('seoDescription', value)}
            disabled={disabled}
          />
        </div>
        <TextField
          id="page-seo-canonical"
          label="URL canónica"
          type="url"
          value={values.seoCanonicalUrl}
          onChange={(value) => onChange('seoCanonicalUrl', value)}
          error={errors.seoCanonicalUrl}
          placeholder="https://uci.example.org/quienes-somos"
          disabled={disabled}
        />
        <TextField
          id="page-seo-og-image"
          label="Imagen Open Graph (URL)"
          type="url"
          value={values.seoOgImageUrl}
          onChange={(value) => onChange('seoOgImageUrl', value)}
          error={errors.seoOgImageUrl}
          placeholder="https://…"
          disabled={disabled}
        />
      </section>
    </div>
  );
}
