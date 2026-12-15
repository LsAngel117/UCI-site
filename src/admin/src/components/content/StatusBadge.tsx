/**
 * Status indicator for editorial content (docs/09 §21).
 *
 * The label is always present, so status never depends on color alone. The
 * modifier only adds a visual accent for faster scanning.
 */
import type { ContentStatus } from '@shared/types';
import type { NavIconName } from '../../lib/navigation';
import { statusLabel } from '../../lib/format';
import { NavIcon } from '../admin/NavIcon';

const STATUS_ICONS: Record<ContentStatus, NavIconName> = {
  draft: 'file-text',
  scheduled: 'clock',
  published: 'check-circle',
  unpublished: 'file-text',
  archived: 'archive',
};

export function StatusBadge({ status }: { status: ContentStatus }) {
  return (
    <span className={`badge badge--status badge--status-${status}`}>
      <NavIcon name={STATUS_ICONS[status]} className="badge__icon" />
      {statusLabel(status)}
    </span>
  );
}
