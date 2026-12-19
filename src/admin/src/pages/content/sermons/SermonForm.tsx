/**
 * Sermon editor form (docs/09 §22–§27, §30).
 *
 * The form is a set of sections, not a wizard: every field is visible and
 * reachable with the keyboard, errors are tied to their input, and the media
 * fields store asset ids. Saving is the page's responsibility; this component
 * only renders values and reports edits.
 *
 * Layout follows the approved editor mockup: a primary "Información básica"
 * card and a tabbed card for Contenido / Recursos / SEO / Notas. The status,
 * featured image and lifecycle actions live in the editor sidebar.
 */
import type { PersonDto, SermonSeriesDto, TopicDto } from '@shared/cms';
import { useRef, useState, type ReactNode } from 'react';
import type { NavIconName } from '../../../lib/navigation';
import type { SermonFormErrors, SermonFormValues } from '../../../lib/sermons-form';
import { normalizeSlugInput } from '../../../lib/sermons-form';
import { NavIcon } from '../../../components/admin/NavIcon';
import { MediaPicker } from '../../../components/content/MediaPicker';
import { validateSermonBlocks } from '../../../lib/sermon-blocks';
import { SermonBlocksEditor } from './SermonBlocksEditor';

export interface SermonTaxonomy {
  people: PersonDto[];
  series: SermonSeriesDto[];
  topics: TopicDto[];
  loading: boolean;
  error: string | null;
}

export type SermonEditorTab = 'content' | 'resources' | 'seo' | 'notes';

interface SermonFormProps {
  values: SermonFormValues;
  errors: SermonFormErrors;
  taxonomy: SermonTaxonomy;
  disabled: boolean;
  activeTab: SermonEditorTab;
  onTabChange: (tab: SermonEditorTab) => void;
  onChange: <K extends keyof SermonFormValues>(
    field: K,
    value: SermonFormValues[K],
  ) => void;
  onRetryTaxonomy?: () => void;
  /** Create (or reuse) a topic by free name and select it. */
  onCreateTopic?: (name: string) => Promise<void>;
  creatingTopic?: boolean;
  topicCreateError?: string | null;
}

const TABS: ReadonlyArray<{
  id: SermonEditorTab;
  label: string;
  icon: NavIconName;
}> = [
  { id: 'content', label: 'Contenido', icon: 'file-text' },
  { id: 'resources', label: 'Recursos', icon: 'image' },
  { id: 'seo', label: 'SEO', icon: 'link' },
  { id: 'notes', label: 'Notas', icon: 'edit' },
];

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  type?: 'text' | 'url' | 'date' | 'number' | 'search';
  placeholder?: string;
  mono?: boolean;
  icon?: NavIconName;
  className?: string;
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
  icon,
  className,
  onBlur,
}: TextFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? <span className="field__required"> *</span> : null}
      </label>
      <div className={`field-control${icon ? ' field-control--icon' : ''}`}>
        {icon ? <NavIcon name={icon} className="field-control__icon" /> : null}
        <input
          id={id}
          className={`field__input${mono ? ' field__input--mono' : ''}${
            icon ? ' field__input--with-icon' : ''
          }`}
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
      </div>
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

function DateField({
  id,
  label,
  value,
  onChange,
  error,
  disabled,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const errorId = error ? `${id}-error` : undefined;

  function openPicker() {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
      } catch {
        input.focus();
      }
    } else {
      input.focus();
    }
  }

  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field-control field-control--icon field-control--date">
        <button
          type="button"
          className="field-control__icon-button"
          onClick={openPicker}
          disabled={disabled}
          aria-label="Abrir selector de fecha"
          title="Abrir selector de fecha"
        >
          <NavIcon name="calendar" className="field-control__icon" />
        </button>
        <input
          ref={inputRef}
          id={id}
          className="field__input field__input--with-icon sermon-date-native"
          type="date"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
        />
      </div>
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
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  rows?: number;
  disabled?: boolean;
  className?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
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

