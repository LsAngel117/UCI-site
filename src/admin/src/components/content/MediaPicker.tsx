/**
 * Reusable media picker (Phase 10C, docs/09 §50, docs/12 §14).
 *
 * It opens the real media library with search, folder filtering and pagination,
 * stores the canonical asset id — never a URL — so an asset can be replaced
 * without rewriting content, and can upload a new file directly with preset
 * editorial metadata (folder + naming) when the host screen provides it.
 * Operators without `media.read` can still paste an id; the server validates
 * that the referenced asset exists.
 */
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import type { MediaDto, MediaType, UploadMetadataInput } from '@shared/media';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { describeError } from '../../lib/errors';
import {
  describeMediaError,
  formatBytes,
  formatDimensions,
  MEDIA_UPLOAD_MAX_BYTES,
  mediaDisplayName,
  mediaPreviewUrl,
  mediaTypeLabel,
  mediaTypeMismatchMessage,
  validateUploadFile,
} from '../../lib/media';
import { getMedia, uploadMedia } from '../../lib/media-api';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { NavIcon } from '../admin/NavIcon';
import { Dialog } from '../content/Dialog';
import { MediaLibraryBrowser } from '../media/MediaLibraryBrowser';

interface MediaPickerProps {
  id: string;
  label: string;
  description?: string;
  accept: MediaType;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Card presentation with an image preview (cover picker in the editor). */
  variant?: 'default' | 'cover';
  /**
   * Metadata applied when uploading directly from this picker. When omitted,
   * the direct upload button is not shown (other screens keep their flow).
   */
  uploadMetadata?: UploadMetadataInput;
}

