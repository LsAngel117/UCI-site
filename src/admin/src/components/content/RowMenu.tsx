/**
 * Row overflow menu for content tables.
 *
 * The list table scrolls horizontally inside `.table-wrap`, so the menu is
 * rendered in a portal with fixed coordinates instead of being clipped by the
 * table overflow. It closes on outside click, viewport changes and Escape, and
 * moves focus to the first action so keyboard users do not lose context.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { NavIconName } from '../../lib/navigation';
import { NavIcon } from '../admin/NavIcon';

export interface RowMenuItem {
  label: string;
  icon?: NavIconName;
  onSelect: () => void;
}

interface RowMenuProps {
  /** Accessible name for the trigger, e.g. "Acciones para Malas inversiones". */
  label: string;
  items: readonly RowMenuItem[];
}

export function RowMenu({ label, items }: RowMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; right: number } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  function close(restoreFocus: boolean) {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function toggle() {
    if (open) {
      close(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      top: rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
    });
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    const onViewportChange = () => close(false);

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    panelRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div className="row-menu">
      <button
        type="button"
        ref={triggerRef}
        className="row-menu__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={toggle}
      >
        <NavIcon name="more-vertical" className="row-menu__trigger-icon" />
      </button>
      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            className="row-menu__panel"
            role="menu"
            aria-label={label}
            style={{ top: position.top, right: position.right }}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className="row-menu__item"
                onClick={() => {
                  close(false);
                  item.onSelect();
                }}
              >
                {item.icon ? (
                  <NavIcon name={item.icon} className="row-menu__icon" />
                ) : null}
                <span>{item.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
