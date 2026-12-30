export function sma(values: number[], period: number) {
  let sum = 0;
  return values.map((value, i) => {
    sum += value;
    if (i >= period) sum -= values[i - period];
    return i >= period - 1 ? sum / period : null;
  });
}

export function ema(values: Array<number | null>, period: number) {
  let current: number | null = null;
  let count = 0, sum = 0;
  return values.map(value => {
    if (value === null) return null;
    if (current !== null) current += 2 / (period + 1) * (value - current);
    else {
      sum += value;
      if (++count === period) current = sum / period;
    }
    return current;
  });
}

export function rsi(values: number[], period: number) {
  let gain = 0, loss = 0;
  return values.map((value, i) => {
    if (i === 0) return null;
    const delta = value - values[i - 1];
    const up = Math.max(0, delta), down = Math.max(0, -delta);
    if (i <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
    if (i < period) return null;
    if (loss === 0) return gain === 0 ? 50 : 100;
    return 100 - 100 / (1 + gain / loss);
  });
}
