import { useEffect, useMemo, useRef, useState } from "react";
import { applyGroupEdit, applyLinkedEdit, defaultLinkChannels, linkSettingsKey, readLinkSettings } from "./chart-links";
import type { ChartLinkSignal, LinkActivity, LinkChannel, LinkChannels, LinkedEdit } from "./chart-links";
import type { LinkGroup, Pane, Workspace } from "./model";
import { editWorkspace, getStored, getWorkspace, serializeWorkspaceEdits, setStored, useStored } from "./workspace-storage";
import { readWorkspaceTabs, workspaceTabsKey } from "./workspaces";

export function useChartLinks(id: string, state: Workspace, storageError: () => void) {
  const settingsRaw = useStored(linkSettingsKey);
  const settings = useMemo(() => readLinkSettings(settingsRaw), [settingsRaw]);
  const group = state.groups?.[state.active] ?? null;
  const channels = (group && settings[group]) || defaultLinkChannels;
  const [activity, setActivity] = useState<Record<string, LinkActivity>>({});
  const bus = useRef<BroadcastChannel | null>(null);
  const lastCrosshair = useRef<LinkActivity | undefined>(undefined);

  function remember(message: LinkActivity) {
    setActivity(previous => ({ ...previous, [`${message.group}:${message.channel}`]: message }));
  }

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("signal-desk:chart-links");
    channel.onmessage = event => remember(event.data as LinkActivity);
    bus.current = channel;
    return () => {
      if (lastCrosshair.current) channel.postMessage({ ...lastCrosshair.current, time: null });
      bus.current = null;
      channel.close();
    };
  }, []);

  function run(edit: () => void) {
    void serializeWorkspaceEdits(edit).catch(storageError);
  }

  function write(tabId: string, edit: (previous: Workspace) => Workspace) {
    if (!editWorkspace(tabId, edit)) storageError();
  }

  function workspaceIds() {
    return new Set([id, ...readWorkspaceTabs(getStored(workspaceTabsKey)).tabs.map(tab => tab.id)]);
  }

  function shareEdit(index: number, member: LinkGroup | null, edit: LinkedEdit, enabled: LinkChannels) {
    for (const tabId of member ? workspaceIds() : [id]) {
      write(tabId, previous => applyGroupEdit(previous, member, edit, enabled, tabId === id ? index : undefined));
    }
  }

  function changeChart(index: number, edit: LinkedEdit) {
    run(() => {
      const member = getWorkspace(id).groups?.[index] ?? null;
      const stored = readLinkSettings(getStored(linkSettingsKey));
      shareEdit(index, member, edit, (member && stored[member]) || defaultLinkChannels);
    });
  }

  function chooseGroup(next: LinkGroup | null) {
    const index = state.active;
    run(() => {
      const enabled = next ? readLinkSettings(getStored(linkSettingsKey))[next] ?? defaultLinkChannels : defaultLinkChannels;
      let peer: Pane | undefined;
      if (next) {
        for (const tabId of workspaceIds()) {
          const other = getWorkspace(tabId);
          const member = other.groups?.findIndex((value, i) => value === next && (tabId !== id || i !== index));
          if (member !== undefined && member >= 0) { peer = other.panes[member]; break; }
        }
      }
      write(id, current => ({
        ...current,
        groups: current.panes.map((_, i) => i === index ? next : current.groups?.[i] ?? null),
        panes: current.panes.map((item, i) => i === index && peer ? applyLinkedEdit(item, {
          symbol: enabled.symbol ? peer.symbol : undefined, interval: enabled.interval ? peer.interval : undefined
        }) : item)
      }));
    });
  }

  function chooseChannel(channel: LinkChannel, enabled: boolean) {
    if (!group) return;
    const index = state.active;
    run(() => {
      const stored = readLinkSettings(getStored(linkSettingsKey));
      const next = { ...(stored[group] ?? defaultLinkChannels), [channel]: enabled };
      if (!setStored(linkSettingsKey, { ...stored, [group]: next })) storageError();
      if (enabled && (channel === "symbol" || channel === "interval")) {
        const leader = getWorkspace(id).panes[index];
        shareEdit(index, group, { [channel]: leader[channel] }, next);
      }
    });
  }

  function publish(index: number, signal: ChartLinkSignal) {
    const member = state.groups?.[index];
    if (!member || !(settings[member] ?? defaultLinkChannels)[signal.channel]) return;
    const message = { ...signal, group: member, workspace: id, pane: index };
    if (message.channel === "crosshair") {
      const previous = lastCrosshair.current;
      if (previous?.channel === "crosshair" && previous.group === member && previous.pane === index && previous.time === message.time) return;
      lastCrosshair.current = message;
    }
    remember(message);
    bus.current?.postMessage(message);
  }

  function received(index: number, channel: "crosshair" | "range") {
    const member = state.groups?.[index];
    if (!member || !(settings[member] ?? defaultLinkChannels)[channel]) return;
    const message = activity[`${member}:${channel}`];
    if (message && (message.workspace !== id || message.pane !== index)) return message;
  }

  return {
    group, channels, chooseGroup, chooseChannel, changeChart, publish,
    linkedTime(index: number) {
      const message = received(index, "crosshair");
      return message?.channel === "crosshair" ? message.time : undefined;
    },
    linkedRange(index: number) {
      const message = received(index, "range");
      return message?.channel === "range" ? message.range : undefined;
    }
  };
}
