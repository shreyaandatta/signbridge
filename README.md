# Signbridge

**A real-time, on-device sign-language communication aid.** It watches signs through the
camera and turns them into on-screen text, and turns a hearing person's speech into captions
back — a two-way bridge for a quick conversation, with no interpreter and no special hardware.

**🔗 Live demo: [signbridgebysd.vercel.app](https://signbridgebysd.vercel.app/)** — open in Chrome/Edge or Safari and allow the camera to start signing.

Built with the **Morflax "porcelain gallery"** visual system: a monochrome porcelain canvas
under a near-black nav, with a single cobalt spark rationed to one action per view — a calm,
legible, trustworthy look for an accessibility tool.

> **Honest scope (please read).** Sign languages are full natural languages with their own
> grammar. "Point a camera and get perfect English" is *not* a solved problem, and claiming it
> would be dishonest. Signbridge is an **assistive aid**, not a universal translator: it
> recognizes a **defined, extensible vocabulary** — the ASL fingerspelling alphabet plus signs
> you teach it — and assembles them into text. It is **not** for medical, legal, or emergency
> use. See [DESIGN.md §2](DESIGN.md#2-the-honest-scope-read-first--this-is-the-professional-core).

## What it does

- **Sign → text.** MediaPipe tracks your hand; a geometric classifier recognizes the static
  ASL fingerspelling alphabet; letters assemble into words and sentences on a big, legible
  caption surface.
- **The full alphabet, including the motion letters.** J and Z aren't still poses in ASL —
  J hooks the pinky, Z zigzags the index — so they're recognized by the dynamic trajectory
  engine and merge into the word you're spelling like any other letter.
- **Phrase gestures (full-body).** MediaPipe Holistic adds head + shoulder tracking, so a
  dynamic-gesture engine (temporal window + motion gating) recognizes a bundled set of moving
  phrase signs — **YES · NO · WHY · WHO · WHAT** — that fingerspelling can't express. Toggle
  in Settings; it's heavier than hands-only tracking.
- **Text → speech.** A Speak button (and an optional auto-speak setting) reads the assembled
  sentence aloud with the device's speech voices, so the hearing person doesn't have to read
  the screen — the conversation loop closes in both directions.
- **Teach a sign.** Record five takes of your own sign; it's stored on-device and recognized
  immediately (few-shot, nearest-exemplar). This is how the vocabulary grows to fit *you* and
  how it sidesteps the scarce-dataset problem.
- **Speech → captions.** The hearing side replies by voice (Web Speech API) or by typing;
  everything lands in a shared, copyable transcript.
- **Accessible by construction.** Keyboard operable, screen-reader labelled, live-region
  captions, user-scalable text, high-contrast and reduce-motion modes.

## Privacy

- **Camera: on-device, always.** Video is processed locally (WASM/WebGL) and **never leaves
  your device.**
- **Speech: honestly labelled.** In Chrome/Edge the Web Speech API sends microphone audio to
  the browser's speech service (i.e. *not* on-device); Safari uses Apple's dictation; Firefox
  has none, so replies are typed. The app tells you which is active at mic-permission time and
  in Settings, and typing is always available and fully local. True on-device speech (Whisper /
  `SFSpeechRecognizer`) is on the roadmap. See [DESIGN.md §7](DESIGN.md#7-speech-pipeline-speech--captions--and-the-privacy-truth).
- **Your taught signs** live in IndexedDB on this device; export a JSON backup from the Teach
  screen.

## Pipeline

```mermaid
flowchart LR
  cam[Camera frame] --> mp[MediaPipe HandLandmarker]
  mp --> feat[Normalize landmarks\ntranslation/scale/rotation invariant]
  feat --> cls{Classify}
  cls -->|built-in| heur[Geometric alphabet classifier]
  cls -->|personal| knn[KNN over taught exemplars]
  heur --> gate[Confidence gate + debounce\nhold Tms, no double-emits]
  knn --> gate
  gate --> asm[Text assembler\nfingerspelling → words → sentences]
  asm --> clean[Rules grammar cleanup]
  clean --> ui[Caption surface + transcript]
  mic[Microphone] --> speech[Web Speech API] --> ui
```

## Run it

```bash
npm install
npm run dev      # http://localhost:5188
npm test         # unit + pipeline-replay tests (no camera needed)
npm run build    # production build → dist/
npm run eval     # recognition accuracy on a dataset → confusion matrix + eval-report.md
```

Open in **Chrome/Edge or Safari** and allow the camera. Add `?hud=1` to the URL for a dev
overlay (FPS, recognizer state, top prediction).

## Recognition approach & honest limitations

Tier 0 uses a **geometric/prototype classifier** rather than a trained neural net: each static
letter is a set of fuzzy geometric conditions over normalized hand landmarks, and taught signs
are matched by nearest-exemplar KNN in the same feature space. This is a deliberate, honest
choice — there's no ethically-sourced signing dataset bundled here, and KNN-over-features *is*
the Teach-a-sign mechanism. A trained TF.js head is the documented Tier 1 upgrade.

Known limitations, surfaced rather than hidden:

- **J and Z** are handled by the dynamic trajectory engine (they're motion letters), so they
  need the phrase-gestures toggle on and a deliberate stroke; **M, N** hide the thumb, which the
  world-landmark depth cue mitigates but doesn't fully solve. Teach stubborn signs as personal
  signs.
- **Phrase gestures are hand-authored heuristics, not a trained model.** YES/NO/WHAT are pure
  hand-motion and most reliable; WHY/WHO depend on face-relative position and need your head and
  shoulders in frame with good lighting. Expect misses. The dynamic engine is proven
  self-consistent and discriminative on synthetic trajectories (`tests/dynamic.test.js`); the
  `?hud=1` overlay shows live phrase scores for tuning against real motion.
- Accuracy depends on lighting, framing, and hand orientation; the confidence cue and
  adjustable sensitivity/hold-time exist to manage that.
- Continuous, grammatical translation of free-form signing is explicitly **not** attempted.

## Recognition eval & data capture (dev)

Recognition changes are measured, not guessed. A hidden capture tool at **`#/capture`** records
labeled samples — *raw* image + world landmarks + handedness — tagged with the **signer** who
produced them, and exports a JSON dataset. Everything downstream reads that one file.

```bash
npm run synth                        # generate a synthetic multi-signer set (no camera needed)
npm run split -- data.json           # show the grouped split before trusting any number
npm run eval  -- data.json           # heuristics vs kNN vs logistic regression
npm run eval  -- data.json --ablate  # feature-ablation sweep
npm run eval  -- data.json --split=test   # once, when tuning is finished
```

### Splitting by signer, not at random

MediaPipe emits ~30 frames a second, so holding a letter for two seconds produces ~60
near-identical samples. Split those at random and the twins land in both train and test: the
classifier is scored on frames it has effectively memorized, and accuracy comes out high for a
reason that has nothing to do with recognition. There is no error message — just a flattering
number.

So `src/lib/split.js` splits along **group** boundaries (one signer, or one session), and a group
lands entirely inside one split. `assertNoLeakage` re-checks the invariant afterwards, and the
splitter refuses a dataset whose samples carry no group at all rather than inventing one.

The effect is measured rather than asserted — `tests/leakage.test.js` runs the same model over
the same data under both regimes:

| Split | kNN | logistic regression |
|---|---:|---:|
| random (leaky) | 97.0% | 96.1% |
| grouped by signer | 91.8% | 93.3% |
| **inflation** | **+5.2pp** | **+2.9pp** |

On real capture data the gap is wider, because real consecutive frames are far more alike than
the synthetic ones. The honest number is the lower one.

### Models

Three classifiers behind one interface (`src/models/`), so `--model=` swaps them and any
difference is attributable to the model rather than the plumbing:

- **`heuristics`** — the hand-written geometry the app ships with. The **baseline**. It learns
  nothing; it exists to be beaten, and a learned model that cannot beat it has not earned its
  place.
- **`knn`** — nearest-exemplar over training vectors. The floor for "does this feature space
  separate the classes at all?"
- **`logreg`** — multinomial logistic regression over the 66-d vector, written out in
  `src/models/logreg.js` rather than pulled from a library: softmax, cross-entropy, L2, mini-batch
  gradient descent with momentum. Standardization statistics are fitted on **train only** —
  computing them over the whole dataset folds the test hands into the transform every training
  sample passes through, which is leakage by a quieter route.

Both learned models abstain below a confidence floor instead of always answering. Softmax always
produces a winner, even on a hand shaped like nothing in the alphabet, and for a communication aid
a wrong letter is worse than no letter.

### Feature ablation

Every normalization step in `extractFeatures` can be switched off individually, and `--ablate`
re-runs the whole fit-and-score with one removed at a time. A normalization nobody can show moving
a number is a normalization nobody has justified.

| Variant | logreg | kNN |
|---|---:|---:|
| full feature set | **93.3%** | **91.8%** |
| `--no-rotation` | +1.8pp | −0.9pp |
| `--no-orientation` | −0.2pp | +1.3pp |
| `--no-world` | +0.7pp | −0.4pp |
| `--no-scale` | +0.5pp | −8.5pp |
| `--no-center` | −16.5pp | −57.6pp |
| `--no-mirror` | −3.8pp | −3.3pp |

Three things worth reading off this.

**Centering carries the whole thing**, and it costs kNN 57.6 points against logistic regression's
16.5. kNN compares raw Euclidean distances, so where the hand happens to sit in frame dominates
the metric and swamps the shape entirely; logistic regression standardizes each dimension and can
learn to down-weight the ones carrying only position. The same asymmetry explains scale — dropping
it costs kNN 8.5 points and does nothing measurable to logreg.

**Mirroring is the one normalization both models genuinely need** (−3.8pp and −3.3pp). A third of
the synthetic signers are left-handed, and without canonicalizing handedness the model has to learn
every letter twice from half the data.

**Rotation, orientation and world depth are not currently earning their place.** All three land
within about a point of zero, and logreg is actually *better* without the rotation step. That is a
real finding and an uncomfortable one: those dimensions were added on the reasoning that global
hand angle separates G/H/P/Q, but on this data they mostly encode how a signer happened to be
holding their wrist, which is exactly the kind of signer-specific detail a grouped split punishes.

### Honest limitations of these numbers

- **The table above is synthetic.** It is generated by `src/lib/synth.js` from a kinematic hand
  model and describes that generator, not American Sign Language. It exists so the pipeline can be
  built, tested and run in CI before any hands are recorded. Real numbers require real capture.
- **The heuristic baseline is understated here.** It was tuned against real MediaPipe output, and
  the synthetic generator does not reproduce MediaPipe's quirks, so 54% on synthetic data is not a
  fair statement about how it performs on real hands.
- **J and Z are out of scope** for every static model here — they require motion, and are handled
  by the dynamic path (`src/vision/dynamic.js`) or not at all.

### Failure analysis

The confusion matrix concentrates almost entirely in two pairs, and both are structural rather
than fixable by more training data:

- **A → S (58–68% of all A samples, depending on model).** A and S are the same closed fist; the only difference is
  where the thumb sits — alongside the curled fingers versus across the front of them. The thumb is
  the most-occluded landmark on a fist, so the signal separating them is exactly the signal the
  camera is worst at seeing. Both models collapse toward S, the more common shape in the training
  split.
- **U → V (4% for logreg, 20% for kNN).** Identical finger extension; the difference is spread angle, which is
  continuous rather than categorical. Where one signer's U ends and another's V begins is genuinely
  ambiguous, and a model trained on four signers has no principled place to put that boundary.

The world-landmark depth cue was added specifically to break the fist-family ties, and the ablation
shows it currently contributes roughly nothing (±1pp). That is a negative result about the current
implementation, not evidence that depth is unusable — MediaPipe's metric z is noisy, and a single
scalar (`worldThumbDepth`) is a thin summary of it. The next thing worth trying is the full
world-landmark vector rather than one derived number.

## Testing

`npm test` runs Vitest over the pure pipeline modules with no camera required:

- **Feature invariance** — normalized landmarks are stable under translation and scale.
  (This suite caught a real wrist-aliasing bug during development.)
- **Gate/debounce** — a token emits only after a stable hold; no flicker double-emits;
  deliberate double letters still work.
- **Pipeline replay** — a synthetic prediction stream flows gate → assembler → cleanup
  deterministically ("HI" + gap + "YOU" → `Hi you.`).
- **Assembler, cleanup, KNN** — fingerspelling merge, grammar rules, nearest-exemplar match.
- **Splitting** — a group never spans two splits, no sample is lost, ungrouped data is refused
  rather than silently grouped, and fewer than three groups is an error rather than a bad split.
- **Leakage** — the claim that random splitting inflates accuracy is *measured*, not asserted:
  same data, same model, only the split changes. If the random split ever stops beating the
  grouped one, either the generator has lost its per-signer character or the grouping has stopped
  being enforced, and both should fail a build.
- **Logistic regression** — learns a separable problem, drives loss down, is reproducible for a
  seed, produces a distribution summing to 1, abstains when nothing is confident, survives a
  zero-variance feature, and round-trips through JSON.
- **Featurization** — the default path is byte-identical to the un-optioned call (so the ablation
  switches cannot silently change what the app does), and each switch demonstrably changes the
  vector.

CI regenerates the synthetic dataset and runs the full `split → train → eval → ablate` path on
every push, so a change that breaks the pipeline fails the build rather than being discovered
months later.

## Tech

Vite · vanilla JS · [`@mediapipe/tasks-vision`](https://developers.google.com/mediapipe)
HandLandmarker · Web Speech API · IndexedDB · Inter. Static and client-only — no backend.

## Ethics

Sign languages are real languages belonging to real communities. Any bundled vocabulary beyond
fingerspelling should be sourced with Deaf-community input and credited. This project is an
accessibility aid built with that respect in mind, not a replacement for human interpreters.

See **[DESIGN.md](DESIGN.md)** for the full product spec, architecture, and rationale.
