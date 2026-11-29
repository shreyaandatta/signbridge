# Signbridge — Product & Design Spec (v2)

> A real-time sign-language communication aid: it watches signs through the camera and
> turns them into on-screen text, and turns a hearing person's speech into captions back —
> a two-way bridge for conversation. This document is the product definition, the honest ML
> scope, the platform strategy, the full UX, and the visual system. Hand it to a build
> session as the source of truth.
>
> **Visual system:** "Morflax — porcelain gallery, one blue spark" (monochrome porcelain
> canvas under a near-black nav, a single cobalt accent rationed to one filled action per
> view, engineered Inter type, pill buttons, soft-shadow rounded cards). Rationale in §9.
>
> **v3 changes:** revamped the visual system from "Air" to "Morflax" (§9, §19) — same product,
> same accessibility discipline, a monochrome-plus-one-cobalt gallery look instead of the sky
> canvas. All reading surfaces still guarantee WCAG contrast.
>
> **v2 changes:** added platform & distribution strategy (§4), split the speech pipeline out
> with an honest account of Web Speech API privacy (§7), recognition state machine + error
> states (§8), concrete performance budgets (§11), model/data versioning (§14), and a
> testing strategy (§15). Fixed v1's privacy inconsistency: mic captions via Web Speech are
> *not* guaranteed on-device — the copy and roadmap now reflect that.

---

## 0. Positioning & intent
Portfolio flagship for **Shreyaan Datta** (3rd-year CSE, Summer 2027 SWE internships), built
to a **shippable, industry-grade** bar: real accessibility value, real ML pipeline, real
polish. It must read as a *product*, not a demo — because accessibility software is judged
on trust and craft, not novelty.

## 1. Mission
Lower the everyday communication barrier between people who sign and people who don't —
without an interpreter, without special hardware, privately, on any device with a camera.

## 2. The honest scope (read first — this is the professional core)
Sign languages (ASL, ISL, etc.) are **full natural languages** with their own grammar and
regional variation. "Point a camera and get perfect English" is **not a solved problem** and
claiming it would be dishonest and harmful. So Signbridge is scoped as an **assistive
communication aid**, not a universal translator:

- **What it does:** recognizes a **defined, extensible vocabulary** — the fingerspelling
  alphabet plus a set of common signs/phrases — and assembles recognized tokens into text,
  with optional grammar smoothing. Plus **speech-to-caption** for the other direction.
- **What it does NOT claim:** full continuous-signing translation with correct grammar for
  any signer. We never overstate this — in the UI and the README.
- **The differentiator:** **"Teach a sign"** — users record their own signs on-device
  (few-shot), so the vocabulary grows to fit *them* and sidesteps the scarce-dataset problem.
  This is what makes it feel personal, inclusive, and genuinely usable.

Default sign set: **ASL fingerspelling** (best public data) + a starter word set. Make the
sign set **pluggable** so **ISL** (relevant for India / SIH / social impact) can ship as a
second pack. State the active language in the UI at all times.

## 3. Users & use cases
**Primary personas**
- *Deaf / hard-of-hearing signer* who wants to be understood by non-signers in a quick
  exchange (shop, reception desk, classroom).
- *Hearing non-signer* who wants to communicate back — reads the signer's text, replies by
  voice which becomes captions.
- *Learner* practicing fingerspelling/vocabulary with instant feedback.

**Core use cases**
1. Quick two-way conversation at a counter/desk.
2. Practice & self-check while learning signs.
3. Personalizing the app by teaching it your own signs.

**Explicit non-goals:** medical/legal interpretation, emergency reliance, replacing human
interpreters. Say so in onboarding.

## 4. Platform & distribution strategy
The industry-standard question to settle *before* building: **where does this run, and how
does it reach people?**

### 4.1 Decision: web-first, installable, native Mac app as a later tier
1. **Tier 0 — Web app (the product).** Static, client-only site (Vercel / GitHub Pages).
   Zero install, works at a counter on whatever device is present — which *is* the use case.
   All inference on-device via WASM/WebGL. This is also the strongest portfolio artifact:
   one link, works everywhere.
2. **Tier 1 — Installable PWA.** Manifest + service worker: offline model caching, "Add to
   Dock" on macOS, home-screen install on mobile. Cheap to add, makes "works offline,
   private" tangible.
3. **Tier 2 — Local macOS app (Tauri 2).** A signed, notarized `.dmg` proves platform
   breadth and unlocks *truly* on-device speech (see §7). Not required for the portfolio
   MVP; scoped so it's an additive wrapper, not a fork.

