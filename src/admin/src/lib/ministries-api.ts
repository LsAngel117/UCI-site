/**
 * Ministry API calls for the admin panel (S3).
 *
 * Mirrors the `ministries.*` permission vocabulary and the server endpoints:
 * list/get/create/update plus the explicit publish/schedule/archive actions.
 */
import type {
  CreateMinistryInput,
  ListResponse,
  MinistryAdminDto,
  MinistryListQuery,
  UpdateMinistryInput,
} from '@shared/cms';
import { apiRequest, apiRequestList } from './api';
import { buildQuery } from './query';

function idPath(id: string): string {
  return encodeURIComponent(id);
}

export function listMinistries(
  query: MinistryListQuery = {},
  signal?: AbortSignal,
): Promise<ListResponse<MinistryAdminDto>> {
  return apiRequestList<MinistryAdminDto>(
    `/admin/ministries${buildQuery({ ...query })}`,
    { signal },
  );
}

export function getMinistry(
  id: string,
  signal?: AbortSignal,
): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>(`/admin/ministries/${idPath(id)}`, {
    signal,
  });
}

export function createMinistry(
  input: CreateMinistryInput,
): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>('/admin/ministries', {
    method: 'POST',
    body: input,
  });
}

export function updateMinistry(
  id: string,
  input: UpdateMinistryInput,
): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>(`/admin/ministries/${idPath(id)}`, {
    method: 'PATCH',
    body: input,
  });
}

export function publishMinistry(id: string): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>(
    `/admin/ministries/${idPath(id)}/publish`,
    { method: 'POST' },
  );
}

export function scheduleMinistry(
  id: string,
  publishAt: string,
): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>(
    `/admin/ministries/${idPath(id)}/schedule`,
    { method: 'POST', body: { publishAt } },
  );
}

export function archiveMinistry(id: string): Promise<MinistryAdminDto> {
  return apiRequest<MinistryAdminDto>(
    `/admin/ministries/${idPath(id)}/archive`,
    { method: 'POST' },
  );
}
