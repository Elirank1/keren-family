# SLP-AI — Build Log

## V0.1 — first vertical slice

### Assumptions
- Single-family, fully local app. No backend, no auth, no cloud (per spec).
- Seed content imported from `seed_words_he.json` (51 words across `s`/`sh`/`ts`/`ch`).
- Only `/s/` is enabled by default for both children (first vertical slice). The
  other three sounds exist in content + engine and can be enabled per child in
  the clinician settings screen.
- Parent PIN defaults to `2468`, editable under clinician settings.
- ZIP export is implemented dependency-free (store-only writer in `src/lib/zip.ts`)
  to avoid adding a compression library outside the approved stack.
- Browser TTS is intentionally NOT used as a pronunciation model. When no model
  recording exists the app shows "עוד לא הוקלטה דוגמה".

### Completed
- Scaffold: Vite + React 18 + TS strict + Tailwind + React Router + Dexie + vite-plugin-pwa.
- Domain model + types (`src/lib/types.ts`), Dexie schema v1 with migration scaffold.
- Repository layer (`src/db/repo.ts`) — UI never queries Dexie directly.
- Seed-on-first-launch with add-only re-seed that never overwrites parent edits.
- Data-driven content (`src/content/*.json`) — no words/sentences hard-coded in components.
- Pure mission engine (`src/lib/mission-engine.ts`) with deterministic seeded RNG:
  age-band filter, avoided-words filter, position mixing, ≤2 duplicates,
  model-audio preference, distinct Lavi vs Niv structures.
- Reusable recorder (`src/lib/recorder.ts` + `AudioRecorder.tsx`): feature
  detection, MIME fallback order, auto-stop at duration limits, track release on
  stop/cancel/unmount, Hebrew error states for denial / unsupported / no-device.
- Profile selection (RTL) with Lavi / Niv / siblings + parent entrance.
- Lavi Sound Arena `/s/` vertical slice: briefing → warm-up → 6 word rounds →
  boss sentence → completion (badge + real-world mission).
- Niv Animal Sound Garden `/s/` slice: greeting → listen&choose → say-it-3-times →
  star completion. No loss states, no negative feedback.
- Sibling mode: Niv word turn + Lavi sentence turn, shared family meter, separate
  attempts stored per child, one shared session referencing both. No leaderboard.
- Baseline flow per child (isolated sound + words + Lavi sentence) with manual
  rating + parent note, tagged `baseline: true`.
- Parent area (PIN-gated): dashboard (per-child stats, no comparison), model-audio
  manager (record/play/replace/delete/approve), content editor (enable/disable,
  difficulty, text/nikud, age bands, add word), clinician placeholder (full
  `ClinicianSoundConfig` editor + PIN change), export (JSON + full ZIP).
- PWA: manifest, generated service worker, app-shell precache, offline-ready.
- Accessibility: 44px targets, visible focus, reduced-motion support, RTL, semantic roles.

### Tests
- Unit/component (Vitest, 23 tests, all pass): taxonomy distinctness, mission
  engine filters/dedup/determinism/structure, attempts stay per-child, no
  auto-correctness field, blob deletion, seeding rules, RTL profile render,
  recorder-unsupported state, model-audio fallback, Niv no-negative-feedback,
  parent PIN gate.
- Playwright (6 critical flows, all pass, fake media device):
  1. Lavi `/s/` mission with a real recording → completion + persisted session.
  2. Niv simplified mission, asserts no banned negative words.
  3. Parent model audio recorded → persists across reload.
  4. Baseline recorded → persists across reload.
  5. Sibling mission → separate attempts + exactly one shared session.
  6. Export JSON has expected top-level keys.

### Validation commands
- `npm run typecheck` — passes (tsc strict, project refs).
- `npm run lint` — passes, 0 warnings.
- `npm test` — 23/23 pass.
- `npm run e2e` — 6/6 pass.
- `npm run build` — passes; PWA SW generated.

### Loop log
- Loop 1: scaffolded + implemented full slice. Fixed: `@types/node` missing;
  vitest 2 pulled a second vite (type clash) → upgraded vitest to v3 to dedupe;
  mission-meta union narrowed via typed overloads; zip Blob typing cast;
  vitest config split into `vitest.config.ts`.
