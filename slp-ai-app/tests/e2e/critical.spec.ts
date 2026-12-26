import { test, expect } from '@playwright/test';
import { freshHome, recordAndSave, readStore } from './helpers';

test.describe('SLP-AI critical flows', () => {
  test('1. Lavi /s/ mission completes with a real recording', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();

    // Warm-up: record a real isolated attempt, then rate and continue.
    await recordAndSave(page);
    await page.getByTestId('rating-independent').click();
    await page.getByTestId('continue-step').click();

    // Skip the remaining word rounds + boss to reach completion. Wait for the
    // step to settle between clicks so we never click a re-rendering button.
    for (let i = 0; i < 25; i++) {
      if (await page.getByTestId('real-world-mission').isVisible().catch(() => false)) break;
      const skip = page.getByTestId('skip-step');
      if (!(await skip.isVisible().catch(() => false))) break;
      await skip.click();
      await page.waitForTimeout(250);
    }
    await expect(page.getByTestId('real-world-mission')).toBeVisible();

    const attempts = await readStore<{ childId: string }>(page, 'attempts');
    expect(attempts.filter((a) => a.childId === 'lavi').length).toBeGreaterThanOrEqual(1);
    const sessions = await readStore<{ childId: string }>(page, 'sessions');
    expect(sessions.some((s) => s.childId === 'lavi')).toBe(true);
  });

  test('2. Niv simplified mission completes with no negative feedback', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-niv').click();
    await page.getByTestId('niv-sound-s').click();
    await page.getByTestId('world-start').click();

    // Focused listening (passive) precedes producing.
    await page.getByTestId('focused-listening-continue').click();

    // Choose the correct word (its testid is the target word id from the title).
    const choice = page.locator('[data-testid^="niv-choice-"][data-correct="true"]');
    await choice.click();

    // say_three: four words (~12 productions) → skip each to the sound hunt.
    let sayWords = 0;
    for (let i = 0; i < 6; i++) {
      if (await page.getByTestId('sound-hunt').isVisible().catch(() => false)) break;
      await page.getByTestId('skip-step').click();
      sayWords++;
      await page.waitForTimeout(250);
    }
    expect(sayWords).toBe(4);

    // Sound hunt: a picture without the sound only peeks; finding every
    // picture with it ends the game by itself.
    const hunt = page.getByTestId('sound-hunt');
    await expect(hunt).toBeVisible();
    await page.locator('[data-testid^="hunt-card-"][data-target="false"]').first().click();
    await expect(hunt).toHaveAttribute('data-found', '0');
    const targets = page.locator('[data-testid^="hunt-card-"][data-target="true"]');
    const n = await targets.count();
    expect(n).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < n; i++) await targets.nth(i).click();
    await expect(hunt).toHaveAttribute('data-found', String(n));
    await page.getByTestId('hunt-continue').click();
    await expect(page.getByTestId('niv-star')).toBeVisible();
    // The hunt's result is kept for the clinician (perception, not production).
    await expect
      .poll(async () => (await readStore<{ childId: string; hunt?: { found: number; foilTaps: number } }>(page, 'sessions')).find((x) => x.childId === 'niv')?.hunt)
      .toEqual({ found: n, foilTaps: 1 });

    // No banned negative words anywhere in the Niv flow.
    const body = await page.locator('body').innerText();
    for (const banned of ['טעית', 'לא נכון', 'נכשלת']) {
      expect(body).not.toContain(banned);
    }
  });

  test('3. Parent model audio persists across reload', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await expect(page.getByTestId('parent-disclaimer')).toBeVisible();

    await page.getByTestId('nav-model-audio').click();
    await expect(page.getByTestId('model-sound-s')).toBeVisible();
    // Record a model for the isolated sound row.
    await recordAndSave(page, page.getByTestId('model-row-iso'));
    await expect(page.getByTestId('model-status-iso')).toBeVisible();
    // The saved row collapses and the next item without a model opens by itself.
    await expect(page.getByTestId('model-row-iso').getByTestId('record-start')).toHaveCount(0);
    await expect(page.locator('[data-testid^="model-row-w-"]').first().getByTestId('record-start')).toBeVisible();
    await expect(page.getByTestId('model-progress')).toHaveAttribute('aria-label', /^1 מתוך/);

    const before = await readStore(page, 'modelAudio');
    expect(before.length).toBeGreaterThanOrEqual(1);

    await page.reload();
    await expect(page.getByTestId('model-status-iso')).toBeVisible();
    const after = await readStore(page, 'modelAudio');
    expect(after.length).toBe(before.length);
  });

  test('4. Baseline saves and persists across reload', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await page.getByTestId('nav-niv').click(); // baseline — ניב

    const firstPrompt = page.locator('[data-testid^="baseline-prompt-"]').first();
    await expect(firstPrompt).toBeVisible();
    await firstPrompt.getByTestId('record-start').click();
    await expect(firstPrompt.getByTestId('recording-indicator')).toBeVisible();
    await firstPrompt.getByTestId('record-stop').click();
    await expect(firstPrompt.getByTestId('recording-playback')).toBeVisible();
    await firstPrompt.getByTestId('record-save').click();
    // The rating picker only appears once the attempt has been persisted.
    await expect(firstPrompt.getByTestId('rating-picker')).toBeVisible();

    const baselineAttempts = await readStore<{ baseline?: boolean }>(page, 'attempts');
    expect(baselineAttempts.some((a) => a.baseline === true)).toBe(true);

    await page.reload();
    const after = await readStore<{ baseline?: boolean }>(page, 'attempts');
    expect(after.some((a) => a.baseline === true)).toBe(true);
  });

  test('5. Sibling mission stores separate attempts and one shared session', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-siblings').click();
    await page.getByTestId('siblings-start').click();

    // Niv turn — record.
    await recordAndSave(page);
    // Lavi turn — record.
    await recordAndSave(page);
    await expect(page.getByTestId('siblings-home')).toBeVisible();
    // A shared practice earns each brother a sticker, shown right away.
    await expect(page.getByTestId('siblings-sticker-niv')).toBeVisible();
    await expect(page.getByTestId('siblings-sticker-lavi')).toBeVisible();

    const attempts = await readStore<{ childId: string; sessionId?: string }>(page, 'attempts');
    expect(attempts.some((a) => a.childId === 'niv')).toBe(true);
    expect(attempts.some((a) => a.childId === 'lavi')).toBe(true);

    const sessions = await readStore<{ childId: string; participantChildIds?: string[] }>(
      page,
      'sessions',
    );
    const shared = sessions.filter((s) => s.childId === 'siblings');
    expect(shared.length).toBe(1);
    expect(shared[0].participantChildIds?.sort()).toEqual(['lavi', 'niv']);

    // No leaderboard / comparison text.
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('מנצח');
  });

  test('6. Export JSON contains the expected top-level keys', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await page.getByTestId('nav-export').click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-json').click(),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    for (const key of ['app', 'children', 'sessions', 'attempts', 'words', 'clinicianConfigs']) {
      expect(json).toHaveProperty(key);
    }
    expect(json.app).toBe('SLP-AI');
  });

  test('7. All four sounds are active and a /ʃ/ (sh) mission completes for Lavi', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();

    // Every target sound is unlocked (enabled), not just /s/.
    for (const sound of ['s', 'sh', 'ts', 'ch']) {
      await expect(page.getByTestId(`lavi-sound-${sound}`)).toBeEnabled();
    }

    // Drive a non-/s/ sound end to end to prove activation is real.
    await page.getByTestId('lavi-sound-sh').click();
    await page.getByTestId('world-start').click();
    await recordAndSave(page);
    await page.getByTestId('rating-independent').click();
    await page.getByTestId('continue-step').click();
    for (let i = 0; i < 25; i++) {
      if (await page.getByTestId('real-world-mission').isVisible().catch(() => false)) break;
      const skip = page.getByTestId('skip-step');
      if (!(await skip.isVisible().catch(() => false))) break;
      await skip.click();
      await page.waitForTimeout(250);
    }
    await expect(page.getByTestId('real-world-mission')).toBeVisible();

    const sessions = await readStore<{ childId: string; sound: string }>(page, 'sessions');
    expect(sessions.some((s) => s.childId === 'lavi' && s.sound === 'sh')).toBe(true);
  });

  test('8. All four sounds are active for Niv', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-niv').click();
    for (const sound of ['s', 'sh', 'ts', 'ch']) {
      await expect(page.getByTestId(`niv-sound-${sound}`)).toBeEnabled();
    }
  });

  async function openClinician(page: import('@playwright/test').Page) {
    await page.getByTestId('open-clinician').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
  }

  async function openParent(page: import('@playwright/test').Page) {
    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
  }

  test('9. Tonight prep: model-audio queue records provisional model audio and auto-advances', async ({ page }) => {
    await freshHome(page);
    await openParent(page);
    await page.getByTestId('open-tonight').click();

    // Checklist starts empty for model audio.
    await expect(page.getByTestId('check-model')).toHaveAttribute('data-ok', 'false');

    await page.getByTestId('tonight-model').click();
    await expect(page.getByTestId('model-provisional-note')).toBeVisible();
    await page.getByTestId('model-pick-sh').click();

    // First queue item (isolated sound), record → auto-advance to item 2.
    await expect(page.getByTestId('queue-progress')).toContainText('פריט 1');
    await recordAndSave(page);
    await expect(page.getByTestId('queue-progress')).toContainText('פריט 2', { timeout: 5000 });

    // Model audio is stored provisional (clinicianApproved=false).
    const models = await readStore<{ clinicianApproved: boolean; sound: string }>(page, 'modelAudio');
    expect(models.length).toBeGreaterThanOrEqual(1);
    expect(models.every((m) => m.clinicianApproved === false)).toBe(true);

    // Back on the hub the checklist now shows model audio ready.
    await page.getByTestId('queue-pause').click();
    await expect(page.getByTestId('check-model')).toHaveAttribute('data-ok', 'true');
  });

  test('10. Tonight prep: baseline queue stores a baseline attempt with a rating', async ({ page }) => {
    await freshHome(page);
    await openParent(page);
    await page.getByTestId('open-tonight').click();
    await page.getByTestId('tonight-baseline').click();
    await expect(page.getByTestId('baseline-disclaimer')).toContainText('לא אבחון קליני');

    await page.getByTestId('baseline-child-lavi').click();
    await page.getByTestId('baseline-pick-ts').click();
    await recordAndSave(page);
    // Baseline waits for a rating before continuing.
    await page.getByTestId('rating-independent').click();
    await page.getByTestId('queue-continue').click();

    const attempts = await readStore<{ baseline?: boolean; rating?: string; sound: string }>(page, 'attempts');
    const baseline = attempts.filter((a) => a.baseline && a.sound === 'ts');
    expect(baseline.length).toBeGreaterThanOrEqual(1);
    expect(baseline.some((a) => a.rating === 'independent')).toBe(true);
  });

  test('11. Diagnostics screen runs preflight checks in plain Hebrew', async ({ page }) => {
    await freshHome(page);
    await openParent(page);
    await page.getByTestId('open-tonight').click();
    await page.getByTestId('tonight-diagnostics').click();

    // Core checks render with a status.
    for (const key of ['mediarecorder', 'indexeddb', 'audio', 'serviceworker', 'export', 'version']) {
      await expect(page.getByTestId(`diag-${key}`)).toBeVisible();
    }
    // IndexedDB write/read should pass in a normal browser context.
    await expect(page.getByTestId('diag-indexeddb')).toHaveAttribute('data-status', 'ok');
    // The audio write+read roundtrip (the iOS-bug catcher) should also pass.
    await expect(page.getByTestId('diag-audio-storage')).toHaveAttribute('data-status', 'ok');
  });

  test('12. A recorded practice attempt persists mid-session and is reviewable + playable', async ({ page }) => {
    await freshHome(page);
    // Record one attempt inside a Lavi mission (do NOT finish the mission).
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
    await recordAndSave(page); // warmup isolated sound
    await expect(page.getByTestId('rating-legend')).toBeVisible(); // plain-language ratings shown

    // Leave mid-mission and open the recordings review.
    await page.goto('/');
    await openParent(page);
    await page.getByTestId('nav-recordings').click();
    await expect(page.getByTestId('recordings-list')).toBeVisible();
    const rows = page.locator('[data-testid^="recording-play-"]');
    expect(await rows.count()).toBeGreaterThanOrEqual(1);

    // The attempt + its (incomplete) session are both persisted.
    const attempts = await readStore<{ childId: string }>(page, 'attempts');
    expect(attempts.filter((a) => a.childId === 'lavi').length).toBeGreaterThanOrEqual(1);
    const sessions = await readStore<{ childId: string }>(page, 'sessions');
    expect(sessions.some((s) => s.childId === 'lavi')).toBe(true);
  });

  test('13. A recording can be deleted from the review screen', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-niv').click();
    await page.getByTestId('niv-sound-s').click();
    await page.getByTestId('world-start').click();
    await page.getByTestId('focused-listening-continue').click();
    await page.locator('[data-testid^="niv-choice-"][data-correct="true"]').click();
    await recordAndSave(page); // say_three attempt
    await expect(page.getByTestId('rating-legend')).toBeVisible(); // wait for save to land

    await page.goto('/');
    await openParent(page);
    await page.getByTestId('nav-recordings').click();
    await page.getByTestId('recordings-child-niv').click();
    const firstDelete = page.locator('[data-testid^="recording-delete-"]').first();
    await expect(firstDelete).toBeVisible();
    await firstDelete.click();
    // After delete the niv list is empty (only one recording existed).
    await expect(page.getByTestId('recordings-empty')).toBeVisible();
  });

  test('14. Clinician area: set weekly focus, edit a sound config, view the report', async ({ page }) => {
    await freshHome(page);
    await openClinician(page);

    // Weekly focus persists.
    await expect(page.getByTestId('weekly-focus')).toBeVisible();
    await page.getByTestId('focus-sound').selectOption('sh');
    await page.getByTestId('focus-note').fill('להתמקד ב-שׁ בתחילת מילה');
    await page.getByTestId('focus-save').click();

    // Per-sound clinical config (full hierarchy incl. syllable) is editable.
    await page.getByTestId('clinician-sound-sh').click();
    await page.getByTestId('target-level').selectOption('syllable');
    await page.getByTestId('target-save').click();
    // One practice level: the plan's level is what the mission engine uses.
    await expect
      .poll(async () => {
        const rows = await readStore<{ childId: string; sound: string; currentStage: string }>(page, 'clinicianConfigs');
        return rows.find((r) => r.childId === 'lavi' && r.sound === 'sh')?.currentStage;
      })
      .toBe('syllable');
    await page.getByTestId('clinician-save').click();

    // Report opens and reflects per-child data.
    await page.getByTestId('clinician-report-link').click();
    await expect(page.getByTestId('report-total')).toBeVisible();
    await expect(page.getByTestId('report-sound-sh')).toBeVisible();

    // Weekly focus survived a reload (persisted to IndexedDB).
    await page.goto('/');
    await openClinician(page);
    await expect(page.getByTestId('focus-note')).toHaveValue('להתמקד ב-שׁ בתחילת מילה');
  });

  test('15. Niv focused listening shows words and advances to the choice', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-niv').click();
    await page.getByTestId('niv-sound-s').click();
    await page.getByTestId('world-start').click();

    // Passive listening step: the listen button and at least one word are shown.
    await expect(page.getByTestId('focused-listening-play')).toBeVisible();
    await expect(page.locator('[data-testid^="focused-listening-word-"]').first()).toBeVisible();

    // Continuing reaches the listen-and-choose step.
    await page.getByTestId('focused-listening-continue').click();
    await expect(
      page.locator('[data-testid^="niv-choice-"][data-correct="true"]'),
    ).toBeVisible();
  });

  test('16. Lavi can listen back to himself next to the model before rating', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();

    await recordAndSave(page); // warm-up attempt
    // Self-monitoring compare panel appears with a play-your-recording button.
    await expect(page.getByTestId('self-compare')).toBeVisible();
    await expect(page.getByTestId('self-compare-play')).toBeVisible();
    // Rating still works afterwards.
    await page.getByTestId('rating-independent').click();
    await page.getByTestId('continue-step').click();
  });

  test('17. Clinician weekly focus highlights the sound on the child screen', async ({ page }) => {
    await freshHome(page);
    await openClinician(page);
    await page.getByTestId('focus-sound').selectOption('sh');
    await page.getByTestId('focus-save').click();
    // Wait for the focus to actually commit to IndexedDB before navigating away.
    await expect
      .poll(async () => {
        const rows = await readStore<{ weeklyFocus?: { lavi?: { sound?: string } } }>(page, 'settings');
        return rows[0]?.weeklyFocus?.lavi?.sound;
      })
      .toBe('sh');

    // The highlight shows for Lavi's sound picker.
    await page.goto('/');
    await page.getByTestId('select-lavi').click();
    await expect(page.getByTestId('lavi-sound-sh')).toHaveAttribute('data-focus', 'true');
  });

  test('18. Intervention layer: default unset, and contrast activates only on explicit clinician opt-in', async ({ page }) => {
    await freshHome(page);
    await openClinician(page);

    // The new intervention cards are present, and nothing is pre-selected.
    await expect(page.getByTestId('clinical-target-card')).toBeVisible();
    await expect(page.getByTestId('contrast-library')).toBeVisible();
    await expect(page.getByTestId('target-mode')).toHaveValue('unset');

    // Clinician enables + approves a contrast item, then selects minimal pairs.
    await page.getByTestId('contrast-enable-cp_s_sh_sir_shir').check();
    await page.getByTestId('contrast-approve-cp_s_sh_sir_shir').check();
    await page.getByTestId('target-mode').selectOption('minimal_pairs');
    await page.getByTestId('target-save').click();

    // Both choices persisted to IndexedDB.
    await expect
      .poll(async () => {
        const rows = await readStore<{ interventionMode: string; sound: string }>(page, 'clinicalTargets');
        return rows.find((r) => r.sound === 's')?.interventionMode;
      })
      .toBe('minimal_pairs');
    await expect
      .poll(async () => {
        const rows = await readStore<{ id: string; enabled: boolean; clinicianApproved: boolean }>(page, 'contrastItems');
        const it = rows.find((r) => r.id === 'cp_s_sh_sir_shir');
        return Boolean(it?.enabled && it?.clinicianApproved);
      })
      .toBe(true);
  });
});

