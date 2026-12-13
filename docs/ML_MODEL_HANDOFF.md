# ML model integration contract

The application is ready to accept the teammate's 30-day predictor without a redesign.

## Required files

Place the reviewed files in `models/child_growth/artifacts/`:

1. `random_forest_30d.joblib`
2. `model_metadata.json` (copy the example and fill in verified information)

## Model expectations

- Python object exposes `predict(pandas.DataFrame)`.
- Output is one finite weight in kg for each input row.
- Target is exactly `weight_kg`.
- Horizon is exactly 30 days.
- Metadata feature list matches the training feature order.
- The estimator/pipeline handles missing inputs. If `height_cm` is in the feature list, it must be supported by the fitted pipeline or consistently available.
- Model training population, country/cohort, evaluation metrics and split strategy are documented honestly.

## Supported feature columns

`age_days`, `sex`, `weight_kg`, `previous_weight_kg`, `weight_change_kg`, `days_since_previous`, `height_cm`.

`sex` is encoded as `1` for male, `0` for female and `-1` for unknown. Other feature transformations must be contained in the saved sklearn pipeline so training and inference remain consistent.

## Minimum readiness checks

- Child has at least three valid measurements.
- The available history spans at least 30 days.
- The most recent two measurements are at least 7 days apart.
- Only valid recorded measurements are used.
- No forecast is returned if the model is absent, features do not match or output is invalid.

The returned estimate includes `as_of`, `forecast_date`, `horizon_days`, `predicted_weight_kg`, `model_version` and `model_status`.

## Model evaluation information

Record MAE and RMSE in kg, persistence and age-based baseline metrics, number of unique children, grouped child split, temporal holdout if available, validation cohort and limitations. Do not report synthetic-data accuracy as real-world accuracy. Non-Indian cohorts do not validate performance for Indian children.

## Safety

The output is an experimental weight estimate only. It is not a clinical diagnosis, malnutrition classification, treatment recommendation or automatic alert. A trained and reviewed model is still subject to nutrition/public-health validation before operational use.
