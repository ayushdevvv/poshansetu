# 30-day growth model handoff

Place only the reviewed model artifact and its matching `model_metadata.json` in this directory.

Expected files:

- `random_forest_30d.joblib`
- `model_metadata.json`

The app deliberately reports the model as unavailable until both files exist and metadata validates. It does not generate replacement or synthetic child forecasts.

The model must implement `predict(pandas.DataFrame)` and return one `weight_kg` estimate per row. The feature columns must match the metadata order exactly. If height is included, the estimator pipeline must handle missing values (for example with an imputer) or the training data must provide it reliably.

See `docs/ML_MODEL_HANDOFF.md` for the contract and evaluation fields.
