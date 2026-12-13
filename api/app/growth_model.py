"""Safe adapter for the teammate's 30-day child-growth model artifact.

The application does not invent forecasts when a trained artifact is absent.
Only trusted, locally supplied joblib artifacts with metadata are loaded.
"""
from __future__ import annotations
import json
from pathlib import Path
from datetime import timedelta
from typing import Any
import numpy as np
from .config import settings

REQUIRED_METADATA = {"model_version", "model_type", "target", "horizon_days", "features", "training_population", "evaluation"}

class ModelUnavailable(RuntimeError):
    pass

class GrowthModel:
    def __init__(self):
        self.model = None
        self.metadata: dict[str, Any] = {}
        self.error: str | None = None
        self.model_path = Path(settings.model_dir).resolve() / settings.model_file
        self.metadata_path = Path(settings.model_dir).resolve() / settings.model_metadata_file
        self.reload()

    def reload(self):
        self.model = None
        self.metadata = {}
        self.error = None
        if not self.model_path.exists() or not self.metadata_path.exists():
            self.error = "The validated 30-day growth model has not been added yet. Forecasting is unavailable until the model and metadata are supplied."
            return
        try:
            metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))
            missing = REQUIRED_METADATA - set(metadata)
            if missing:
                raise ValueError(f"Model metadata is missing: {', '.join(sorted(missing))}")
            if int(metadata["horizon_days"]) != 30:
                raise ValueError("Only the approved 30-day model contract is currently supported.")
            if metadata["target"] != "weight_kg":
                raise ValueError("The model target must be weight_kg.")
            allowed = {"age_days", "sex", "weight_kg", "previous_weight_kg", "weight_change_kg", "days_since_previous", "height_cm", "latest_weight_kg", "days_between", "recent_weight_change_kg"}
            features = metadata["features"]
            if not isinstance(features, list) or not features or set(features) - allowed:
                raise ValueError("Model features do not match the supported integration contract.")
            evaluation = metadata["evaluation"]
            metric_keys = ("test_mae_kg", "test_rmse_kg", "baseline_test_mae_kg", "baseline_test_rmse_kg", "validation_mae_kg", "validation_rmse_kg", "baseline_validation_mae_kg", "baseline_validation_rmse_kg")
            missing_metrics = [key for key in metric_keys if key not in evaluation or evaluation[key] is None]
            if missing_metrics:
                raise ValueError("Model metadata must include measured test and validation metrics: " + ", ".join(missing_metrics))
            numbers = {key: float(evaluation[key]) for key in metric_keys}
            if any(not np.isfinite(value) or value < 0 for value in numbers.values()):
                raise ValueError("Model evaluation metrics must be finite non-negative numbers.")
            if numbers["test_mae_kg"] >= numbers["baseline_test_mae_kg"] or numbers["test_rmse_kg"] >= numbers["baseline_test_rmse_kg"]:
                raise ValueError("The model did not beat the test baseline on both MAE and RMSE.")
            if numbers["validation_mae_kg"] >= numbers["baseline_validation_mae_kg"] or numbers["validation_rmse_kg"] >= numbers["baseline_validation_rmse_kg"]:
                raise ValueError("The model did not beat the validation baseline on both MAE and RMSE.")
            if not evaluation.get("split_method") or not evaluation.get("test_children"):
                raise ValueError("Model metadata must document the child-level split method and unique test-child count.")
            import joblib
            model = joblib.load(self.model_path)
            if not hasattr(model, "predict"):
                raise ValueError("The supplied artifact does not expose predict().")
            self.model = model
            self.metadata = metadata
        except Exception as exc:
            self.error = f"Model could not be loaded: {exc}"

    def status(self):
        return {
            "available": self.model is not None,
            "model_version": self.metadata.get("model_version"),
            "model_type": self.metadata.get("model_type"),
            "horizon_days": self.metadata.get("horizon_days", 30),
            "training_population": self.metadata.get("training_population"),
            "evaluation": self.metadata.get("evaluation"),
            "message": "Forecasting model is ready." if self.model is not None else self.error,
        }

    @staticmethod
    def make_features(measurements, child, on_date):
        rows = sorted(measurements, key=lambda x: x.measurement_date)
        if len(rows) < 3:
            raise ModelUnavailable("At least three valid measurements are required before forecasting.")
        latest = rows[-1]
        previous = rows[-2]
        days = (latest.measurement_date - previous.measurement_date).days
        if days < 7:
            raise ModelUnavailable("The latest measurements are too close together for this forecast.")
        history_span = (latest.measurement_date - rows[0].measurement_date).days
        if history_span < 30:
            raise ModelUnavailable("At least 30 days of measurement history are required.")
        features = {
            "latest_weight_kg": float(latest.weight_kg),
            "days_between": days,
            "recent_weight_change_kg": float(latest.weight_kg-previous.weight_kg),
            "age_days": max(0, (latest.measurement_date - child.birth_date).days),
            "sex": 1 if child.sex.upper() in {"M", "MALE"} else 0 if child.sex.upper() in {"F", "FEMALE"} else -1,
            "weight_kg": float(latest.weight_kg),
            "previous_weight_kg": float(previous.weight_kg),
            "weight_change_kg": float(latest.weight_kg - previous.weight_kg),
            "days_since_previous": int(days),
            "height_cm": float(latest.height_cm) if latest.height_cm else np.nan,
        }
        return features, latest.measurement_date

    def predict(self, measurements, child):
        if self.model is None:
            raise ModelUnavailable(self.error or "Growth model unavailable.")
        if self.metadata.get("demo_only", True) and getattr(child, "provenance", None) != "synthetic_demo":
            raise ModelUnavailable("Estimates are currently limited to fictional demonstration records.")
        features, base_date = self.make_features(measurements, child, None)
        if not 0 <= features["age_days"] <= 730:
            raise ModelUnavailable("This research estimate is limited to children up to two years old.")
        cols = self.metadata["features"]
        import pandas as pd
        frame = pd.DataFrame([[features.get(k, np.nan) for k in cols]], columns=cols)
        value = float(np.asarray(self.model.predict(frame)).reshape(-1)[0])
        if not np.isfinite(value) or not (0.3 <= value <= 40):
            raise ModelUnavailable("The model returned an invalid estimate. Please request a qualified review.")
        return {
            "child_id": child.id,
            "pseudonymous_id": child.pseudonymous_id,
            "as_of": base_date.isoformat(),
            "forecast_date": (base_date + timedelta(days=30)).isoformat(),
            "horizon_days": 30,
            "predicted_weight_kg": round(value, 3),
            "latest_weight_kg": round(float(measurements[-1].weight_kg), 3),
            "model_version": self.metadata.get("model_version"),
            "model_status": "demo_only" if self.metadata.get("demo_only", True) else "experimental_decision_support",
            "clinical_use": False,
        }


growth_model = GrowthModel()