**Why not native-first:** the audience is "any device at the counter." A Mac-only app
shrinks reach to near zero for the core scenario. Web-first with a native tier is how
products like this actually ship.

### 4.2 Browser support matrix (test targets)
| Capability | Chrome / Edge | Safari (macOS/iOS) | Firefox |
|---|---|---|---|
| `getUserMedia` camera | ✅ (HTTPS required) | ✅ | ✅ |
| MediaPipe tasks-vision (WASM+WebGL) | ✅ | ✅ (slower on older devices) | ✅ |
| TF.js WebGL backend | ✅ | ✅ | ✅ |
| `SpeechRecognition` | ✅ (**cloud-processed** — see §7) | ✅ `webkit`-prefixed (Apple dictation) | ❌ |
| PWA install | ✅ | "Add to Dock" (Sonoma+) / home screen | limited |

Support policy: **Chrome/Edge and Safari latest are first-class; Firefox gets sign→text but
falls back to typed replies** (no speech API). Feature-detect everything; never show a dead
mic button — show why, and the fallback.

### 4.3 macOS app track (Tier 2) — what an expert plans up front
- **Wrapper: Tauri 2** (10–20 MB, system WKWebView) over Electron (~150 MB). Trade-off
  accepted: WKWebView = Safari engine, so the web app must already be Safari-clean (§4.2
  forces this anyway).
- **Known WKWebView gaps, planned for:** `SpeechRecognition` is **not exposed** in
  WKWebView — and note Electron wouldn't save us (Chrome's implementation needs Google API
  keys Electron doesn't ship). Either wrapper needs a real speech path: a small Tauri plugin
  bridging **`SFSpeechRecognizer` with `requiresOnDeviceRecognition = true`** — which makes
  the Mac app the *most* private variant — or a whisper.cpp sidecar.
- **Permissions & shipping checklist:** `NSCameraUsageDescription` /
  `NSMicrophoneUsageDescription` in Info.plist; Hardened Runtime with camera + audio-input
  entitlements; Developer ID signing; notarization (`notarytool` + staple); `.dmg`
  distribution; Tauri updater with a signed manifest. (App Store would additionally require
  App Sandbox — out of scope.)
- **Native touches that justify the tier:** menu-bar quick-launch into a conversation
  window; Retina-aware camera surface; system text-size respect.

## 5. Feature set
**MVP (Tier 0 — must ship)**
- Live camera recognition of fingerspelling + starter word set → running text output.
- Large, high-legibility **caption surface** with word-by-word build-up and a confidence cue.
- **Speech-to-caption** for the hearing side (Web Speech API where available, honestly
  labeled — §7) → the conversation is two-way. Typed-reply fallback everywhere.
- **Transcript**: the running conversation, copyable/clearable.
- Camera processing 100% on-device; camera frames never leave the device (privacy is a
  feature, state it — and state the speech caveat, §7).
- Full accessibility (§13) and a calm, guided onboarding that sets honest expectations.

**Tier 1**
- **Teach a sign**: record N samples of a custom sign → on-device classifier update → it's
  recognized immediately. Manage your personal sign library (export/import — §14).
- Grammar/cleanup pass: optional post-processing that assembles tokens into a natural
  sentence (rules first; optional LLM cleanup as a toggle, clearly labeled and off by default).
- Sign-set packs (ASL / ISL), language switcher.
- Adjustable recognition sensitivity & hold-time.
- PWA install + offline model caching.

**Tier 2 (stretch)**
- Conversation mode UI (two-sided chat: signer text vs speaker captions).
- **On-device speech engine** (Whisper via transformers.js/WebGPU in browser;
  SFSpeechRecognizer or whisper.cpp in the Mac app) — removes the cloud-speech caveat.
- Export/share transcript; save phrases as shortcuts.
- macOS app (§4.3); Capacitor wrapper for iOS/Android if warranted.
- Multi-hand / two-hand ISL signs (MediaPipe Holistic).

## 6. Recognition pipeline (sign → text — the technical heart)
```
Camera frame
  → MediaPipe (Hands, or Holistic for hands+face+pose on two-hand/expressive signs)
  → landmark feature vector  (normalize: translation/scale invariant; relative to wrist/pose)
  → temporal buffer (sliding window for dynamic/motion signs; single-frame for static)
  → classifier (TF.js) : static signs = MLP on frame features;
                         dynamic signs = small temporal model (GRU/1D-CNN) over the window
  → confidence gate + debounce (only emit a token when stable for T ms and above threshold)
  → token stream → text assembler (spacing, fingerspelling→word merge)
  → optional grammar/cleanup (rules; LLM toggle) → caption surface + transcript
```
- **Static vs dynamic:** letters are mostly static poses; many words are motion — handle both.
- **Temporal smoothing is what makes it feel professional** — no flickering, no double-emits.
- **Teach-a-sign** uses the same feature extractor + on-device few-shot (store exemplars /
  fine-tune the small head), so no server round-trip and no privacy cost.
