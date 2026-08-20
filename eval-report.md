## Recognition eval — logreg

- **Samples:** 550
- **Accuracy:** 93.3% (513/550)
- **Abstention rate:** 0.2% (1)
- **Macro F1:** 0.926

### Per-class

| Sign | Support | Precision | Recall | F1 |
|------|--------:|----------:|-------:|----:|
| A | 50 | 100.0% | 32.0% | 0.48 |
| B | 50 | 100.0% | 100.0% | 1.00 |
| D | 50 | 100.0% | 100.0% | 1.00 |
| F | 50 | 100.0% | 100.0% | 1.00 |
| I | 50 | 100.0% | 100.0% | 1.00 |
| L | 50 | 100.0% | 100.0% | 1.00 |
| S | 50 | 59.5% | 100.0% | 0.75 |
| U | 50 | 100.0% | 94.0% | 0.97 |
| V | 50 | 96.2% | 100.0% | 0.98 |
| W | 50 | 100.0% | 100.0% | 1.00 |
| Y | 50 | 100.0% | 100.0% | 1.00 |

### Confusion (rows = actual, cols = predicted, ∅ = abstained)

| actual \ pred | A | B | D | F | I | L | S | U | V | W | Y | ∅ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **A** | 16 |  |  |  |  |  | 34 |  |  |  |  |  |
| **B** |  | 50 |  |  |  |  |  |  |  |  |  |  |
| **D** |  |  | 50 |  |  |  |  |  |  |  |  |  |
| **F** |  |  |  | 50 |  |  |  |  |  |  |  |  |
| **I** |  |  |  |  | 50 |  |  |  |  |  |  |  |
| **L** |  |  |  |  |  | 50 |  |  |  |  |  |  |
| **S** |  |  |  |  |  |  | 50 |  |  |  |  |  |
| **U** |  |  |  |  |  |  |  | 47 | 2 |  |  | 1 |
| **V** |  |  |  |  |  |  |  |  | 50 |  |  |  |
| **W** |  |  |  |  |  |  |  |  |  | 50 |  |  |
| **Y** |  |  |  |  |  |  |  |  |  |  | 50 |  |

> **SYNTHETIC DATA.** These numbers describe `scripts/synth.mjs`, not ASL.

- Model: `logreg` · split: `val` (grouped by signer, seed 1)
- Dataset: `fixtures/eval/synthetic.json` · features: full feature set
- Trained on 1100 samples from 4 signers; scored on 550 from 2 unseen signers.

### All models

| Model | Accuracy | Macro F1 | Abstain |
|---|---:|---:|---:|
| `heuristics` | 54.0% | 0.473 | 22.0% |
| `knn` | 91.8% | 0.914 | 0.0% |
| `logreg` | 93.3% | 0.926 | 0.2% |
