/**
 * Event + event-category API calls for the admin panel (S2, docs/08 §12).
 *
 * Events use the `events.*` permission vocabulary; event categories are
 * event-owned taxonomy and reuse `events.read/create/update` on the server.
 * Every endpoint is declared once here so screens cannot drift from the
 * contract, and payload validation stays on the server.
 */
import type {
  CreateEventCategoryInput,
  CreateEventInput,
  EventAdminDto,
  EventCategoryDto,
  EventCategoryListQuery,
  EventListQuery,
  ListResponse,
  UpdateEventCategoryInput,
  UpdateEventInput,
} from '@shared/cms';
import { apiRequest, apiRequestList } from './api';
import { buildQuery } from './query';

function idPath(id: string): string {
  return encodeURIComponent(id);
}

export function listEvents(
  query: EventListQuery = {},
  signal?: AbortSignal,
): Promise<ListResponse<EventAdminDto>> {
  return apiRequestList<EventAdminDto>(
    `/admin/events${buildQuery({ ...query })}`,
    { signal },
  );
}

export function getEvent(
  id: string,
  signal?: AbortSignal,
): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>(`/admin/events/${idPath(id)}`, { signal });
}

export function createEvent(input: CreateEventInput): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>('/admin/events', {
    method: 'POST',
    body: input,
  });
}

export function updateEvent(
  id: string,
  input: UpdateEventInput,
): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>(`/admin/events/${idPath(id)}`, {
    method: 'PATCH',
    body: input,
  });
}

export function publishEvent(id: string): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>(`/admin/events/${idPath(id)}/publish`, {
    method: 'POST',
  });
}

export function scheduleEvent(
  id: string,
  publishAt: string,
): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>(`/admin/events/${idPath(id)}/schedule`, {
    method: 'POST',
    body: { publishAt },
  });
}

export function archiveEvent(id: string): Promise<EventAdminDto> {
  return apiRequest<EventAdminDto>(`/admin/events/${idPath(id)}/archive`, {
    method: 'POST',
  });
}

export function listEventCategories(
  query: EventCategoryListQuery = {},
  signal?: AbortSignal,
): Promise<ListResponse<EventCategoryDto>> {
  return apiRequestList<EventCategoryDto>(
    `/admin/event-categories${buildQuery({ ...query })}`,
    { signal },
  );
}

export function createEventCategory(
  input: CreateEventCategoryInput,
): Promise<EventCategoryDto> {
  return apiRequest<EventCategoryDto>('/admin/event-categories', {
    method: 'POST',
    body: input,
  });
}

export function updateEventCategory(
  id: string,
  input: UpdateEventCategoryInput,
): Promise<EventCategoryDto> {
  return apiRequest<EventCategoryDto>(
    `/admin/event-categories/${idPath(id)}`,
    { method: 'PATCH', body: input },
  );
}