- The pipeline is **replayable**: it accepts recorded landmark streams as input, not just
  live camera — this is what makes it testable (§15).

## 7. Speech pipeline (speech → captions) — and the privacy truth
The convenient API and the honest privacy story are in tension. An expert names it instead
of hand-waving:

- **Chrome/Edge `SpeechRecognition` sends mic audio to Google's speech service.** It is
  low-effort and high-quality, but it is **not on-device**.
- **Safari's** implementation uses Apple's dictation (on-device on modern hardware, but not
  contractually guaranteed). **Firefox has none.**
- Therefore the UI copy is: *"Camera never leaves this device. Speech captions use your
  browser's speech service, which may process audio in the cloud — you can always type
  instead."* Shown at mic-permission time and in Settings. No "100% private" claim on the
  speech side until Tier 2.
- **Roadmap to true on-device speech (Tier 2):** Whisper via transformers.js (WebGPU) as an
  opt-in engine in the browser; `SFSpeechRecognizer(requiresOnDeviceRecognition: true)` or
  whisper.cpp in the Mac app. Settings shows which engine is active and where audio goes.

**Implementation notes:** interim results render live (dimmed) and finalize into the
transcript; auto-restart recognition on `onend` (Chrome stops after silence); feature-detect
and fall back to a typed-reply input, never a dead control; mic-permission denial gets the
same forgiving UX as camera (§8.2).

## 8. Screens, flows & states
### 8.1 Information architecture
1. **Onboarding (3 short steps):** what it is, the honest "assistive aid, curated vocabulary"
   expectation, camera+mic permission with the plain-language privacy note (§7 copy), pick
   language pack.
2. **Translate (home):** live camera (dimmed) + large caption surface + running transcript +
   a mic toggle for the speech side + primary controls. This is where users live.
3. **Teach a sign:** guided recording of a custom sign (countdown, N takes, review, name it,
   save). Manage personal signs.
4. **Transcript / history:** the conversation log; copy, clear.
5. **Settings:** language pack, sensitivity, hold-time, grammar-cleanup toggle, LLM toggle
   (off by default, explained), speech-engine status, accessibility options (text size,
   high-contrast, reduce motion), camera device.

**Key flow — quick conversation:** open → Translate → sign; words appear large → tap mic to
reply by voice; captions appear → both sides readable in the transcript.

### 8.2 Recognition state machine (build this explicitly, don't improvise it)
```
BOOT → PERMISSION{prompt, granted, denied, unavailable}
     → LOADING(landmarker + classifier, with progress)
     → READY
READY:  NO_HAND ⇄ TRACKING
TRACKING → CANDIDATE(label, confidence, stability-timer)
CANDIDATE → EMIT(token) → COOLDOWN → TRACKING     (debounce: no double-emits)
any state → ERROR(recoverable) → READY            (or PERMISSION if revoked)
```
Every state has a visible UI expression (Cobalt = active/listening; §9). The signer
must always be able to tell *what the app thinks is happening*.

### 8.3 Error & edge states (each gets designed UI, not a toast)
| State | UI response |
|---|---|
| Camera permission denied | Full-card plain-language guidance with per-browser re-enable steps; app never dead-ends |
| No camera device | Explain + offer speech/typed side only |
| Model fetch fails (offline first visit) | Retry card; after first visit, service worker serves cached models |
| Sustained low FPS (< 15) | Auto-drop camera resolution / frame-skip; one-line notice, not a modal |
| Mic denied / no speech API | Typed-reply input surfaces automatically; mic control explains why it's off |
| Tab hidden / app backgrounded | Pause inference (battery, privacy); resume cleanly |
| Poor tracking (low landmark confidence sustained) | Gentle hint: lighting / framing / distance |

## 9. Visual system — "Morflax", and why it fits
**Why Morflax (over the other installed themes):** an accessibility/communication tool must
feel **calm, trustworthy, and maximally legible**, and it should read as a *product*, not a
demo. Morflax's monochrome porcelain gallery — a crisp white canvas, a single near-black nav
bar, graded grays for every border and label, and **exactly one cobalt spark** rationed to the
primary action — gives the app a quiet, engineered confidence. Colour is a signal, not
decoration: the one blue is where the user acts, so the interface never competes with the
recognized words. (Rejected: neon = too playful; finance serif = wrong domain; dark "command
center" = cold; Air sky-canvas = warm but its low-contrast canvas fights an accessibility
product's need for maximal legibility, and its frosted glass is fussier than Morflax's clean
surfaces.)

