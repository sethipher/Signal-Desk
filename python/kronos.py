from functools import lru_cache
import hashlib
import json
from math import isfinite
from threading import Lock
import traceback


FIELDS = {"o": "open", "h": "high", "l": "low", "c": "close", "v": "volume"}
MODEL = "NeoQuasar/Kronos-small"
TOKENIZER = "NeoQuasar/Kronos-Tokenizer-base"
_inference_lock = Lock()


class ForecastError(ValueError):
    pass


def valid_time(value):
    # Millisecond timestamps must fit pandas' nanosecond timestamp range.
    return type(value) is int and 0 < value <= 9_223_372_036_854 and value % 1000 == 0


def validate(params):
    bars = params.get("bars") if isinstance(params, dict) else None
    future = params.get("futureTimes") if isinstance(params, dict) else None
    if not isinstance(bars, list) or not 128 <= len(bars) <= 256 or not isinstance(future, list) or len(future) != 5:
        raise ForecastError("A forecast needs 128 to 256 closed candles and five future timestamps.")
    times = []
    rows = []
    for bar in bars:
        if not isinstance(bar, dict) or not valid_time(bar.get("t")):
            raise ForecastError("A candle has an invalid timestamp.")
        row = {name: bar.get(key) for key, name in FIELDS.items()}
        if any(type(value) not in (int, float) or not isfinite(value) for value in row.values()): # pyright: ignore[reportArgumentType]
            raise ForecastError("A candle has invalid OHLCV data.")
        times.append(bar["t"])
        rows.append(row)
    timestamps = times + future
    if not all(valid_time(t) for t in future) or any(a >= b for a, b in zip(timestamps, timestamps[1:])):
        raise ForecastError("Candle and forecast timestamps must be in ascending order.")
    return rows, times, future


@lru_cache(maxsize=1)
def get_predictor():
    try:
        from model import Kronos, KronosPredictor, KronosTokenizer
    except (ImportError, OSError) as error:
        traceback.print_exc()
        raise ForecastError("Kronos dependencies are unavailable. Run npm run predev and try again.") from error
    try:
        tokenizer = KronosTokenizer.from_pretrained(TOKENIZER)
        model = Kronos.from_pretrained(MODEL)
        return KronosPredictor(model.eval(), tokenizer.eval(), max_context=512)
    except Exception as error:
        traceback.print_exc()
        raise ForecastError("Kronos could not load the model. Check the connection to Hugging Face and try again.") from error


def build_bars(predictions, future):
    if len(predictions) != len(future):
        raise ForecastError("Kronos returned an unexpected forecast length. Try again.")
    bars = []
    for timestamp, row in zip(future, predictions.to_dict("records")):
        raw = [row.get(col) for col in ("open", "high", "low", "close", "volume")]
        try:
            values = [float(value) for value in raw]
        except (TypeError, ValueError) as error:
            raise ForecastError("Kronos returned an invalid candlestick forecast. Try again.") from error
        if not all(isfinite(value) for value in values):
            raise ForecastError("Kronos returned an invalid candlestick forecast. Try again.")
        open_p, high_p, low_p, close_p, volume = values
        bars.append({
            "t": timestamp,
            "o": open_p,
            "h": max(open_p, high_p, low_p, close_p),
            "l": min(open_p, high_p, low_p, close_p),
            "c": close_p,
            "v": max(0.0, volume),
        })
    return bars


def input_seed(rows, history, future):
    payload = json.dumps(
        {"rows": rows, "history": history, "future": future},
        sort_keys=True,
        separators=(",", ":"),
    )
    return int.from_bytes(hashlib.sha256(payload.encode("utf-8")).digest()[:8], "big") & 0x7FFF_FFFF_FFFF_FFFF


def forecast(params):
    rows, history, future = validate(params)
    predictor = get_predictor()
    import pandas as pd
    import torch

    seed = input_seed(rows, history, future)
    with _inference_lock:
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)
        predictions = predictor.predict(
            df=pd.DataFrame(rows),
            x_timestamp=pd.Series(pd.to_datetime(history, unit="ms", utc=True)),
            y_timestamp=pd.Series(pd.to_datetime(future, unit="ms", utc=True)),
            pred_len=len(future),
            sample_count=4,
            verbose=False,
        )
    return {
        "anchorTime": history[-1],
        "bars": build_bars(predictions, future),
    }