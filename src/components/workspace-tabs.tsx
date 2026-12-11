import { useState } from "react";
import type { KeyboardEvent } from "react";
import { maxWorkspaceName } from "../workspaces";
import type { WorkspaceTabs as Tabs } from "../workspaces";

interface Props {
  state: Tabs;
  onSelect(id: string): void;
  onAdd(): void;
  onRename(id: string, name: string): void;
  onClose(id: string): void;
}

export function WorkspaceTabs({ state, onSelect, onAdd, onRename, onClose }: Props) {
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

  return <div className="workspace-strip">
    <div className="workspace-tabs" role="tablist" aria-label="Workspaces">
      {state.tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`}
        aria-selected={tab.id === state.active} aria-controls="workspace-content" tabIndex={tab.id === state.active ? 0 : -1}
        title={tab.name} onClick={() => onSelect(tab.id)} onKeyDown={event => navigate(event, index)}>{tab.name}</button>)}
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
    {active && <button type="button" title="Close workspace" aria-label="Close workspace" disabled={state.tabs.length === 1}
      onClick={() => { setEditing(undefined); onClose(active.id); }}>×</button>}
  </div>;
}