**Responsible application:** all reading surfaces (captions, transcript, controls) sit on
**Porcelain white / Bone**, with text in **Ink `#171718`**, guaranteeing WCAG AA/AAA contrast.
Cobalt is never used as a large fill or a background — only as one button, one active state, or
a small indicator — so it can never wash out a reading surface. The High-Contrast mode darkens
the grays further (§13).

### 9.1 Color roles (Morflax tokens)
| Token | Value | Use in Signbridge |
|-------|-------|-------------------|
| Cobalt Spark | `#298ef5` | **The sole accent** — the one filled CTA per view ("Send to transcript", "Capture", "Copy", onboarding "Next"), active mic state, active nav link, confidence dot, hold-timer fill, landmark overlay |
| Obsidian Bar | `#333333` | The top navigation bar only — the dark anchor over the light canvas |
| Ink | `#171718` | Headings, the large recognized word, transcript/caption body |
| Carbon | `#25282b` | Camera-stage background, icon strokes |
| Smoke | `#7c7e83` | Helper/secondary text, eyebrow labels, nav links |
| Ash | `#a3a7ad` | Tertiary text, the *low-confidence* dot, disabled states |
| Frost | `#e5e7eb` | Hairline borders, dividers, ghost-button outlines |
| Bone | `#f5f5f7` | Settings rows, sign-list tiles, subtle elevation |
| Porcelain | `#ffffff` | Page canvas, card fills, button fills |
| Lavender Wash | radial `#dfe1f0→#aeb1cc` | Onboarding hero background **only** |

Keep Morflax's rule: **monochrome plus one cobalt.** Confidence stays inside the system —
**cobalt = confident, ash = low** (no green/amber second hue), which is cleaner than Air's
status-pair exception. Reduce colour reliance further with opacity/scale where possible.

### 9.2 Typography (Inter does everything)
- **Recognized word (hero):** Inter **weight 600**, very large (`clamp(3rem, 11vw, 4.5rem)`),
  uppercase, tight `-1.8px` tracking — "engineered, not typed". The star of the screen. (This
  replaces Air's Oswald compressed; Morflax's discipline is one typeface, tightly tracked.)
- **Captions / transcript:** Inter 400 at the reading size (20px, user-scalable).
- **Section titles:** Inter 600, 24–36px, negative tracking.
- **Eyebrow labels** (e.g. onboarding kicker, "who" tags, language pack): Inter 500, 12px,
  **uppercase, `0.05em`** — the Rogan treatment. Replaces Air's Dancing Script warmth moment.
- Line-heights: 1.1 display/headings, 1.5 body.

### 9.3 Components (Morflax spec, applied)
- **Primary CTA (the one cobalt fill):** background Cobalt, white text, **9999px pill**,
  `12px 24px`, `--shadow-md`. Exactly one per view.
- **Ghost buttons (default):** transparent/porcelain fill, 1px Frost border, Ink text, pill.
  Everything that isn't the primary action ("Letter", "Space", "Start speech", "Back").
- **Cards:** Porcelain or Bone, **24px radius** (16px for small tiles), 1px Frost border or
  none; floating surfaces (caption card, onboarding card) use `--shadow-xl` — **soft shadows,
  not frosted glass** (the one place Morflax differs most from Air).
- **Inputs / selects:** Porcelain, 12px radius, 1px Frost border, cobalt focus ring.
- **Toggles:** pill; off = Frost track + Ash knob; on = Cobalt track + Porcelain knob.
- **Listening indicator:** the mic button fills Cobalt (`.btn--on`) while active; the state
  chip's dot pulses cobalt. Respect `prefers-reduced-motion`.
- Spacing on the 4px system (24px element gap, 24px card padding, 80px section gap).

### 9.4 Layout
- **Nav:** a single sticky Obsidian bar — brand wordmark (white Inter 600), language-pack
  eyebrow, and the four screen links; the active link is cobalt. Never duplicated to a sidebar.
- **Translate screen:** a rounded, shadowed **dark Carbon camera stage** (landmarks overlaid in
  cobalt); below it, distinct **Porcelain caption card** (big current word + sentence + the one
  cobalt "Send"); below that, the reply/speech card. Clean vertical rhythm, no overlap.
- **Onboarding:** full-bleed Lavender Wash hero with a floating Porcelain card.
- Centered max-width bands, generous vertical gaps, content-first.