test.describe('3D child worlds', () => {
  test('19. Lavi and Niv open into their 3D worlds and a place can be chosen', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await expect(page.getByTestId('world-lavi')).toBeVisible();
    await expect(page.getByTestId('world-lavi').locator('canvas')).toBeVisible();
    // Arrives with a place already chosen (fresh: the first, least-practised sound).
    await expect(page.getByTestId('lavi-sound-s')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('world-start')).toBeVisible();
    await page.getByTestId('lavi-sound-ts').click();
    await expect(page.getByTestId('lavi-sound-ts')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('world-start')).toBeVisible();

    await page.getByTestId('back-home').click();
    await page.getByTestId('select-niv').click();
    await expect(page.getByTestId('world-niv').locator('canvas')).toBeVisible();
    // Switching child never carries the previous child's selection over: Niv
    // gets his own recommendation, not Lavi's /ts/.
    await expect(page.getByTestId('niv-sound-ts')).not.toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid^="niv-sound-"][aria-pressed="true"]')).toHaveCount(1);
  });
});

test.describe('Avatar coach + dose', () => {
  test('20. The avatar models, then quick repetitions are parent-rated and stored', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();

    // Warm-up: the lion coach is on screen with the articulation cue for ס.
    await expect(page.getByTestId('avatar-coach')).toBeVisible();
    await expect(page.getByTestId('avatar-face')).toHaveAttribute('data-viseme', /.+/);
    await expect(page.getByTestId('avatar-cue')).toContainText('שיניים');

    await page.getByTestId('record-start').click();
    // The live hiss meter shows while recording.
    await expect(page.getByTestId('hiss-meter')).toBeVisible();
    await page.waitForTimeout(700);
    await page.getByTestId('record-stop').click();
    await page.getByTestId('record-save').click();
    // The app checks the recording itself and stores its verdict with it.
    await expect(page.getByTestId('system-check')).toHaveAttribute('data-verdict', /.+/);
    await expect
      .poll(async () => (await readStore<{ acoustic?: { verdict: string } }>(page, 'attempts'))[0]?.acoustic?.verdict)
      .toBeTruthy();
    // Self-monitoring: the child says how it sounded to him before the parent rates.
    await page.getByTestId('self-right').click();
    await expect(page.getByTestId('self-rate')).toHaveAttribute('data-value', 'right');
    await expect.poll(async () => (await readStore<{ selfRating?: string }>(page, 'attempts'))[0]?.selfRating).toBe('right');
    await page.getByTestId('rating-independent').click();
    // Quick reps: tap until done; each tap is a production, not a recording.
    const quick = page.getByTestId('quick-reps');
    await expect(quick).toBeVisible();
    let taps = 0;
    while (await quick.isVisible().catch(() => false)) {
      await page.getByTestId('quick-rep-independent').click();
      taps++;
      if (taps > 10) break;
    }
    await expect(page.getByTestId('reps-done')).toBeVisible();
    expect(taps).toBeGreaterThanOrEqual(2);

    const attempts = await readStore<{ extraReps?: string[]; promptType: string }>(page, 'attempts');
    const warm = attempts.find((a) => a.promptType === 'isolated_sound');
    expect(warm?.extraReps?.length).toBe(taps);

    // Every repetition rated: the step moves on by itself (no extra tap).
    await expect(page.getByTestId('continue-step')).toHaveAttribute('data-auto', 'true');
    await expect(page.getByTestId('record-start')).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('rep-counter')).toHaveAttribute('data-done', '0');
  });
  async function openParentArea(page: import('@playwright/test').Page) {
    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
  }

  test('21. Parent tools: probe reminder, weekly dose, ear calibration quiz, privacy', async ({ page }) => {
    await freshHome(page);
    await openParentArea(page);
    // No baseline yet → the biweekly progress probe is due; dose meter starts at 0.
    await expect(page.getByTestId('probe-due')).toBeVisible();
    await expect(page.getByTestId('weekly-lavi')).toContainText('0');

    // Voice approval lists the generated clips; approving needs a listen first.
    await page.getByTestId('nav-voice').click();
    await expect(page.getByTestId('voice-clip-sound:s')).toBeVisible();
    await expect(page.getByTestId('voice-clip-sound:s').getByTestId('voice-approve')).toBeDisabled();
    // A clip removed by acoustic QA is never offered.
    await page.getByRole('tab').nth(3).click();
    await expect(page.getByTestId('voice-clip-word:ch_chita')).toHaveCount(0);
    await expect(page.getByTestId('voice-clip-word:ch_chips')).toBeVisible();
    await page.goto('/#/parent');

    // Calibration: quiz is locked until the clinician recorded both kinds.
    await page.getByTestId('nav-calibration').click();
    await expect(page.getByTestId('calibration-quiz-tab')).toBeDisabled();
    await page.getByTestId('cal-kind-correct').click();
    await page.getByTestId('cal-label').fill('סוס — נכון');
    await recordAndSave(page);
    await page.getByTestId('cal-kind-error').click();
    await page.getByTestId('cal-label').fill('סוס — בין השיניים');
    await recordAndSave(page);
    await expect(page.getByTestId('calibration-list').locator('li')).toHaveCount(2);
    await page.getByTestId('calibration-quiz-tab').click();
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('quiz-play').click();
      await page.getByTestId('quiz-correct').click();
      await expect(page.getByTestId('quiz-feedback')).toBeVisible();
      await page.getByTestId('quiz-next').click();
    }
    // One right, one wrong → 50% agreement, and the result is stored.
    await expect(page.getByTestId('calibration-result')).toContainText('50%');
    const settings = await readStore<{ calibrationHistory?: { correct: number; total: number }[] }>(page, 'settings');
    expect(settings[0].calibrationHistory).toEqual([{ correct: 1, total: 2, at: expect.any(String) }]);

    // Privacy: retention setting persists; delete-all needs the typed word.
    await page.goto('/#/parent/privacy');
    await page.getByTestId('retention-30').click();
    await expect(page.getByTestId('privacy-message')).toBeVisible();
    await expect(page.getByTestId('delete-all-recordings')).toBeDisabled();
    const s2 = await readStore<{ recordingRetentionDays?: number }>(page, 'settings');
    expect(s2[0].recordingRetentionDays).toBe(30);
  });

  test('22. Generated voice: plays by default, the parent can reject it inline; strict mode waits for approval', async ({ page }) => {
    await freshHome(page);
    const startLavi = async () => {
      await page.goto('/#/');
      await page.getByTestId('select-lavi').click();
      await page.getByTestId('lavi-sound-s').click();
      await page.getByTestId('world-start').click();
    };
    // Default: the generated clip is the model right away.
    await startLavi();
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-source', 'generated');
    // The parent marks it as not accurate, right in the practice screen.
    await page.getByTestId('voice-report-open').click();
    await page.getByTestId('voice-report-reject-sound:s').click();
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-source', 'none');
    const settings = await readStore<{ voiceApprovals?: Record<string, string> }>(page, 'settings');
    const keys = Object.keys(settings[0].voiceApprovals ?? {});
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^sound:s#.+/);
    expect(settings[0].voiceApprovals?.[keys[0]]).toBe('rejected');

    // Strict mode (parent area): an undecided clip waits for listen + approve.
    await page.goto('/#/');
    await openParentArea(page);
    await page.getByTestId('nav-voice').click();
    await page.getByTestId('voice-strict').check();
    await page.getByRole('tab').nth(1).click(); // ש: nothing decided yet
    const row = page.getByTestId('voice-clip-sound:sh');
    await expect(row.getByTestId('voice-approve')).toBeDisabled();
    await page.goto('/#/');
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-sh').click();
    await page.getByTestId('world-start').click();
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-source', 'none');
    await expect(page.getByTestId('inline-approval-approve')).toBeDisabled();
    await page.getByTestId('inline-approval-play').click();
    await page.getByTestId('inline-approval-approve').click();
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-source', 'generated');
  });
  test('23. "The secret of the sound": step through where the tongue lives, for both children', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('secret-open').click();
    const secret = page.getByTestId('sound-secret');
    await expect(secret).toBeVisible();
    await expect(page.getByTestId('mouth-cutaway')).toBeVisible();
    await expect(page.getByTestId('secret-title')).toContainText('חיוך');
    for (let i = 0; i < 2; i++) await page.getByTestId('secret-next').click();
    // Step 3: the tongue goes home (tip up, behind the teeth).
    await expect(page.getByTestId('mouth-cutaway')).toHaveAttribute('data-pose', 's');
    // "Again" replays the movement: back to the previous pose, then home again.
    await page.getByTestId('secret-replay').click();
    await expect(page.getByTestId('mouth-cutaway')).toHaveAttribute('data-pose', 'teeth');
    await expect(page.getByTestId('mouth-cutaway')).toHaveAttribute('data-pose', 's', { timeout: 3000 });
    await page.getByTestId('secret-next').click();
    // Replaying an air step hides the air, then blows it again.
    await expect(page.getByTestId('mouth-air')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('secret-replay').click();
    await expect(page.getByTestId('mouth-air')).toBeHidden();
    await expect(page.getByTestId('mouth-air')).toBeVisible({ timeout: 3000 });
    while (await page.getByTestId('secret-next').isVisible().catch(() => false)) await page.getByTestId('secret-next').click();
    await page.getByTestId('secret-done').click();
    await expect(secret).toBeHidden();
    // The "new" badge is gone once the secret was seen to the end.
    await expect(page.getByTestId('secret-open')).not.toContainText('חדש');

    // Niv: short picture-and-voice version, no reading needed.
    await page.goto('/#/');
    await page.getByTestId('select-niv').click();
    await page.getByTestId('niv-sound-sh').click();
    await page.getByTestId('secret-open').click();
    await expect(page.getByTestId('secret-text')).toHaveCount(0);
    await page.getByTestId('secret-next').click();
    await expect(page.getByTestId('mouth-air')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('secret-done').click();
  });
  test('24. Practice: back/home, the built-in mouth teacher, bilingual bubble, voice on by default', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
    // The secret is part of the screen: inside view + lesson chips, no extra button.
    await expect(page.getByTestId('teacher-panel')).toBeVisible();
    await expect(page.getByTestId('mouth-cutaway')).toBeVisible();
    // Bilingual guidance: English first, Hebrew right under it.
    await expect(page.getByTestId('avatar-bubble-en')).toHaveText(/[A-Za-z]/, { timeout: 8000 });
    await page.getByTestId('lesson-chip-3').click();
    await expect(page.getByTestId('mouth-cutaway')).toHaveAttribute('data-pose', 's', { timeout: 3000 });
    await expect(page.getByTestId('lesson-text')).toBeVisible();
    // Voices play by default; the parent can report one that sounds wrong.
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-source', 'generated');
    await expect(page.getByTestId('voice-report-open')).toBeVisible();
    // Back goes to the previous step; at the first step it returns to the world. Home goes home.
    await page.getByTestId('skip-step').click();
    await page.getByTestId('practice-back').click();
    await expect(page.getByTestId('avatar-coach')).toBeVisible();
    await page.getByTestId('practice-back').click();
    await expect(page).toHaveURL(/#\/lavi\/today/);
    await page.goBack();
    await page.getByTestId('practice-home').click();
    await expect(page.getByTestId('select-lavi')).toBeVisible();
  });
  test('25. Niv listening: pictures are tappable; in strict mode all words are approved together after listening', async ({ page }) => {
    await freshHome(page);
    await openParentArea(page);
    await page.getByTestId('nav-voice').click();
    await page.getByTestId('voice-strict').check();
    await page.goto('/#/');
    await page.getByTestId('select-niv').click();
    await page.getByTestId('niv-sound-ts').click();
    await page.getByTestId('world-start').click();
    const bar = page.getByTestId('inline-approval');
    await expect(bar).toBeVisible();
    const count = Number(await bar.getAttribute('data-count'));
    expect(count).toBeGreaterThan(1);
    await expect(page.getByTestId('inline-approval-approve')).toBeDisabled();
    await page.getByTestId('inline-approval-play').click();
    await expect(page.getByTestId('inline-approval-approve')).toBeEnabled({ timeout: 20000 });
    await page.getByTestId('inline-approval-approve').click();
    await expect(bar).toBeHidden();
    const settings = await readStore<{ voiceApprovals?: Record<string, string> }>(page, 'settings');
    const approved = Object.entries(settings[0].voiceApprovals ?? {}).filter(([k, v]) => k.startsWith('word:') && v === 'approved');
    expect(approved).toHaveLength(count);
    // Each picture is a button that says its word.
    const tile = page.locator('[data-testid^="focused-listening-word-"]').first();
    await expect(tile).toBeEnabled({ timeout: 20000 });
    await tile.click();
    await expect(tile).toHaveClass(/ring-amber-400/);
  });

  test('26. Clinician content review: approve, fix nikud and hide a sentence; hidden sentences leave practice', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('open-clinician').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await expect(page.getByTestId('clinician-review-link')).toContainText('מחכים');
    await page.getByTestId('clinician-review-link').click();
    await expect(page.getByTestId('review-group-sentence')).toBeVisible();

    await page.getByTestId('review-approve-s_sentence_3').click();
    await expect(page.getByTestId('review-sentence-s_sentence_3')).toHaveAttribute('data-approved', 'true');
    await page.getByTestId('review-nikud-s_sentence_4').click();
    await page.getByTestId('review-nikud-input-s_sentence_4').fill('בְּדִיקַת נִקּוּד');
    await page.getByTestId('review-nikud-input-s_sentence_4').press('Enter');
    await expect(page.getByTestId('review-sentence-s_sentence_4')).toContainText('בְּדִיקַת נִקּוּד');
    await page.getByTestId('review-hide-s_sentence_5').click();
    await expect(page.getByTestId('review-sentence-s_sentence_5')).toContainText('מוסתר מהתרגול');

    type S = { id: string; clinicianApproved: boolean; enabled?: boolean; textWithNikud?: string };
    await expect
      .poll(async () => {
        const rows = await readStore<S>(page, 'sentences');
        const by = (id: string) => rows.find((r) => r.id === id);
        return [by('s_sentence_3')?.clinicianApproved, by('s_sentence_4')?.textWithNikud, by('s_sentence_5')?.enabled];
      })
      .toEqual([true, 'בְּדִיקַת נִקּוּד', false]);

    // Approve-all for the words of this sound, then the count persists after reopening.
    await page.getByTestId('review-approve-all-word').click();
    await expect
      .poll(async () => {
        const words = await readStore<{ sound: string; clinicianApproved: boolean }>(page, 'words');
        return words.filter((w) => w.sound === 's' && !w.clinicianApproved).length;
      })
      .toBe(0);
    await page.reload();
    await expect(page.getByTestId('review-group-word')).toHaveCount(0);
  });

});