function SelectField({
  id,
  label,
  value,
  onChange,
  disabled,
  icon,
  hint,
  error,
  footer,
  className,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  icon?: NavIconName;
  hint?: string;
  error?: string | null;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className={`field-control field-control--select${icon ? ' field-control--icon' : ''}`}>
        {icon ? <NavIcon name={icon} className="field-control__icon" /> : null}
        <select
          id={id}
          className={`field__input${icon ? ' field__input--with-icon' : ''}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
        >
          {children}
        </select>
        <NavIcon name="chevron-down" className="field-control__chevron" />
      </div>
      {hint ? <p className="field__help">{hint}</p> : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
      {footer}
    </div>
  );
}

export function SermonForm({
  values,
  errors,
  taxonomy,
  disabled,
  activeTab,
  onTabChange,
  onChange,
  onRetryTaxonomy,
  onCreateTopic,
  creatingTopic = false,
  topicCreateError = null,
}: SermonFormProps) {
  const [newTopicName, setNewTopicName] = useState('');
  const [topicLocalError, setTopicLocalError] = useState<string | null>(null);

  async function submitNewTopic(): Promise<void> {
    const name = newTopicName.trim();
    if (name.length === 0) {
      setTopicLocalError('Escribí el nombre del tema.');
      return;
    }
    if (!onCreateTopic) return;
    setTopicLocalError(null);
    await onCreateTopic(name);
    setNewTopicName('');
  }

  const selectedPreacherExists = taxonomy.people.some(
    (person) => person.id === values.preacherId,
  );

  const descriptionText = values.description.trim();
  const paragraphCount = descriptionText
    ? descriptionText.split(/\n\s*\n/).filter((part) => part.trim().length > 0).length
    : 0;
  const wordCount = descriptionText
    ? descriptionText.split(/\s+/).filter(Boolean).length
    : 0;

  const selectedTopics = values.topicIds.map((id) => ({
    id,
    name: taxonomy.topics.find((topic) => topic.id === id)?.name ?? 'Tema seleccionado',
  }));
  const availableTopics = taxonomy.topics.filter(
    (topic) => !values.topicIds.includes(topic.id),
  );

  return (
    <div className="sermon-form-stack">
      <section className="sermon-card" aria-labelledby="sermon-basic">
        <div className="sermon-card__head sermon-card__head--accent">
          <h2 className="sermon-card__title" id="sermon-basic">
            Información básica
          </h2>
        </div>

        <div className="sermon-basic-grid sermon-basic-grid--main">
          <TextField
            id="sermon-title"
            label="Título"
            value={values.title}
            onChange={(value) => onChange('title', value)}
            error={errors.title}
            required
            disabled={disabled}
            className="field--span-6"
          />

          <TextField
            id="sermon-subtitle"
            label="Subtítulo"
            value={values.subtitle}
            onChange={(value) => onChange('subtitle', value)}
            error={errors.subtitle}
            disabled={disabled}
            className="field--span-6"
            placeholder="Opcional"
            hint="Opcional. Se muestra debajo del título en el sitio público."
          />

          <div className="field field--span-6">
            <label className="field__label" htmlFor="sermon-slug">
              Slug
            </label>
            <div className="sermon-slug-control">
              <div className="field-control">
                <input
                  id="sermon-slug"
                  className="field__input field__input--mono"
                  type="text"
                  value={values.slug}
                  onChange={(event) => onChange('slug', event.target.value)}
                  onBlur={() => onChange('slug', normalizeSlugInput(values.slug))}
                  placeholder="obediencia-y-fe"
                  disabled={disabled}
                  aria-invalid={errors.slug ? true : undefined}
                  aria-describedby={
                    errors.slug ? 'sermon-slug-error' : 'sermon-slug-url'
                  }
                />
              </div>
              <button
                type="button"
                className="sermon-slug-control__button"
                onClick={() => onChange('slug', normalizeSlugInput(values.title))}
                disabled={disabled || values.title.trim().length === 0}
                title="Generar desde el título"
                aria-label="Generar slug desde el título"
              >
                <NavIcon name="link" />
              </button>
            </div>
            <p className="field__help" id="sermon-slug-url">
              URL: /sermones/{values.slug.trim() || 'slug-del-sermon'}
            </p>
            {errors.slug ? (
              <p className="field__error" id="sermon-slug-error" role="alert">
                {errors.slug}
              </p>
            ) : null}
          </div>

          <SelectField
            id="sermon-preacher"
            label="Predicador"
            value={values.preacherId}
            onChange={(value) => onChange('preacherId', value)}
            disabled={disabled || taxonomy.loading}
            icon="user"
            className="field--span-5"
            hint={taxonomy.loading ? 'Cargando predicadores…' : undefined}
            footer={
              taxonomy.error ? (
                <p className="field__error" role="alert">
                  {taxonomy.error}{' '}
                  {onRetryTaxonomy ? (
                    <button
                      type="button"
                      className="link-button"
                      onClick={onRetryTaxonomy}
                    >
                      Reintentar
                    </button>
                  ) : null}
                </p>
              ) : undefined
            }
          >
            <option value="">Sin predicador vinculado</option>
            {!selectedPreacherExists && values.preacherId ? (
              <option value={values.preacherId}>
                Predicador actual (no está en la lista)
              </option>
            ) : null}
            {taxonomy.people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
                {person.active ? '' : ' (inactivo)'}
              </option>
            ))}
          </SelectField>

          <DateField
            id="sermon-date"
            label="Fecha del sermón"
            value={values.sermonDate}
            onChange={(value) => onChange('sermonDate', value)}
            error={errors.sermonDate}
            disabled={disabled}
            className="field--span-4"
          />

          <TextField
            id="sermon-duration"
            label="Duración (minutos)"
            type="number"
            value={values.durationMinutes}
            onChange={(value) => onChange('durationMinutes', value)}
            error={errors.durationMinutes}
            icon="clock"
            disabled={disabled}
            placeholder="45"
            className="field--span-3"
          />

          <SelectField
            id="sermon-series"
            label="Serie"
            value={values.seriesId}
            onChange={(value) => onChange('seriesId', value)}
            disabled={disabled || taxonomy.loading}
            icon="tag"
            className="field--span-6"
          >
            <option value="">Sin serie</option>
            {taxonomy.series.map((series) => (
              <option key={series.id} value={series.id}>
                {series.name}
              </option>
            ))}
          </SelectField>

          <TextField
            id="sermon-preacher-name"
            label="Predicador (texto libre)"
            value={values.preacherName}
            onChange={(value) => onChange('preacherName', value)}
            hint="Se conserva para sermones antiguos sin persona vinculada."
            disabled={disabled}
            className="field--span-6"
          />

          <div className="field field--full">
            <label className="field__label" htmlFor="sermon-description">
              Descripción / Resumen
            </label>
            <div className="sermon-description-editor">
              <textarea
                id="sermon-description"
                className="sermon-description-editor__input"
                value={values.description}
                onChange={(event) => onChange('description', event.target.value)}
                rows={4}
                disabled={disabled}
                placeholder="Escribí un resumen del mensaje…"
              />
              <div className="sermon-description-editor__footer">
                <span>Párrafos: {paragraphCount}</span>
                <span>{wordCount} palabras</span>
              </div>
            </div>
            {errors.description ? (
              <p className="field__error" role="alert">
                {errors.description}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section
        className="sermon-card sermon-tabs-card"
        id="sermon-editor-tabs"
        aria-label="Secciones del sermón"
      >
        <div className="sermon-tabs" role="tablist" aria-label="Secciones del sermón">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`sermon-tab-button-${tab.id}`}
              className="sermon-tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`sermon-tab-${tab.id}`}
              onClick={() => onTabChange(tab.id)}
            >
              <NavIcon name={tab.icon} className="sermon-tab__icon" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div
          className="sermon-tabpanel"
          role="tabpanel"
          id="sermon-tab-content"
          aria-labelledby="sermon-tab-button-content"
          hidden={activeTab !== 'content'}
        >
          <SermonBlocksEditor
            blocks={values.blocks}
            errors={validateSermonBlocks(values.blocks)}
            disabled={disabled}
            onChange={(blocks) => onChange('blocks', blocks)}
          />

          <div className="sermon-tab-section">
            <h3 className="sermon-tab-section__title">Escritura</h3>
            <div className="sermon-basic-grid">
              <TextField
                id="sermon-scripture-reference"
                label="Referencia"
                value={values.scriptureReference}
                onChange={(value) => onChange('scriptureReference', value)}
                placeholder="Juan 14:15"
                disabled={disabled}
              />
            </div>
            <TextAreaField
              id="sermon-scripture-text"
              label="Texto de la escritura"
              value={values.scriptureText}
              onChange={(value) => onChange('scriptureText', value)}
              rows={4}
              disabled={disabled}
            />
          </div>

          <div className="sermon-tab-section">
            <h3 className="sermon-tab-section__title">Temas</h3>
            <div className="sermon-topics-row">
              <SelectField
                id="sermon-topics-select"
                label="Tema existente"
                value=""
                onChange={(selectedId) => {
                  if (!selectedId) return;
                  onChange('topicIds', [...values.topicIds, selectedId]);
                }}
                disabled={
                  disabled ||
                  taxonomy.loading ||
                  Boolean(taxonomy.error) ||
                  availableTopics.length === 0
                }
                error={
                  taxonomy.error
                    ? 'No pudimos cargar los temas. Los temas ya guardados no se modifican hasta que elijas otros.'
                    : undefined
                }
                hint={
                  taxonomy.loading
                    ? 'Cargando temas…'
                    : !taxonomy.error && taxonomy.topics.length === 0
                      ? 'Todavía no hay temas creados. Agregá el primero al lado y quedará seleccionado.'
                      : undefined
                }
              >
                <option value="">
                  {taxonomy.loading
                    ? 'Cargando…'
                    : availableTopics.length > 0
                      ? 'Seleccionar un tema…'
                      : 'Sin temas disponibles'}
                </option>
                {availableTopics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </SelectField>

              {onCreateTopic ? (
                <div className="field sermon-topics-add">
                  <label className="field__label" htmlFor="sermon-topic-new">
                    Agregar tema
                  </label>
                  <div className="field__inline">
                    <input
                      id="sermon-topic-new"
                      className="field__input"
                      type="text"
                      value={newTopicName}
                      onChange={(event) => setNewTopicName(event.target.value)}
                      placeholder="Ej. Fe, Oración, Familia"
                      disabled={disabled || creatingTopic}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void submitNewTopic();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => void submitNewTopic()}
                      disabled={
                        disabled ||
                        creatingTopic ||
                        newTopicName.trim().length === 0
                      }
                    >
                      {creatingTopic ? 'Agregando…' : 'Agregar y seleccionar'}
                    </button>
                  </div>
                  {topicLocalError || topicCreateError ? (
                    <p className="field__error" role="alert">
                      {topicLocalError ?? topicCreateError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {selectedTopics.length > 0 ? (
              <ul className="sermon-topic-chips" aria-label="Temas seleccionados">
                {selectedTopics.map((topic) => (
                  <li key={topic.id} className="sermon-topic-chip">
                    <span>{topic.name}</span>
                    <button
                      type="button"
                      className="sermon-topic-chip__button"
                      onClick={() =>
                        onChange(
                          'topicIds',
                          values.topicIds.filter((id) => id !== topic.id),
                        )
                      }
                      disabled={disabled}
                      aria-label={`Quitar tema ${topic.name}`}
                    >
                      <NavIcon name="x" className="sermon-topic-chip__icon" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="field__help">Sin temas seleccionados.</p>
            )}
          </div>
        </div>

        <div
          className="sermon-tabpanel"
          role="tabpanel"
          id="sermon-tab-resources"
          aria-labelledby="sermon-tab-button-resources"
          hidden={activeTab !== 'resources'}
        >
          <div className="sermon-tab-section">
            <h3 className="sermon-tab-section__title">Video y audio</h3>
            <div className="sermon-basic-grid">
              <TextField
                id="sermon-video-provider"
                label="Proveedor de video"
                value={values.videoProvider}
                onChange={(value) => onChange('videoProvider', value)}
                placeholder="YOUTUBE"
                hint="Por ejemplo YOUTUBE. El video no se sube al servidor."
                disabled={disabled}
              />
              <TextField
                id="sermon-video-external-id"
                label="ID externo del video"
                value={values.videoExternalId}
                onChange={(value) => onChange('videoExternalId', value)}
                mono
                placeholder="abc123DEF45"
                disabled={disabled}
              />
            </div>
            <TextField
              id="sermon-video-url"
              label="URL del video"
              type="url"
              value={values.videoUrl}
              onChange={(value) => onChange('videoUrl', value)}
              error={errors.videoUrl}
              placeholder="https://www.youtube.com/watch?v=…"
              disabled={disabled}
            />
            <TextField
              id="sermon-audio-url"
              label="URL del audio"
              type="url"
              value={values.audioUrl}
              onChange={(value) => onChange('audioUrl', value)}
              error={errors.audioUrl}
              placeholder="https://…"
              disabled={disabled}
            />
          </div>
        </div>

        <div
          className="sermon-tabpanel"
          role="tabpanel"
          id="sermon-tab-seo"
          aria-labelledby="sermon-tab-button-seo"
          hidden={activeTab !== 'seo'}
        >
          <div className="sermon-tab-section">
            <h3 className="sermon-tab-section__title">SEO</h3>
            <p className="field__help">
              Si se dejan vacíos, el sitio usa el título, la descripción y la
              ruta canónica del sermón.
            </p>
            <div className="sermon-basic-grid">
              <TextField
                id="sermon-seo-title"
                label="Título SEO"
                value={values.seoTitle}
                onChange={(value) => onChange('seoTitle', value)}
                disabled={disabled}
              />
              <TextField
                id="sermon-seo-description"
                label="Descripción SEO"
                value={values.seoDescription}
                onChange={(value) => onChange('seoDescription', value)}
                disabled={disabled}
              />
            </div>
            <TextField
              id="sermon-seo-canonical"
              label="URL canónica"
              type="url"
              value={values.seoCanonicalUrl}
              onChange={(value) => onChange('seoCanonicalUrl', value)}
              error={errors.seoCanonicalUrl}
              placeholder="https://uci.example.org/sermones/…"
              disabled={disabled}
            />
            <TextField
              id="sermon-seo-og-image"
              label="Imagen Open Graph (URL)"
              type="url"
              value={values.seoOgImageUrl}
              onChange={(value) => onChange('seoOgImageUrl', value)}
              error={errors.seoOgImageUrl}
              placeholder="https://…"
              disabled={disabled}
            />
          </div>
        </div>

        <div
          className="sermon-tabpanel"
          role="tabpanel"
          id="sermon-tab-notes"
          aria-labelledby="sermon-tab-button-notes"
          hidden={activeTab !== 'notes'}
        >
          <div className="sermon-tab-section">
            <h3 className="sermon-tab-section__title">Notas del sermón</h3>
            <TextAreaField
              id="sermon-notes-content"
              label="Notas del sermón"
              value={values.notesContent}
              onChange={(value) => onChange('notesContent', value)}
              rows={8}
              hint="Texto plano. El editor enriquecido es una fase posterior."
              disabled={disabled}
            />
            <MediaPicker
              id="sermon-notes-media"
              label="Archivo de notas"
              accept="IMAGE"
              value={values.notesMediaId}
              onChange={(value) => onChange('notesMediaId', value)}
              description="Imagen JPG o PNG con las notas del sermón."
              disabled={disabled}
              uploadMetadata={{
                folder: 'sermons',
                title: `${values.title.trim() || 'Sermón'} | Notas`,
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