## 10. Technical architecture
- **Stack:** Vite + vanilla JS (or lightweight React if state grows). MediaPipe
  `@mediapipe/tasks-vision` (HandLandmarker / Holistic), TensorFlow.js for the classifier,
  Web Speech API for speech (behind a feature-detected adapter so on-device engines can slot
  in later — §7). Static, client-only. No backend for Tier 0/1.
- **File structure**
```
signbridge/
  index.html
  package.json
  public/
    models/packs/            # versioned classifier packs per language (see §14)
      asl-fingerspelling/1.0.0/{model.json, weights.bin, labels.json, meta.json}
  src/
    main.js                  # app shell + routing between screens
    vision/
      landmarker.js          # MediaPipe setup + per-frame landmarks
      features.js            # normalize landmarks → feature vectors (invariant)
      recognizer.js          # TF.js classify + temporal window + confidence gate/debounce
      states.js              # §8.2 state machine
    teach/
      recorder.js            # capture exemplars, on-device few-shot update
      signLibrary.js         # personal sign storage (IndexedDB, versioned schema)
    speech/
      engine.js              # adapter interface: webSpeech now, whisper/native later
      captions.js            # interim/final caption handling, auto-restart
    text/
      assembler.js           # tokens → text; fingerspelling merge
      cleanup.js             # rules grammar; optional LLM toggle
    ui/                      # screens: onboarding, translate, teach, transcript, settings
    theme/morflax.css        # Morflax design tokens (appendix §19) + components
    a11y.js                  # text scaling, high-contrast, reduce-motion wiring
  fixtures/                  # recorded landmark streams + video fixtures for tests (§15)
  scripts/eval.mjs           # npm run eval → per-class metrics + confusion matrix
  README.md
  DESIGN.md                  # this file
```
- **Design tokens:** the Morflax `:root` custom properties (§19) live in `theme/morflax.css`;
  build every component from tokens — no hard-coded colors.

## 11. Performance budgets (numbers, not vibes)
| Budget | Target |
|---|---|
| Recognition loop (camera→landmark→classify) | ≥ 20 FPS on a 2019-class laptop; ≥ 15 FPS mid-range phone |
| Sign held → caption rendered | ≤ 350 ms beyond the configured hold-time |
| Speech interim caption latency | ≤ 500 ms |
| First interactive (cold, 4G) | < 4 s; models load with visible progress |
| Repeat visits | landmarker WASM + models served from service-worker cache |
| App JS bundle (excl. WASM/models) | < 250 KB gz; lazy-load teach/settings routes |
| Memory | `tf.tidy`/dispose per frame; heap stable over a 10-min session |

- Run MediaPipe in `VIDEO` mode; keep the classifier small; inference off the main thread
  where possible; cap the temporal window.
- Device profiles: lower resolution/FPS on mobile; frame-skip governor under thermal/FPS
  pressure (§8.3). Always `dispose()` models on screen change.
- Confidence gate + debounce prevent jitter *and* reduce wasted inference.
- Dev-only HUD (FPS, inference ms, confidence) behind a query flag — this is how the
  budgets get verified, and it demos well.

## 12. Privacy, ethics & inclusivity (non-negotiable for this domain)
- **Camera: on-device, always.** Frames are processed in WASM/WebGL and never transmitted.
  Say this plainly in onboarding and settings.
- **Speech: honest, per §7.** Browser speech services may be cloud; the UI says so at the
  moment it matters (mic permission) and offers the typed fallback. True on-device speech is
  the Tier 2 roadmap, and the Settings screen always shows which engine is active.
- **Personal signs never leave the device** (IndexedDB; export is a user-initiated local
  file). If any cloud feature is ever added (e.g. LLM cleanup), it is **opt-in, explained,
  and off by default.**
- **Honest framing everywhere:** "assistive aid," "recognizes a set vocabulary," never
  "translates any sign." No emergency/medical reliance claims.
- **Community respect:** sign languages are real languages; involve/credit Deaf-community
  guidance for any bundled sign set; get sign data ethically. Note this in the README.
- **No dark patterns**, no analytics that fingerprint, no selling the "accessibility" angle
  cynically. Craft = respect.

## 13. Accessibility compliance (the app must model what it preaches — WCAG 2.2 AA, aim AAA)
- [ ] All text ≥ AA contrast (AAA for the caption surface). Ink-on-Porcelain guarantees this.
- [ ] User-scalable text (up to 200%) without breaking layout; a built-in size control.
- [ ] Full keyboard operability; visible focus rings (Cobalt Spark).
- [ ] Screen-reader labels on every control (`aria-label`, live regions for captions/transcript
      via `aria-live="polite"`).