test.describe('Voice order', () => {
  // The service worker would answer the manifest request itself; block it so the
  // test can remove clips from the manifest.
  test.use({ serviceWorkers: 'block' });
  test('27. The avatar always says the word right before "עכשיו אתה" (Hebrew only), using the device voice when no clip exists', async ({ page }) => {
    // A device Hebrew voice (as on iOS) and a log of what is played, in order.
    await page.addInitScript(() => {
      const w = window as unknown as { __log: string[] };
      w.__log = [];
      const realFetch = window.fetch.bind(window);
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const u = String(input instanceof Request ? input.url : input);
        if (u.endsWith('.mp3')) w.__log.push(u.split('/').pop()!);
        return realFetch(input, init);
      };
      class Utt {
        text: string;
        voice: unknown = null;
        lang = '';
        rate = 1;
        volume = 1;
        onend: null | (() => void) = null;
        onerror: null | ((e: { error: string }) => void) = null;
        constructor(t: string) {
          this.text = t;
        }
      }
      const fake = {
        getVoices: () => [{ lang: 'he-IL', name: 'Carmit' }],
        speak: (u: Utt) => {
          if (u.text.trim()) w.__log.push('tts:' + u.text);
          setTimeout(() => u.onend?.(), 300);
        },
        cancel: () => {},
        addEventListener: () => {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utt, configurable: true });
    });
    // No generated clips for words: the first word must come from the device voice.
    await page.route('**/generated/voice/manifest.json', async (route) => {
      const res = await route.fetch();
      const m = await res.json();
      for (const k of Object.keys(m.clips)) if (k.startsWith('word:')) delete m.clips[k];
      await route.fulfill({ response: res, json: m });
    });
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
    await expect(page.getByTestId('avatar-coach')).toBeVisible();
    await page.getByTestId('skip-step').click(); // warm-up -> first word
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-voice', 'device', { timeout: 8000 });
    const log = () => page.evaluate(() => (window as unknown as { __log: string[] }).__log);
    await expect.poll(async () => (await log()).filter((x) => x.startsWith('tts:')).length, { timeout: 15000 }).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const l = await log();
        const tts = l.findIndex((x) => x.startsWith('tts:'));
        return l.slice(tts + 1).some((x) => /^line-your_turn(-fast)?\.mp3$/.test(x));
      }, { timeout: 15000 })
      .toBe(true);
    const l = await log();
    const tts = l.findIndex((x) => x.startsWith('tts:'));
    const turn = l.findIndex((x, i) => i > tts && /^line-your_turn(-fast)?\.mp3$/.test(x));
    // Nothing between the word and "עכשיו אתה", and the English "Your turn!" is not used after a model.
    expect(l.slice(tts + 1, turn)).toEqual([]);
    expect(l.some((x) => x.startsWith('line-your_turn-en'))).toBe(false);
  });

  test('28. Sentences too: with no clip, the avatar reads the sentence aloud right before "עכשיו אתה"', async ({ page }) => {
    // A device Hebrew voice (as on iOS) and a log of what is played, in order.
    await page.addInitScript(() => {
      const w = window as unknown as { __log: string[] };
      w.__log = [];
      const realFetch = window.fetch.bind(window);
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const u = String(input instanceof Request ? input.url : input);
        if (u.endsWith('.mp3')) w.__log.push(u.split('/').pop()!);
        return realFetch(input, init);
      };
      class Utt {
        text: string;
        voice: unknown = null;
        lang = '';
        rate = 1;
        volume = 1;
        onend: null | (() => void) = null;
        onerror: null | ((e: { error: string }) => void) = null;
        constructor(t: string) {
          this.text = t;
        }
      }
      const fake = {
        getVoices: () => [{ lang: 'he-IL', name: 'Carmit' }],
        speak: (u: Utt) => {
          if (u.text.trim()) w.__log.push('tts:' + u.text);
          setTimeout(() => u.onend?.(), 300);
        },
        cancel: () => {},
        addEventListener: () => {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utt, configurable: true });
    });
    await page.route('**/generated/voice/manifest.json', async (route) => {
      const res = await route.fetch();
      const m = await res.json();
      for (const k of Object.keys(m.clips)) if (k.startsWith('sentence:')) delete m.clips[k];
      await route.fulfill({ response: res, json: m });
    });
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
    await expect(page.getByTestId('avatar-coach')).toBeVisible();
    // Skip the warm-up and the words to the challenge sentence.
    const boss = page.getByRole('heading', { name: /אתגר הבוס/ });
    for (let i = 0; i < 20 && !(await boss.isVisible().catch(() => false)); i++) {
      await page.getByTestId('skip-step').click();
      await page.waitForTimeout(150);
    }
    await expect(boss).toBeVisible();
    const log = () => page.evaluate(() => (window as unknown as { __log: string[] }).__log);
    const sentenceTts = async () => (await log()).findIndex((x) => x.startsWith('tts:') && x.trim().split(/\s+/).length >= 3);
    await expect.poll(sentenceTts, { timeout: 15000 }).toBeGreaterThan(-1);
    await expect
      .poll(async () => {
        const l = await log();
        return l.slice((await sentenceTts()) + 1).some((x) => /^line-your_turn(-fast)?\.mp3$/.test(x));
      }, { timeout: 15000 })
      .toBe(true);
    const l = await log();
    const tts = await sentenceTts();
    const turn = l.findIndex((x, i) => i > tts && /^line-your_turn(-fast)?\.mp3$/.test(x));
    expect(l.slice(tts + 1, turn)).toEqual([]);
    await expect(page.getByTestId('avatar-coach')).toHaveAttribute('data-model-voice', 'device');
  });
});

