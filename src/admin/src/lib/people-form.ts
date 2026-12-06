/**
 * Pure person form model (S4, docs/05 §7).
 *
 * People are the public presence of preachers and leaders — not a members
 * database. This module keeps the editor DTO ↔ form translation, the automatic
 * display name and validation out of React so the rules are testable without a
 * DOM. The API remains the final authority.
 */
import type { PermissionName } from '@shared/api';
import type {
  CreatePersonInput,
  PersonDto,
  PersonListQuery,
  UpdatePersonInput,
} from '@shared/cms';

export interface PersonFormValues {
  firstName: string;
  lastName: string;
  displayName: string;
  role: string;
  /** Media asset id used as the person's photo; empty when unset. */
  photoMediaId: string;
  active: boolean;
}

export type PersonFormField = keyof PersonFormValues;
export type PersonFormErrors = Partial<Record<PersonFormField, string>>;

export function emptyPersonForm(): PersonFormValues {
  return {
    firstName: '',
    lastName: '',
    displayName: '',
    role: '',
    photoMediaId: '',
    active: true,
  };
}

export function personToForm(person: PersonDto): PersonFormValues {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    displayName: person.displayName,
    role: person.role ?? '',
    photoMediaId: person.photoMediaId ?? '',
    active: person.active,
  };
}

export function personFormsEqual(
  left: PersonFormValues,
  right: PersonFormValues,
): boolean {
  const keys: PersonFormField[] = [
    'firstName',
    'lastName',
    'displayName',
    'role',
    'photoMediaId',
    'active',
  ];
  return keys.every((key) => left[key] === right[key]);
}

/**
 * The public name the server derives when `displayName` is empty. Mirrors the
 * server's `"firstName lastName"` default (docs/05 §7).
 */
export function composeDisplayName(
  values: Pick<PersonFormValues, 'firstName' | 'lastName'>,
): string {
  return `${values.firstName} ${values.lastName}`.replace(/\s+/g, ' ').trim();
}

/** The name shown/saved: an explicit display name wins over the full name. */
export function effectiveDisplayName(values: PersonFormValues): string {
  const explicit = values.displayName.trim();
  return explicit.length > 0 ? explicit : composeDisplayName(values);
}

function trimOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function validatePersonForm(
  values: PersonFormValues,
): PersonFormErrors {
  const errors: PersonFormErrors = {};
  if (values.firstName.trim().length === 0) {
    errors.firstName = 'El nombre es obligatorio.';
  }
  if (values.lastName.trim().length === 0) {
    errors.lastName = 'El apellido es obligatorio.';
  }
  return errors;
}

export function formToCreatePersonInput(
  values: PersonFormValues,
): CreatePersonInput {
  const displayName = values.displayName.trim();
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    // An omitted display name lets the server build "firstName lastName".
    ...(displayName.length > 0 ? { displayName } : {}),
    role: trimOrNull(values.role),
    photoMediaId: trimOrNull(values.photoMediaId),
    active: values.active,
  };
}

export function formToUpdatePersonInput(
  values: PersonFormValues,
): UpdatePersonInput {
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    // Update has no server-side fallback, so an empty field is re-derived here;
    // that way renaming a person also refreshes an auto-built display name.
    displayName: effectiveDisplayName(values),
    role: trimOrNull(values.role),
    photoMediaId: trimOrNull(values.photoMediaId),
    active: values.active,
  };
}

/** Sort fields the people endpoint accepts (docs/08 §25, taxonomy service). */
export const PERSON_SORT_OPTIONS = [
  { value: 'displayName', label: 'Nombre visible' },
  { value: 'firstName', label: 'Nombre' },
  { value: 'lastName', label: 'Apellido' },
  { value: 'updatedAt', label: 'Última actualización' },
] as const;

export interface PersonListFilterState {
  page: number;
  limit: number;
  search?: string;
  active?: boolean;
  sort?: string;
  order?: 'asc' | 'desc';
}

/** Build the query the people endpoint understands, dropping empty filters. */
export function buildPersonListQuery(
  state: PersonListFilterState,
): PersonListQuery {
  const search = state.search?.trim();
  return {
    page: state.page,
    limit: state.limit,
    ...(search && search.length > 0 ? { search } : {}),
    ...(state.active === undefined ? {} : { active: state.active }),
    ...(state.sort ? { sort: state.sort } : {}),
    ...(state.order ? { order: state.order } : {}),
  };
}

export interface PersonPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
}

export type HasPermission = (permission: PermissionName) => boolean;

/**
 * People reuse the `sermons.*` vocabulary: the taxonomy API is guarded by it
 * (there is no `people.*` permission). Matches `src/server/cms/taxonomy`.
 */
export function personPermissions(
  hasPermission: HasPermission,
): PersonPermissions {
  return {
    read: hasPermission('sermons.read'),
    create: hasPermission('sermons.create'),
    update: hasPermission('sermons.update'),
  };
}