- [ ] `prefers-reduced-motion` respected (no pulsing/animation when set).
- [ ] High-contrast mode toggle; never rely on color alone (confidence also shown as text/opacity).
- [ ] Captions never auto-dismiss faster than readable; transcript is the durable record.
- [ ] Clear, forgiving permission + error states (§8.3) verified by an actual denied-permission run.

## 14. Data, models & versioning (what separates a product from a demo)
- **Sign packs are versioned artifacts:** `packs/<pack-id>/<semver>/` containing
  `model.json`, `weights.bin`, `labels.json`, and `meta.json` (training-data provenance,
  license, eval metrics, date). The app pins a pack version; label maps are part of the
  contract — never reorder labels within a version.
- **Personal sign library:** IndexedDB with an explicit schema version and forward
  migrations; export/import as a local JSON file (user-owned backup — also the answer to
  "cleared my browser data").
- **Transcripts are ephemeral by default** (privacy): session-only unless the user
  explicitly copies/exports. Nothing auto-persists conversation content.
- **Eval set is a first-class artifact:** held-out samples per pack, never trained on, so
  the README's accuracy claims (§17) are reproducible via `npm run eval`.

## 15. Testing & QA strategy
- **Unit (Vitest):** `features.js` invariance properties (translate/scale a landmark set →
  same vector); `assembler.js` fingerspelling-merge cases; gate/debounce logic driven by
  synthetic token streams (flicker in → single token out).
- **Pipeline replay:** recorded landmark-stream fixtures (`fixtures/`) piped through
  recognizer→assembler deterministically — full pipeline coverage in CI with no camera.
- **Model eval:** `npm run eval` outputs per-class precision/recall + confusion matrix;
  the README publishes these numbers (honesty as a feature, §2).
- **E2E (Playwright, Chromium):** fake camera via `--use-fake-device-for-media-stream` +
  `--use-file-for-fake-video-capture` (y4m fixture); permission-denied flows; a full
  keyboard-only journey.
- **Accessibility:** axe checks in CI; manual VoiceOver + 200% text-size pass before any
  release tag.
- **Manual device matrix per release:** latest Chrome + Safari on macOS, Firefox (fallback
  behavior), one Android phone, one iPhone.

## 16. Acceptance criteria (definition of done — Tier 0)
- [ ] `npm install && npm run dev` runs clean; unit + replay + axe tests green in CI.
- [ ] Camera recognizes the full fingerspelling alphabet + starter words with stable,
      non-flickering output within the §11 FPS/latency budgets.
- [ ] Recognized word renders large (Inter 600, tight tracking) on a Porcelain caption card;
      running transcript builds below.
- [ ] Mic toggle produces live speech captions (interim + final) into the transcript;
      typed-reply fallback works where speech is unavailable (Firefox).
- [ ] Onboarding sets honest expectations + the §7 privacy disclosure; camera *and* mic
      permission denial both land on designed guidance states (§8.3).
- [ ] Works in Safari, not just Chrome (this also keeps the Tier-2 Mac app viable, §4.3).
- [ ] Meets the §13 accessibility checklist (verified with a screen reader + keyboard-only pass).
- [ ] Strictly the Morflax system: tokens only, one cobalt fill per view, no stray colors,
      soft-shadow rounded cards, pill buttons.
- [ ] README: mission, honest scope, stack, how to run, accessibility statement,
      reproducible accuracy numbers from `npm run eval`, demo GIF, Mermaid pipeline diagram.

## 17. Success metrics (frame these in the README/portfolio)
- Recognition accuracy on the supported vocabulary (report it honestly, with the test set).
- Median gesture→text latency (from the dev HUD, on named hardware).
- Time-to-first-successful-conversation in onboarding.
- Accessibility audit pass (axe/Lighthouse a11y score ≥ 95).

## 18. Risks & mitigations
- *Overclaiming translation quality* → scope + copy discipline; "assistive aid," measured claims.
- *Speech privacy caveat undermines the "private" story* → disclose plainly (§7), typed
  fallback, on-device engine on the roadmap; camera story stays absolute.
- *Browser divergence (Safari quirks, Firefox gaps)* → support matrix (§4.2) is a test
  target, not a hope; feature-detect + designed fallbacks (§8.3).
- *WKWebView gaps sink the Mac app* → known and planned (§4.3): native speech plugin;
  Safari-clean web app is a Tier-0 gate.
- *Scarce/insensitive sign data* → default to fingerspelling (good data) + Teach-a-sign;
  source any bundled words ethically with community input.