test.describe('Clinical hierarchy', () => {
  async function setLaviLevel(page: import('@playwright/test').Page, level: string) {
    await page.goto('/');
    await page.getByTestId('open-clinician').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await page.getByTestId('clinician-sound-s').click();
    await page.getByTestId('target-level').selectOption(level);
    await page.getByTestId('target-save').click();
    await expect
      .poll(async () => {
        const rows = await readStore<{ childId: string; sound: string; currentStage: string }>(page, 'clinicianConfigs');
        return rows.find((r) => r.childId === 'lavi' && r.sound === 's')?.currentStage;
      })
      .toBe(level);
    await page.goto('/');
    await page.getByTestId('select-lavi').click();
    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
  }

  // Skip steps until the given step shows (the skip button can be briefly
  // absent while a step settles, so wait for one or the other).
  async function skipUntil(page: import('@playwright/test').Page, testId: string) {
    for (let i = 0; i < 20; i++) {
      const target = page.getByTestId(testId);
      const skip = page.getByTestId('skip-step');
      await expect(target.or(skip).first()).toBeVisible();
      if (await target.isVisible()) return;
      await skip.click();
      await page.waitForTimeout(300);
    }
  }

  test('31. Syllable, phrase and conversation levels practise real syllables, phrases and a tallied story', async ({ page }) => {
    test.setTimeout(120_000); // three missions in one flow
    await freshHome(page);

    // Syllable level: after the sound warm-up come nonsense syllables, rated like words.
    await setLaviLevel(page, 'syllable');
    await page.getByTestId('skip-step').click();
    await expect(page.getByTestId('syllable-step')).toBeVisible();
    await expect(page.getByTestId('syllable-text')).toHaveText(/^ס/);
    await recordAndSave(page);
    await page.getByTestId('rating-independent').click();
    await expect
      .poll(async () => (await readStore<{ promptType: string; syllableId?: string }>(page, 'attempts')).filter((a) => a.promptType === 'syllable' && a.syllableId).length)
      .toBe(1);

    // Phrase level: after the word warm-up come two-to-three-word phrases.
    await setLaviLevel(page, 'phrase');
    await skipUntil(page, 'phrase-step');
    await expect(page.getByTestId('phrase-step')).toBeVisible();
    expect((await page.getByTestId('phrase-text').innerText()).trim().split(/\s+/).length).toBeGreaterThanOrEqual(2);

    // Conversation level: words and sentences, then a story read aloud. The
    // parent taps target words (✓ once, ✗ twice); each mark is one production.
    await setLaviLevel(page, 'conversation');
    await skipUntil(page, 'story-step');
    await expect(page.getByTestId('story-step')).toBeVisible();
    const words = page.getByTestId('story-word');
    expect(await words.count()).toBeGreaterThanOrEqual(8);
    await words.nth(0).click();
    await words.nth(1).click();
    await words.nth(2).click();
    await words.nth(2).click(); // second tap: not yet
    await expect(words.nth(2)).toHaveAttribute('data-mark', 'not_yet');
    await expect(page.getByTestId('story-tally')).toContainText('✓ 2');
    await page.getByTestId('story-finish').click();
    await expect
      .poll(async () => {
        const a = (await readStore<{ promptType: string; rating?: string; extraReps?: string[]; storyId?: string }>(page, 'attempts')).find((x) => x.promptType === 'story');
        return a ? [a.rating, ...(a.extraReps ?? [])].sort().join(',') : '';
      })
      .toBe('independent,independent,not_yet');
  });
});