- Loop 2: browser walkthrough at 390×844 — verified profile select, Lavi full
  mission (briefing→warmup→words→boss→completion), Niv full mission, parent
  dashboard, reload persistence. Mic denial in preview Chromium showed the
  graceful Hebrew error (expected).
- Loop 3: wrote tests. Fixed jsdom Blob.arrayBuffer (FileReader), flaky e2e skip
  loop (settle wait), and a baseline read-before-save race (wait for rating picker).
- Loop 4: product-quality pass. Fixed dark-on-dark parent inputs (OS dark
  color-scheme leaking into form controls) → pinned `color-scheme: light`.
  Silenced React Router v7 future-flag console warnings via router/provider
  future flags. Re-verified screens at 360/390/1440 widths (no overflow/clipping).
- Final: full suite (typecheck, lint, 23 unit, build, 6 e2e) green **twice
  consecutively** with no code changes between the two runs.

### Known limitations / risks
- Sounds `sh`/`ts`/`ch` ship disabled; enable per child in clinician settings.
  Their missions/words/sentences exist but have not been walked end-to-end on device.
- Model audio is parent/clinician-recorded only; no TTS by design.
- Browser storage is not a backup — export reminder shown in parent mode.
- Safari MediaRecorder produces mp4/m4a; export maps MIME → extension accordingly.
- Playwright run uses Chromium with fake media; real iPhone Safari mic capture
  still needs a manual pass (see README "First manual iPhone test").

---

## Phase 2 — Integrate & Deploy

### Loop 0 + 1 (live)
- **Live URL:** https://elirank1.github.io/keren-family/slp-ai/
- **Repo:** github.com/Elirank1/keren-family · branch `main` · Pages from `gh-pages`
- **Baseline tag:** `slp-ai-v0.1-stable`
- **main commit:** be072f5 · **gh-pages commit:** 0843320
- Integrated as `slp-ai-app/` (source) + built `slp-ai/` (served). Switched to
  HashRouter + `DEPLOY_BASE=/keren-family/slp-ai/`; service worker scoped to the
  subpath only. Launcher card added (לביא · ניב · מצב אחים).
- Verified on the deployed URL (Playwright, 390×844): profile → Lavi `/s/` →
  briefing, hash routing `#/practice/...`, zero console errors. App assets,
  manifest, sw.js all 200. Existing games (taki, launcher) still 200 — untouched.
- Local suite before deploy: typecheck, lint, 23 unit, build, 6 e2e all green
  (e2e re-verified after the HashRouter switch).
- Enrichment keys available locally: GEMINI_API_KEY, ELEVENLABS_API_KEY (no HeyGen).

## 2026-06-15 — Enrichment loop status

- ✅ ElevenLabs narration (8) + SFX (7) generated, wired (media.ts, MuteToggle,
  playClip in Practice/Complete), committed, deployed to gh-pages, verified live
  (manifest 200, all mp3 200, zero console errors at 390×844).
- ⛔ Gemini image generation BLOCKED: project returns 403 PERMISSION_DENIED on
  image `generateContent` ("Your project has been denied access"). Text models
  list/work fine; the image-output capability is gated on this API project.
  ACTION NEEDED (Eliran): enable image access for the Gemini API key's project
  (AI Studio billing / image-model allowlist), then re-run
  `node scripts/media-pipeline/generate-images.mjs`. App degrades gracefully
  (emoji + CSS) so no live regression — enrichment deferred, not blocking.
- ▶️ Proceeding with Remotion completion moments (no external API) meanwhile.

## 2026-12-03 — P4: 3D child worlds (p89-inspired)

The child "today" screens are now walkable 3D worlds (three.js + React Three
Fiber), built on patterns from p89 (spatial "memory palace" workspace):
- **Declarative world manifests** (`src/world/manifests/*.json`, hsc-like): a hub +
  one place per target sound, wired by `connectsTo`. No hand-written coordinates.
- **Layout engine** (`src/world/layout.ts`): deterministic ring placement with
  clearance; unit-tested for zero footprint overlaps.
- **Renderer registry** (`src/world/renderers/registry.ts`): manifests name a
  renderer id; only registered components can render (render trust is a list).
- **Host owns the camera**: places never move it. Tap a place → camera flies there.
- **The place reflects state**: Lavi's power chambers light one energy ring per
  level; Niv's habitats bloom a pair of flowers per level and the animal gets
  happier. A level that rose since the last visit auto-focuses with a pulse.
