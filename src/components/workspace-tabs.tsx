import { useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import { maxWorkspaceName } from "../workspaces";
import type { WorkspaceTab, WorkspaceTabs as Tabs } from "../workspaces";
import { workspaceDragType } from "../desktop-workspaces";

interface Props {
  state: Tabs;
  onSelect(id: string): void;
  onAdd(): void;
  onRename(id: string, name: string): void;
  onClose(id: string): void;
  detached: WorkspaceTab[];
  canClose: boolean;
  onDetach?(id: string, atCursor: boolean): void;
  onDock?(id: string): void;
  onFocus(id: string): void;
  onReorder(from: string, before: string): void;
}

function dragWorkspace(event: DragEvent, id: string) {
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(workspaceDragType, id);
}

function allowWorkspaceDrop(event: DragEvent) {
  if (!event.dataTransfer.types.includes(workspaceDragType)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
}

export function DetachedWorkspaceBar({ tab, onDock }: { tab: WorkspaceTab; onDock(atCursor: boolean): void }) {
  return <div className="workspace-strip">
    <span className="detached-workspace-name" title={tab.name} draggable
      onDragStart={event => dragWorkspace(event, tab.id)}
      onDragEnd={event => { if (event.dataTransfer.dropEffect === "none") onDock(true); }}>{tab.name}</span>
    <button type="button" onClick={() => onDock(false)}>Dock workspace</button>
  </div>;
}

export function WorkspaceTabs({ state, onSelect, onAdd, onRename, onClose, detached, canClose, onDetach, onDock, onFocus, onReorder }: Props) {
  const [editing, setEditing] = useState<string>();
  const active = state.tabs.find(tab => tab.id === state.active);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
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
    const id = state.tabs[target].id;
    onSelect(id);
    document.getElementById(`tab-${id}`)?.focus();
  }

  return <div className="workspace-strip" onDragOver={allowWorkspaceDrop} onDrop={event => {
    const id = event.dataTransfer.getData(workspaceDragType);
    if (!detached.some(tab => tab.id === id)) return;
    event.preventDefault();
    onDock?.(id);
  }}>
    <div className="workspace-tabs" role="tablist" aria-label="Workspaces">
      {state.tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`}
        aria-selected={tab.id === state.active} aria-controls="workspace-content" tabIndex={tab.id === state.active ? 0 : -1}
        title={tab.name} draggable={!!onDetach}
        onDragStart={event => dragWorkspace(event, tab.id)}
        onDragEnd={event => { if (event.dataTransfer.dropEffect === "none") onDetach?.(tab.id, true); }}
        onDrop={event => {
          const from = event.dataTransfer.getData(workspaceDragType);
          if (!state.tabs.some(item => item.id === from)) return;
          event.preventDefault();
          event.stopPropagation();
          onReorder(from, tab.id);
        }}
        onClick={() => onSelect(tab.id)} onKeyDown={event => navigate(event, index)}>{tab.name}</button>)}
    </div>
    <button type="button" title="New workspace" aria-label="New workspace" onClick={onAdd}>+</button>
    {active && (editing === active.id ? <form className="workspace-rename" onSubmit={event => {
      event.preventDefault();
      onRename(active.id, String(new FormData(event.currentTarget).get("name")));
      setEditing(undefined);
      document.getElementById(`tab-${active.id}`)?.focus();
    }}>
      <input autoFocus type="text" name="name" required maxLength={maxWorkspaceName} defaultValue={active.name}
        aria-label="Workspace name" onFocus={event => event.currentTarget.select()} onKeyDown={event => {
          if (event.key === "Escape") { setEditing(undefined); document.getElementById(`tab-${active.id}`)?.focus(); }
        }} />
      <button type="submit">Save</button>
    </form> : <button type="button" onClick={() => setEditing(active.id)}>Rename</button>)}
    {active && onDetach && <button type="button" onClick={() => onDetach(active.id, false)}>Pop out</button>}
    {active && <button type="button" title="Close workspace" aria-label="Close workspace" disabled={!canClose}
      onClick={() => { setEditing(undefined); onClose(active.id); }}>×</button>}
    {detached.length > 0 && <div className="workspace-tabs" aria-label="Pop-out windows">
      {detached.map(tab => <button key={tab.id} type="button" title={`Focus window for ${tab.name}`}
        aria-label={`Focus window for ${tab.name}`} onClick={() => onFocus(tab.id)}>{tab.name} ↗</button>)}
    </div>}
  </div>;
}
