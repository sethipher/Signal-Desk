import type { LinkChannel, LinkChannels } from "../chart-links";
import { linkGroups } from "../model";
import type { LinkGroup } from "../model";

const channels: Array<[LinkChannel, string]> = [
  ["symbol", "Symbol"], ["interval", "Interval"], ["crosshair", "Crosshair time"], ["range", "Visible date range"]
];

interface Props {
  group: LinkGroup | null;
  settings: LinkChannels;
  onGroup(group: LinkGroup | null): void;
  onChannel(channel: LinkChannel, enabled: boolean): void;
}

export function ChartLinkMenu({ group, settings, onGroup, onChannel }: Props) {
  return <details className="chart-link-menu">
    <summary>{group ? `Link ${group}` : "Link charts"}</summary>
    <div className="chart-link-panel">
      <label>Active chart group
        <select value={group ?? ""} onChange={event => onGroup(linkGroups.find(value => value === event.target.value) ?? null)}>
          <option value="">Unlinked</option>
          {linkGroups.map(value => <option key={value} value={value}>Group {value}</option>)}
        </select>
      </label>
      {group && <fieldset>
        <legend>Sync group {group}</legend>
        {channels.map(([channel, label]) => <label key={channel}>
          <input type="checkbox" checked={settings[channel]} onChange={event => onChannel(channel, event.target.checked)} /> {label}
        </label>)}
      </fieldset>}
    </div>
  </details>;
}
