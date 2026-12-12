import { useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { maxWorkspaceName } from "../workspaces";
import type { WorkspaceTabs as Tabs } from "../workspaces";
import type { TabDrop } from "../desktop-workspaces";

interface Props {
  state: Tabs;
  onSelect(id: string): void;
  onRename(id: string, name: string): void;
  onAdd?(): void;
  onClose?(id: string): void;
  onDropTab?(id: string, gesture: TabDrop): void;
  onReorder?(from: string, before: string | null): void;
}

export function WorkspaceTabs({ state, onSelect, onRename, onAdd, onClose, onDropTab, onReorder }: Props) {
  const [editing, setEditing] = useState<string>();
  const [drag, setDrag] = useState<{ id: string; before?: string | null }>();
  const strip = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: string; pointerId: number; start: TabDrop["start"]; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const id = state.tabs[index].id;
    if (event.key === "F2") { event.preventDefault(); setEditing(id); return; }
    if (event.key === "Escape") { pointer.current = null; setDrag(undefined); return; }
    const length = state.tabs.length;
    let target: number;
    switch (event.key) {
      case "ArrowLeft": target = (index + length - 1) % length; break;
      case "ArrowRight": target = (index + 1) % length; break;
      case "Home": target = 0; break;
      case "End": target = length - 1; break;
      default: return;
    }
    event.preventDefault();
    const next = state.tabs[target].id;
    onSelect(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  function insertion(event: PointerEvent, source: string) {
    const rect = strip.current?.getBoundingClientRect();
    if (!onReorder || !rect || event.clientY < rect.top || event.clientY >= rect.bottom ||
        event.clientX < rect.left || event.clientX >= rect.right) return;
    const tabs = strip.current?.querySelectorAll<HTMLButtonElement>("button[role=tab]") ?? [];
    for (const element of tabs) {
      const box = element.getBoundingClientRect();
      const other = element.dataset.tabId;
      if (other && other !== source && event.clientX < box.left + box.width / 2) return other;
    }
    return null;
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || !event.isPrimary || (!onDropTab && !onReorder)) return;
    suppressClick.current = false;
    pointer.current = { id, pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y);
    if (!current.moved && distance < 6) return;
    current.moved = true;
    suppressClick.current = true;
    setDrag({ id: current.id, before: insertion(event, current.id) });
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    pointer.current = null;
    setDrag(undefined);
    if (!current?.moved || current.pointerId !== event.pointerId) return;
    const before = insertion(event, current.id);
    if (before !== undefined) onReorder?.(current.id, before);
    else onDropTab?.(current.id, { start: current.start, end: { x: event.clientX, y: event.clientY } });
  }

  return <div className="workspace-strip" ref={strip}>
    <div className="workspace-tabs" role="tablist" aria-label="Chart tabs">
      {state.tabs.map((tab, index) => <div className="workspace-tab" key={tab.id}
        data-active={tab.id === state.active} data-dragging={drag?.id === tab.id} data-insert={drag?.before === tab.id}>
        {editing === tab.id ? <form onSubmit={event => {
          event.preventDefault();
          onRename(tab.id, String(new FormData(event.currentTarget).get("title")));
          setEditing(undefined);
        }}>
          <input autoFocus type="text" name="title" required maxLength={maxWorkspaceName}
            defaultValue={tab.name} aria-label="Tab title" onFocus={event => event.currentTarget.select()}
            onBlur={() => setEditing(undefined)} onKeyDown={event => {
              if (event.key === "Escape") { event.stopPropagation(); setEditing(undefined); }
            }} />
        </form> : <button type="button" role="tab" id={`tab-${tab.id}`} data-tab-id={tab.id}
          aria-selected={tab.id === state.active} aria-controls="workspace-content" tabIndex={tab.id === state.active ? 0 : -1}
          title={tab.name} aria-keyshortcuts="F2" onPointerDown={event => pointerDown(event, tab.id)}
          onPointerMove={pointerMove} onPointerUp={pointerUp}
          onLostPointerCapture={() => { pointer.current = null; setDrag(undefined); }}
          onClick={event => { if (!suppressClick.current || event.detail === 0) onSelect(tab.id); }}
          onDoubleClick={() => { if (!suppressClick.current) setEditing(tab.id); }}
          onKeyDown={event => navigate(event, index)}>{tab.name}</button>}
        {onClose && <button type="button" className="tab-close" aria-label={`Close ${tab.name}`} title="Close tab"
          onClick={() => onClose(tab.id)}>×</button>}
      </div>)}
      {drag?.before === null && <span className="tab-insert-end" aria-hidden="true" />}
    </div>
    {onAdd && <button type="button" className="tab-add" title="New tab" aria-label="New tab" onClick={onAdd}>+</button>}
    <div className="tab-strip-grip" aria-hidden="true" />
  </div>;
}