export function MediaPicker({
  id,
  label,
  description,
  accept,
  value,
  onChange,
  disabled = false,
  variant = 'default',
  uploadMetadata,
}: MediaPickerProps) {
  const { hasPermission } = useAuth();
  const canBrowse = hasPermission('media.read');
  const canUpload = hasPermission('media.upload') && Boolean(uploadMetadata);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<MediaDto | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [viewOpen, setViewOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const debouncedValue = useDebouncedValue(value, 300);

  // Resolve the current id so the field can show the stored asset even when the
  // value came from an existing record instead of a fresh picker selection.
  useEffect(() => {
    if (!debouncedValue) {
      setSelected(null);
      setLookupError(null);
      return;
    }
    if (!canBrowse) return;
    const controller = new AbortController();

    getMedia(debouncedValue, controller.signal)
      .then((asset) => {
        if (controller.signal.aborted) return;
        // The library is filtered by `accept`, but a manually typed id can
        // still point at another type and the server only checks existence.
        const mismatch = mediaTypeMismatchMessage(asset.type, accept);
        setSelected(mismatch ? null : asset);
        setLookupError(mismatch);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setSelected(null);
        // A missing id is normal for a typo in manual mode; only surface other
        // failures (permission/session/network) as an error.
        setLookupError(
          reason instanceof ApiError && reason.status === 404
            ? null
            : describeError(reason),
        );
      });

    return () => controller.abort();
  }, [accept, canBrowse, debouncedValue]);

  function choose(asset: MediaDto) {
    onChange(asset.id);
    setSelected(asset);
    setOpen(false);
  }

  /** Enter in these fields must not implicitly submit the host form. */
  function preventEnterSubmit(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') event.preventDefault();
  }

  async function uploadFile(file: File | null) {
    if (!file || uploading || !uploadMetadata || !canUpload) return;
    setUploadError(null);

    const validation = validateUploadFile(file, MEDIA_UPLOAD_MAX_BYTES);
    if (!validation.ok) {
      setUploadError(validation.message ?? 'El archivo no es válido.');
      return;
    }
    if (accept === 'IMAGE' && !file.type.startsWith('image/')) {
      setUploadError('Elegí una imagen JPG, PNG, WebP o GIF.');
      return;
    }
    if (accept === 'DOCUMENT' && file.type !== 'application/pdf') {
      setUploadError('Elegí un documento PDF.');
      return;
    }

    setUploading(true);
    setUploadPercent(0);
    try {
      const media = await uploadMedia(file, uploadMetadata, {
        onProgress: (progress) => setUploadPercent(progress.percent),
        onProcessing: () => setUploadPercent(100),
      });
      setSelected(media);
      onChange(media.id);
    } catch (reason) {
      setUploadError(describeMediaError(reason, MEDIA_UPLOAD_MAX_BYTES));
    } finally {
      setUploading(false);
      setUploadPercent(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    void uploadFile(file);
  }

  const currentSelected = selected && selected.id === value ? selected : null;
  const previewUrl = currentSelected ? mediaPreviewUrl(currentSelected) : null;
  const fullUrl = currentSelected
    ? currentSelected.type === 'IMAGE'
      ? currentSelected.url
      : previewUrl
    : null;
  const selectedMeta = currentSelected ? (
    <span className="media-picker__meta">
      {mediaTypeLabel(currentSelected.type)} · {formatBytes(currentSelected.size)}
      {currentSelected.width && currentSelected.height
        ? ` · ${formatDimensions(currentSelected.width, currentSelected.height)}`
        : ''}
    </span>
  ) : null;

  const uploadAccept =
    accept === 'IMAGE'
      ? 'image/jpeg,image/png,image/webp,image/gif'
      : 'application/pdf';

  const uploadButton = canUpload ? (
    <button
      type="button"
      className="button button--quiet button--small"
      onClick={() => fileInputRef.current?.click()}
      disabled={disabled || uploading}
    >
      <NavIcon name="upload" className="media-picker__action-icon" />
      {uploading
        ? uploadPercent >= 100
          ? 'Procesando…'
          : `Subiendo… ${uploadPercent}%`
        : accept === 'IMAGE'
          ? 'Subir imagen'
          : 'Subir archivo'}
    </button>
  ) : null;

  const uploadInput = canUpload ? (
    <input
      ref={fileInputRef}
      className="sr-only"
      type="file"
      accept={uploadAccept}
      onChange={handleFileChange}
      disabled={disabled || uploading}
      tabIndex={-1}
      aria-hidden="true"
    />
  ) : null;

  const pickerDialog = (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      wide
      title={accept === 'IMAGE' ? 'Elegir imagen' : 'Elegir documento'}
      description="La selección guarda el id del archivo; no copia el archivo."
    >
      <MediaLibraryBrowser
        active={open}
        accept={accept}
        selectedId={value}
        onSelect={choose}
        selectLabel="Seleccionar"
      />
    </Dialog>
  );

  const viewerDialog =
    currentSelected && fullUrl ? (
      <Dialog
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        wide
        title={mediaDisplayName(currentSelected)}
        description={currentSelected.alt?.trim() || 'Vista previa ampliada'}
        footer={
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setViewOpen(false)}
          >
            Cerrar
          </button>
        }
      >
        <div className="media-viewer">
          <img
            className="media-viewer__image"
            src={fullUrl}
            alt={currentSelected.alt?.trim() || mediaDisplayName(currentSelected)}
          />
        </div>
      </Dialog>
    ) : null;

  if (variant === 'cover') {
    return (
      <div className="field media-cover-picker">
        <label className="field__label sr-only" htmlFor={id}>
          {label}
        </label>
        {uploadInput}
        {currentSelected && previewUrl ? (
          <button
            type="button"
            className="media-cover-picker__preview media-cover-picker__preview--button"
            onClick={() => setViewOpen(true)}
            aria-label={`Ver imagen ampliada de ${mediaDisplayName(currentSelected)}`}
          >
            <img
              className="media-cover-picker__image"
              src={previewUrl}
              alt={currentSelected.alt?.trim() || mediaDisplayName(currentSelected)}
            />
            <span className="media-cover-picker__zoom" aria-hidden="true">
              <NavIcon name="eye" />
            </span>
          </button>
        ) : (
          <div className="media-cover-picker__preview">
            <div className="media-cover-picker__placeholder" aria-hidden="true">
              <NavIcon name="image" className="media-cover-picker__placeholder-icon" />
              <span>Sin imagen seleccionada</span>
            </div>
          </div>
        )}
        <div className="media-cover-picker__actions">
          {canBrowse ? (
            <button
              type="button"
              className="button button--quiet button--small"
              onClick={() => setOpen(true)}
              disabled={disabled || uploading}
            >
              {value ? 'Cambiar imagen' : 'Elegir imagen'}
            </button>
          ) : null}
          {uploadButton}
          {value ? (
            <button
              type="button"
              className="button button--quiet button--small"
              onClick={() => onChange('')}
              disabled={disabled || uploading}
            >
              Quitar
            </button>
          ) : null}
        </div>
        {description ? (
          <p className="field__help media-cover-picker__hint" id={`${id}-help`}>
            {description}
          </p>
        ) : null}
        {uploadError ? (
          <p className="field__error" role="alert">
            {uploadError}
          </p>
        ) : null}
        {lookupError ? (
          <p className="field__error" role="alert">
            {lookupError}
          </p>
        ) : null}
        <details className="media-cover-picker__manual">
          <summary>Usar ID manual</summary>
          <input
            id={id}
            className="field__input field__input--mono"
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={preventEnterSubmit}
            placeholder="ID del archivo multimedia"
            disabled={disabled || uploading}
          />
          {!canBrowse ? (
            <p className="field__help">
              Tu rol no incluye <code>media.read</code>, así que podés ingresar
              el ID del archivo si lo conocés. El servidor validará que exista.
            </p>
          ) : null}
        </details>
        {pickerDialog}
        {viewerDialog}
      </div>
    );
  }

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {uploadInput}
      <div className="media-picker">
        <input
          id={id}
          className="field__input field__input--mono"
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={preventEnterSubmit}
          placeholder="ID del archivo multimedia"
          disabled={disabled || uploading}
          aria-describedby={description ? `${id}-help` : undefined}
        />
        {canBrowse ? (
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={() => setOpen(true)}
            disabled={disabled || uploading}
          >
            Elegir de la biblioteca
          </button>
        ) : null}
        {uploadButton}
        {value ? (
          <button
            type="button"
            className="button button--quiet button--small"
            onClick={() => onChange('')}
            disabled={disabled || uploading}
          >
            Quitar
          </button>
        ) : null}
      </div>
      {currentSelected && previewUrl ? (
        <button
          type="button"
          className="media-picker__preview"
          onClick={() => setViewOpen(true)}
          aria-label={`Ver imagen ampliada de ${mediaDisplayName(currentSelected)}`}
        >
          <img
            className="media-picker__preview-image"
            src={previewUrl}
            alt={currentSelected.alt?.trim() || mediaDisplayName(currentSelected)}
          />
          <span className="media-picker__preview-cta">
            <NavIcon name="eye" className="media-picker__action-icon" />
            Ver imagen
          </span>
        </button>
      ) : null}
      {description ? (
        <p className="field__help" id={`${id}-help`}>
          {description}
        </p>
      ) : null}
      {currentSelected ? (
        <p className="media-picker__selected">
          <span className="media-picker__name">
            {mediaDisplayName(currentSelected)}
          </span>
          {selectedMeta}
        </p>
      ) : null}
      {uploadError ? (
        <p className="field__error" role="alert">
          {uploadError}
        </p>
      ) : null}
      {lookupError ? (
        <p className="field__error" role="alert">
          {lookupError}
        </p>
      ) : null}
      {!canBrowse ? (
        <p className="field__help">
          Tu rol no incluye <code>media.read</code>, así que podés ingresar el ID
          del archivo si lo conocés. El servidor validará que exista.
        </p>
      ) : null}

      {pickerDialog}
      {viewerDialog}
    </div>
  );
}