test.describe('Backup', () => {
  test('29. Export a full backup, lose the data, restore it from the file', async ({ page }) => {
    await freshHome(page);

    // A known practice row with a recording, written straight into the app DB.
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('slp-ai');
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['attempts', 'sessions', 'audioBlobs'], 'readwrite');
          tx.objectStore('audioBlobs').put({
            id: 'blob_e2e',
            data: new Uint8Array([11, 22, 33, 44, 55]).buffer,
            mimeType: 'audio/webm',
            kind: 'attempt',
            createdAt: '2026-12-01T10:00:00.000Z',
          });
          tx.objectStore('attempts').put({
            id: 'attempt_e2e',
            childId: 'lavi',
            sound: 's',
            promptType: 'word',
            wordId: 's_sus',
            recordingBlobId: 'blob_e2e',
            mimeType: 'audio/webm',
            durationMs: 900,
            rating: 'independent',
            sessionId: 'session_e2e',
            createdAt: '2026-12-01T10:00:00.000Z',
          });
          tx.objectStore('sessions').put({
            id: 'session_e2e',
            childId: 'lavi',
            sound: 's',
            missionId: 'mission_e2e',
            startedAt: '2026-12-01T09:58:00.000Z',
            completedAt: '2026-12-01T10:02:00.000Z',
            attemptIds: ['attempt_e2e'],
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      });
    });

    await page.getByTestId('open-parent').click();
    await page.getByTestId('pin-input').fill('2468');
    await page.getByTestId('pin-submit').click();
    await page.getByTestId('nav-export').click();

    // Never backed up: a gentle reminder; after the export it reads "today".
    await expect(page.getByTestId('backup-reminder')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-zip').click(),
    ]);
    const zipPath = await download.path();
    expect(zipPath).toBeTruthy();
    await expect(page.getByTestId('backup-age')).toContainText('היום');
    await expect(page.getByTestId('backup-reminder')).toHaveCount(0);

    // The data is lost (Safari storage cleared).
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('slp-ai');
        open.onsuccess = () => {
          const tx = open.result.transaction(['attempts', 'sessions', 'audioBlobs'], 'readwrite');
          for (const s of ['attempts', 'sessions', 'audioBlobs']) tx.objectStore(s).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      });
    });
    expect(await readStore(page, 'attempts')).toHaveLength(0);

    // A foreign file is refused with a clear message.
    await page.getByTestId('restore-file').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('not a backup') });
    await expect(page.getByTestId('restore-error')).toBeVisible();
    await expect(page.getByTestId('restore-preview')).toHaveCount(0);

    // Restore: preview first, nothing written until confirmed.
    await page.getByTestId('restore-file').setInputFiles(zipPath!);
    await expect(page.getByTestId('restore-preview')).toBeVisible();
    await expect(page.getByTestId('restore-preview')).toContainText('1 ניסיונות');
    await expect(page.getByTestId('restore-preview')).toContainText('1 הקלטות');
    expect(await readStore(page, 'attempts')).toHaveLength(0);

    await page.getByTestId('restore-mode-replace').check();
    await expect(page.getByTestId('restore-replace-warning')).toBeVisible();
    await page.getByTestId('restore-mode-merge').check();
    await page.getByTestId('restore-confirm').click();
    await expect(page.getByTestId('restore-result')).toBeVisible();
    await expect(page.getByTestId('restore-result')).toContainText('1 ניסיונות');

    const attempts = await readStore<{ id: string; rating?: string; recordingBlobId: string }>(page, 'attempts');
    expect(attempts.find((a) => a.id === 'attempt_e2e')?.rating).toBe('independent');
    const sessions = await readStore<{ id: string }>(page, 'sessions');
    expect(sessions.some((s) => s.id === 'session_e2e')).toBe(true);
    const bytes = await page.evaluate(async () => {
      return new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('slp-ai');
        open.onsuccess = () => {
          const req = open.result.transaction('audioBlobs').objectStore('audioBlobs').get('blob_e2e');
          req.onsuccess = () => resolve(req.result ? Array.from(new Uint8Array(req.result.data)) : []);
          req.onerror = () => reject(req.error);
        };
        open.onerror = () => reject(open.error);
      });
    });
    expect(bytes).toEqual([11, 22, 33, 44, 55]);
  });
});