- Lavi: dark tactical arena, hex pods, power crystal hub. Niv: floating garden
  island, big tree hub, primitive-built turtle/sheep/bird/cheetah (no model files).
- Recording/practice screens are unchanged — the world is the hub and reward
  layer, never inside a trial.
- Fallbacks: no WebGL or a scene crash → the classic 2D screen; reduced motion →
  static scene, camera jumps instead of flying.
- Bundle: three.js lives in a lazy `WorldScene` chunk (236 KB gzip), precached
  for offline; the main bundle grew ~3 KB gzip.
- Validation: typecheck, lint, 64 unit, 19 e2e (incl. new 3D world test) — full
  suite green twice in a row. Rollback: main `ad277c9`, gh-pages `86c3528`
  (tag push was refused by the network proxy).

## 2026-12-03 — P5: avatar coach, practice dose, parent tools, Google voice

Driven by the home-practice research (see the parent's report):
- **Avatar coach** (`src/avatar/`): an illustrated lion (Lavi) / turtle (Niv) says the
  target, then hands the turn to the child. 5 visemes (rest/open/smile ס/round ש/
  tap for צ צ׳) + airflow; lip-sync from a WebAudio analyser (loudness opens the
  mouth, high-frequency share snaps to the sound's pose). With no audio it
  demonstrates the mouth only. It never judges — models, waits, cheers.
- **Model audio priority**: human recording → generated clip the parent approved
  → none. Approval is bound to the clip's content hash, so a regenerated clip has
  to be heard and approved again (`/parent/voice`; approve unlocks only after play).
- **Dose**: one recorded production + parent-tapped quick reps (no recording) per
  target; default 3 per word, Lavi up to 10 items (~50 productions/session).
- **Faded support**: `acquisition` = model before every rep; `consolidation`
  (≥15 of last 20 productions, ≥80% parent-rated independent) = model on request.
  Parent ratings only — no automatic scoring.
- **Parent tools**: weekly productions meter (Lavi 150, Niv 45); biweekly
  progress-probe reminder (baseline missing or >14 days); ear calibration with
  the clinician (exemplars correct/error + blind quiz with agreement score);
  privacy (auto-delete practice audio after 30/60/90 days, delete-all with typed
  confirmation — audio only, ratings and baselines kept).
- **Google voice**: `npm run media:voice -- --env "/path/to/.env"` generates 67
  Hebrew clips (4 sounds, 51 words, 5 sentences, 7 coach lines) with Gemini TTS,
  trims edge silence, normalises loudness, writes `public/generated/voice/` +
  manifest. Key read locally from .env, sent as a header, never printed. Not yet
  run: the key lives on the parent's Mac.
- Audio (mp3) is now precached for offline.
- Validation: typecheck, lint, 73 unit, 22 e2e (new: parent tools; generated
  voice used only after approval) — full suite green twice in a row.

## 2026-12-03 — P6: "The secret of the sound" (where the tongue lives)

- A hand-built side-view cutaway of the mouth (`src/avatar/tongue/`): face looks
  left, the jaw (lower teeth, lower lip, tongue) rotates about the hinge, the
  tongue is a smooth spline driven by 7 parameters and has a friendly face.
  "The hill" (alveolar ridge) is the tongue's 🏠 home. Air is drawn along a path
  computed from the live tongue pose — a thin jet for ס, a wide fan for ש.
- Poses: rest, smile, teeth, s (tip up), s_down (tip down — clinician option, not
  yet exposed), oops (tongue between the teeth), round, sh, ts_tap, ch_tap.
  Affricates animate touch → release.
- Lessons (`lessons.json`) for ס ש צ צ׳ × Lavi (reader: title + explanation +
  "this is not the way" + a hand-on-mouth check) and Niv (pre-reader: 2–4
  picture steps with a story line). The front-view coach mirrors each step.
- The friction sound is synthesised on device (shaped noise; burst onset for
  צ/צ׳). Narration lines `tip_<child>_<sound>_<n>` are generated by the Gemini
  voice script (95 clips total) and play automatically once present.
- Entry: "🔍 הסוד של X" in each world card (with a "new" badge until seen to the
  end) and next to the coach during practice. Opens as a full-screen layer.
- Validation: 83 unit, 23 e2e green. Texts still need clinician review.
