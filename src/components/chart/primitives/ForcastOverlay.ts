import { Bar } from "@shared/types";
import { IChartApi, IPrimitivePaneRenderer, ISeriesPrimitive, Time, UTCTimestamp } from "lightweight-charts";

export const utc = (milliseconds: number) => Math.floor(milliseconds / 1000) as UTCTimestamp;

export class ForecastOverlay implements ISeriesPrimitive<Time> {
  bars: Bar[] = [];
  requestUpdate?: () => void;
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly views;

  constructor(private chart: IChartApi, private color: string) {
    this.renderer = {
      draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        if (!this.bars.length) return;
        const scale = this.chart.timeScale();
        const x0 = scale.timeToCoordinate(utc(this.bars[0].t));
        const xLast = scale.timeToCoordinate(utc(this.bars[this.bars.length - 1].t));
        if (x0 === null && xLast === null) return;
        const x1 = this.bars.length > 1 ? scale.timeToCoordinate(utc(this.bars[1].t)) : null;
        const halfBar = x0 !== null && x1 !== null ? Math.abs(x1 - x0) / 2 : scale.options().barSpacing / 2;
        const left = x0 !== null ? x0 - halfBar : 0;
        const right = xLast !== null ? xLast + halfBar : mediaSize.width;
        const drawLeft = Math.max(0, left);
        const drawRight = Math.min(mediaSize.width, right);
        if (drawRight <= drawLeft) return;

        context.save();
        context.fillStyle = this.color + "14";
        context.fillRect(drawLeft, 0, drawRight - drawLeft, mediaSize.height);

        context.fillStyle = this.color + "80";
        context.fillRect(drawLeft, 0, drawRight - drawLeft, 2);

        if (left >= 0 && left <= mediaSize.width) {
          const lineX = Math.round(left) + 0.5;
          context.strokeStyle = this.color + "66";
          context.lineWidth = 1;
          context.setLineDash([4, 4]);
          context.beginPath();
          context.moveTo(lineX, 0);
          context.lineTo(lineX, mediaSize.height);
          context.stroke();
          context.setLineDash([]);

          if (drawRight - left >= 56) {
            context.fillStyle = this.color + "cc";
            context.font = '600 10px "Cascadia Mono", Consolas, monospace';
            context.textBaseline = "top";
            context.fillText("FORECAST", left + 6, 8);
          }
        }
        context.restore();
      })
    };
    this.views = [{ zOrder: () => "bottom" as const, renderer: () => this.renderer }];
  }
  paneViews() { return this.views; }
  attached({ requestUpdate }: Parameters<NonNullable<ISeriesPrimitive<Time>["attached"]>>[0]) {
    this.requestUpdate = requestUpdate;
  }
  detached() { this.requestUpdate = undefined; }
}