test.describe('Sticker album', () => {
  test('30. Finishing a mission earns a sticker that peels onto the complete screen and lands in the album', async ({ page }) => {
    await freshHome(page);
    await page.getByTestId('select-lavi').click();
    // The album is reachable from the world, empty before any practice.
    await expect(page.getByTestId('world-album')).toBeVisible();
    await expect(page.getByTestId('world-album-count')).toHaveText('0');

    await page.getByTestId('lavi-sound-s').click();
    await page.getByTestId('world-start').click();
    for (let i = 0; i < 60; i++) {
      if (await page.getByTestId('complete-sticker').isVisible().catch(() => false)) break;
      const skip = page.getByTestId('skip-step');
      if (!(await skip.isVisible().catch(() => false))) {
        await page.waitForTimeout(250);
        continue;
      }
      await skip.click();
      await page.waitForTimeout(200);
    }

    // The new sticker is on the complete screen, next to everything that was there.
    const earned = page.getByTestId('complete-sticker');
    await expect(earned).toBeVisible();
    await expect(earned).toContainText('+1 למדבקות');
    await expect(earned).toHaveAttribute('data-page-complete', 'false');
    await expect(page.getByTestId('lavi-medal')).toBeVisible();
    await expect(page.getByTestId('real-world-mission')).toBeVisible();
    await expect(page.getByTestId('complete-home')).toBeVisible();
    const stickerId = await earned.getAttribute('data-sticker');

    await page.getByTestId('complete-album').click();
    await expect(page.getByTestId('album-page')).toBeVisible();
    await expect(page.locator('[data-testid="album-sticker"][data-earned="true"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="album-sticker"][data-earned="false"]')).toHaveCount(5);
    await expect(page.locator('[data-testid="album-sticker"][data-earned="true"]')).toHaveAttribute('data-sticker', stickerId!);
    await expect(page.getByTestId('album-remaining')).toHaveText('עוד 5 מדבקות לדף!');
    await expect(page.getByTestId('album-golden')).toHaveAttribute('data-earned', 'false');
    // One page so far: both page buttons are there but have nowhere to go.
    await expect(page.getByTestId('album-prev')).toBeDisabled();
    await expect(page.getByTestId('album-next')).toBeDisabled();

    // Back to the world: the badge now counts his one sticker.
    await page.getByTestId('album-back').click();
    await expect(page.getByTestId('world-lavi')).toBeVisible();
    await expect(page.getByTestId('world-album-count')).toHaveText('1');

    // Niv's album is his own: still empty.
    await page.goto('/#/niv/album');
    await expect(page.getByTestId('album-page')).toBeVisible();
    await expect(page.locator('[data-testid="album-sticker"][data-earned="true"]')).toHaveCount(0);
  });
});
