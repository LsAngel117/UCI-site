/**
 * Person / preacher API calls for the admin panel (S4).
 *
 * The people endpoints live in the sermon taxonomy API and reuse the
 * `sermons.*` permission vocabulary (there is no `people.*`). The taxonomy API
 * exposes list, create and update only — there is deliberately no delete — so
 * this relay declares exactly those three operations.
 */
import type {
  CreatePersonInput,
  ListResponse,
  PersonDto,
  PersonListQuery,
  UpdatePersonInput,
} from '@shared/cms';
import { apiRequest, apiRequestList } from './api';
import { buildQuery } from './query';

/** The taxonomy API caps collection pages at the documented maximum. */
const PERSON_FETCH_LIMIT = 100;

function idPath(id: string): string {
  return encodeURIComponent(id);
}

export function listPeople(
  query: PersonListQuery = {},
  signal?: AbortSignal,
): Promise<ListResponse<PersonDto>> {
  return apiRequestList<PersonDto>(
    `/admin/people${buildQuery({ ...query })}`,
    { signal },
  );
}

export function createPerson(input: CreatePersonInput): Promise<PersonDto> {
  return apiRequest<PersonDto>('/admin/people', {
    method: 'POST',
    body: input,
  });
}

export function updatePerson(
  id: string,
  input: UpdatePersonInput,
): Promise<PersonDto> {
  return apiRequest<PersonDto>(`/admin/people/${idPath(id)}`, {
    method: 'PATCH',
    body: input,
  });
}

/**
 * Resolve one person for the editor.
 *
 * The taxonomy API has no single-person `GET /:id`, so this pages through the
 * list (bounded by the server's page count) and returns the matching row, or
 * `null` when the id does not exist. The list endpoint requires
 * `sermons.read`, which the server resolves before the editor can save.
 */
export async function findPerson(
  id: string,
  signal?: AbortSignal,
): Promise<PersonDto | null> {
  for (let page = 1; ; page += 1) {
    const result = await listPeople(
      { page, limit: PERSON_FETCH_LIMIT },
      signal,
    );
    const found = result.data.find((person) => person.id === id);
    if (found) return found;
    if (page >= result.meta.totalPages) return null;
  }
}
