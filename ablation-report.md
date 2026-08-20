## Feature ablation

Model: `logreg` · split: `val` (grouped by signer) · dataset: `fixtures/eval/synthetic.json`

Each row removes one normalization step from `extractFeatures` and re-runs the whole
fit-and-score. A step that changes nothing when removed is a step that was not earning
its place.

| Variant | Accuracy | Macro F1 | Δ accuracy |
|---|---:|---:|---:|
| `full feature set` | 93.3% | 0.926 | — |
| `--no-world` | 94.0% | 0.933 | +0.7pp |
| `--no-rotation` | 95.1% | 0.951 | +1.8pp |
| `--no-mirror` | 89.5% | 0.890 | -3.8pp |
| `--no-scale` | 93.8% | 0.937 | +0.5pp |
| `--no-center` | 76.7% | 0.766 | -16.5pp |
| `--no-orientation` | 93.1% | 0.926 | -0.2pp |
