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


def parse_int(value, default, minimum, maximum, label):
    if value is None:
        return default
    if type(value) is not int or not minimum <= value <= maximum:
        raise ForecastError(f"{label} must be a whole number between {minimum} and {maximum}.")
    return value


def parse_float(value, default, minimum, maximum, label):
    if value is None:
        return default
    if type(value) not in (int, float) or not isfinite(value) or not minimum <= float(value) <= maximum:
        raise ForecastError(f"{label} must be between {minimum} and {maximum}.")
    return float(value)


def validate(params):
    bars = params.get("bars") if isinstance(params, dict) else None
    future = params.get("futureTimes") if isinstance(params, dict) else None
    if not isinstance(bars, list) or not 128 <= len(bars) <= 512 or not isinstance(future, list) or not 1 <= len(future) <= 24:
        raise ForecastError("A forecast needs 128 to 512 candles and 1 to 24 future timestamps.")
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
    sample_count = parse_int(params.get("sampleCount"), 4, 1, 16, "Sample count")
    temperature = parse_float(params.get("temperature"), 1.0, 0.1, 2.0, "Temperature")
    top_p = parse_float(params.get("topP"), 0.9, 0.1, 1.0, "Top-p")
    deterministic = params.get("deterministic")
    if deterministic is None:
        deterministic = True
    elif type(deterministic) is not bool:
        raise ForecastError("Deterministic seed must be true or false.")
    return rows, times, future, {
        "sample_count": sample_count,
        "temperature": temperature,
        "top_p": top_p,
        "deterministic": deterministic,
    }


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


def input_seed(rows, history, future, options):
    payload = json.dumps(
        {
            "rows": rows,
            "history": history,
            "future": future,
            "sampleCount": options["sample_count"],
            "temperature": options["temperature"],
            "topP": options["top_p"],
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return int.from_bytes(hashlib.sha256(payload.encode("utf-8")).digest()[:8], "big") & 0x7FFF_FFFF_FFFF_FFFF


def forecast(params):
    rows, history, future, options = validate(params)
    predictor = get_predictor()
    import pandas as pd
    import torch

    with _inference_lock:
        if options["deterministic"]:
            seed = input_seed(rows, history, future, options)
            torch.manual_seed(seed)
            if torch.cuda.is_available():
                torch.cuda.manual_seed_all(seed)
        else:
            torch.seed()
        predictions = predictor.predict(
            df=pd.DataFrame(rows),
            x_timestamp=pd.Series(pd.to_datetime(history, unit="ms", utc=True)),
            y_timestamp=pd.Series(pd.to_datetime(future, unit="ms", utc=True)),
            pred_len=len(future),
            T=options["temperature"],
            top_p=options["top_p"],
            sample_count=options["sample_count"],
            verbose=False,
        )
    return {
        "anchorTime": history[-1],
        "bars": build_bars(predictions, future),
    }