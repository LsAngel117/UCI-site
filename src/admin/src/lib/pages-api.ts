/**
 * Page API calls for the admin panel (docs/08 §10.3–10.7).
 *
 * The relay is intentionally thin: every endpoint is declared once here with
 * its shared DTO type, so the list, editor and preview screens cannot drift
 * from the contract. Payload validation and authorization stay on the server.
 */
import type {
  CreatePageInput,
  ListResponse,
  PageAdminDto,
  PageListQuery,
  PageRevisionDto,
  UpdatePageInput,
} from '@shared/cms';
import { apiRequest, apiRequestList } from './api';
import { buildQuery } from './query';

function idPath(id: string): string {
  return encodeURIComponent(id);
}

export function listPages(
  query: PageListQuery = {},
  signal?: AbortSignal,
): Promise<ListResponse<PageAdminDto>> {
  return apiRequestList<PageAdminDto>(
    `/admin/pages${buildQuery({ ...query })}`,
    { signal },
  );
}

export function getPage(
  id: string,
  signal?: AbortSignal,
): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(`/admin/pages/${idPath(id)}`, { signal });
}

export function createPage(input: CreatePageInput): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>('/admin/pages', {
    method: 'POST',
    body: input,
  });
}

export function updatePage(
  id: string,
  input: UpdatePageInput,
): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(`/admin/pages/${idPath(id)}`, {
    method: 'PATCH',
    body: input,
  });
}

export function publishPage(id: string): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(`/admin/pages/${idPath(id)}/publish`, {
    method: 'POST',
  });
}

export function archivePage(id: string): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(`/admin/pages/${idPath(id)}/archive`, {
    method: 'POST',
  });
}

export function listPageRevisions(
  id: string,
  signal?: AbortSignal,
): Promise<PageRevisionDto[]> {
  return apiRequest<PageRevisionDto[]>(
    `/admin/pages/${idPath(id)}/revisions`,
    { signal },
  );
}

export function restorePageRevision(
  id: string,
  revisionId: string,
): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(
    `/admin/pages/${idPath(id)}/revisions/${idPath(revisionId)}/restore`,
    { method: 'POST' },
  );
}

export function previewPage(
  id: string,
  signal?: AbortSignal,
): Promise<PageAdminDto> {
  return apiRequest<PageAdminDto>(
    `/admin/pages/${idPath(id)}/preview`,
    { signal },
  );
}