- *Real-time jitter* → temporal smoothing + confidence debounce + explicit state machine.
- *Accessibility hypocrisy* → §13 is a hard gate, tested, not optional.
- *Lighting/skin-tone/background bias* → normalize features, test across conditions and skin
  tones; document limitations openly (this honesty is itself professional).

## 19. Appendix — Morflax design tokens (in theme/morflax.css)
```css
:root {
  /* Colors — monochrome + one cobalt */
  --color-cobalt-spark: #298ef5;   /* the sole accent — one filled action per view */
  --color-obsidian-bar: #333333;   /* nav bar only */
  --color-ink: #171718;            /* headings, hero word, body text */
  --color-carbon: #25282b;         /* camera stage, icon strokes */
  --color-smoke: #7c7e83;          /* secondary text, eyebrows, nav links */
  --color-ash: #a3a7ad;            /* tertiary text, low-confidence dot, disabled */
  --color-frost: #e5e7eb;          /* hairline borders, dividers, ghost outlines */
  --color-bone: #f5f5f7;           /* rows, tiles, subtle elevation */
  --color-porcelain: #ffffff;      /* canvas, card fills, button fills */
  --gradient-lavender-wash: radial-gradient(64.38% 210.53% at 35.62% 50%, #dfe1f0 0%, #aeb1cc 100%); /* onboarding hero only */

  /* Fonts — Inter does everything; "Rogan" = Inter + uppercase + 0.05em */
  --font-inter: 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;

  /* Type scale (rem so the a11y text-scale control multiplies the root) */
  --text-caption: 0.75rem;    --leading-caption: 1.4;   --tracking-caption: 0.6px;
  --text-body-sm: 0.875rem;   --leading-body-sm: 1.43;
  --text-body: 1rem;          --leading-body: 1.5;
  --text-reading: 1.25rem;    /* caption/transcript reading size */
  --text-subheading: 1.25rem; --tracking-subheading: -0.2px;
  --text-heading-sm: 1.5rem;  --tracking-heading-sm: -0.24px;
  --text-heading: 2.25rem;    --tracking-heading: -0.36px;
  --text-heading-lg: 3rem;    --tracking-heading-lg: -1.2px;
  --text-display: 4.5rem;     --leading-display: 1;     --tracking-display: -1.8px;

  /* Weights (Inter maxes at 600 in Morflax) */
  --fw-regular: 400; --fw-medium: 500; --fw-semibold: 600;

  /* Spacing (4px base) */
  --spacing-4:4px; --spacing-8:8px; --spacing-12:12px; --spacing-16:16px;
  --spacing-20:20px; --spacing-24:24px; --spacing-32:32px; --spacing-40:40px;
  --spacing-48:48px; --spacing-80:80px; --spacing-112:112px;

  /* Radius — three tiers; never 0/4/8 */
  --radius-tags:12px; --radius-smallcards:16px; --radius-cards:24px; --radius-buttons:9999px;

  /* Layout */
  --section-gap:80px; --card-padding:24px; --element-gap:24px;

  /* Depth = soft shadow, not blur */
  --shadow-md: rgba(0,0,0,0.1) 0px 10px 15px -3px, rgba(0,0,0,0.1) 0px 4px 6px -4px;
  --shadow-xl: rgba(0,0,0,0.25) 0px 25px 50px -12px;
}
```
**Component reminders:** exactly **one** cobalt-filled pill per view; every other button is a
ghost (Frost outline, Ink text). Cards = Porcelain/Bone, 24px radius (16px small), soft shadow
for floating surfaces — **no frosted glass**. Inputs = Porcelain, 12px radius, cobalt focus
ring. Nav = Obsidian, active link cobalt. Never put cobalt on a large fill or a reading surface.

---
### Notes for the implementing model
- Ship **Tier 0 to a real, accessible, trustworthy bar** — this is the portfolio centerpiece.
- Honesty is a feature: scope copy, privacy notes (including the §7 speech disclosure), and
  measured claims are part of "done."
- Build the §8.2 state machine and §8.3 error states explicitly — they are the difference
  between "demo" and "product."
- Build strictly from Air tokens; verify contrast on every reading surface.
- Test in Safari as well as Chrome; run the fixture-replay tests and `npm run eval` before
  calling recognition done.
- Keyboard-only and screen-reader passes are release gates, not nice-to-haves.

---

# Post-build review & improvement plan (July 2026)

The spec above was the build brief. This section is the honest critique of what shipped,
and the forward roadmap in three tiers.

## R1. Where the project stands

Tier 0 shipped with more rigor than planned: fingerspelling recognition with a geometric
classifier, world-landmark thumb-depth disambiguation for the fist family, Teach-a-sign
(KNN over exemplars in IndexedDB), dynamic phrase gestures via Holistic (YES/NO/WHY/WHO/
WHAT), speech-to-caption with honest privacy labelling, a `#/capture` data tool, an eval
harness with confusion matrices, 11 test files, and a full a11y pass (~3,000 lines).

## R2. Critique — honest assessment

**What's genuinely strong**
- The most *professionally scoped* project in the portfolio. The honest-scope section,
  the speech-privacy disclosure, and the ethics note are exactly what accessibility
  reviewers and thoughtful interviewers look for.
- Measured, not vibed: `#/capture` → `npm run eval` → per-class precision/recall/F1 and
  a confusion matrix is a real ML-engineering loop, and the world-landmark calibration
  story (`WORLD_FRONT_SIGN`) shows debugging depth.
- The best test suite of the four projects (gate/debounce, pipeline replay, feature
  invariance — one suite caught a real wrist-aliasing bug).

**What's holding it back**
1. **Not in git, not deployed, no demo media.** The strongest engineering story in the
   portfolio is currently invisible. Fix before anything else.
2. **The eval report is a synthetic smoke run.** `eval-report.md` (417 bytes) isn't from
   real hands. Until you record a real dataset at `#/capture` and publish real F1
   numbers, the headline feature ("measured recognition") is a promise, not a result.
3. **The Tier-1 trained head doesn't exist yet.** The geometric classifier is honest,
   but its accuracy ceiling is real; the spec's own roadmap (TF.js head) is the obvious
   next depth move — and "trained and shipped an on-device model" is a much stronger
   LinkedIn line than "hand-tuned heuristics."
4. **J and Z are punted.** They're *dynamic* letters and you already built a dynamic
   gesture engine for phrases — the machinery to fix the alphabet's two gaps exists.
5. **One-way voice.** The signer's text is silent; the hearing person must read the
   screen. Speech synthesis for the caption surface is a small feature with big
   product impact.

## R3. Improvements — three tiers

### Tier A — Ship it (days; do first)
- [ ] `git init` + GitHub + Vercel deploy; live URL in README + LinkedIn.
- [ ] **Record a real dataset** at `#/capture` (your own hands, varied lighting), run
      `npm run eval`, and put the *real* per-class F1 table + confusion matrix in the
      README. This single act upgrades the whole project from claim to evidence.
- [ ] Demo GIF: fingerspell "HELLO", watch it assemble; plus a phrase-gesture clip.
- [ ] CI running `npm test` + the synthetic eval smoke.

### Tier B — Depth (2–3 weeks; the ML upgrade)
- [ ] **Train the Tier-1 classifier head**: a small MLP over the existing normalized
      features (TF.js or export to ONNX), trained on your captured dataset; A/B it
      against the geometric classifier with the same eval harness and publish both
      scores. This is the highest-value interview story available in this portfolio.
- [x] **J and Z via the dynamic engine** — trajectory templates over the temporal
      window, completing the alphabet. *(Done — J = I-hand hook with a forehead-start
      veto against WHY; Z = index zigzag (≥2 horizontal reversals + net drop); emit as
      single-letter tokens the assembler merges like any letter. Covered by synthetic
      trajectory + cross-confusion tests.)*
- [x] **Speak button / auto-speak** for assembled text (SpeechSynthesis API) — closes
      the communication loop. *(Done — ghost Speak button on the caption bar, off-by-
      default auto-speak on sentence commit in Settings, speech cancelled on screen
      exit.)*
- [ ] **ISL fingerspelling pack** as the pluggable second language the spec promised —
      strong SIH/India relevance.

### Tier C — Flagship (stretch; genuinely hard)
- [ ] **Continuous word-level recognition** on a small WLASL subset with a temporal
      model (streamed landmark sequences → transformer/TCN head, still on-device via
      TF.js/WebGPU) — clearly labelled experimental, keeping the honest-scope framing.
- [ ] **On-device speech-to-text** (whisper.cpp WASM / transformers.js) to remove the
      Web Speech privacy caveat — the roadmap item §7 already names.
- [ ] **PWA + mobile ergonomics** — the realistic usage context is a phone held between
      two people.
- [ ] Feedback session with Deaf/HoH users or an accessibility club; write up what
      changed as a result. User-research evidence is rarer than any model.

## R4. Definition of done for "portfolio-ready"
Live URL ✓ · real-hands eval table in README ✓ · demo GIF ✓ · CI badge ✓ · (Tier B)
trained head beating the heuristic baseline, both numbers published ✓.
