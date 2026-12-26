// Generate the avatar's Hebrew voice with Google Gemini TTS. Build-time only.
//
//   node scripts/media-pipeline/generate-voice.mjs --env "/path/to/.env"
//
// Flags: --env <file>   .env holding GEMINI_API_KEY (default: ./.env, ../.env)
//        --dry-run      list what would be generated; no key needed
//        --limit <n>    generate at most n clips
//        --only <kind>  sound | syllable | word | phrase | sentence | line
//        --voice <name> Gemini prebuilt voice (default Sulafat — warm)
//        --model <id>   TTS model (default gemini-2.5-pro-preview-tts)
//        --force        regenerate even when cached
//        --keys <k1,k2> only these clips (e.g. word:ch_chita,sentence:s_sentence_3);
//                       with --force, a blocked clip is retried
//
// Output: public/generated/voice/*.mp3 (or .wav without ffmpeg) + manifest.json
// matching src/voice/voice.ts. Each clip carries a content hash: the app binds a
// parent's approval to that hash, so a regenerated clip must be approved again.
// The key is read from the environment only, sent in a header, never logged.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { GENERATED_DIR, ROOT, promptHash } from './lib.mjs';

const VOICE_DIR = join(GENERATED_DIR, 'voice');
const MANIFEST = join(VOICE_DIR, 'manifest.json');
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const FALLBACK_MODEL = 'gemini-2.5-flash-preview-tts';

function parse(argv = process.argv.slice(2)) {
  const a = { dryRun: false, force: false, limit: Infinity, only: null, keys: null, env: null, voice: 'Sulafat', model: 'gemini-2.5-pro-preview-tts', delay: 1500 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--dry-run') a.dryRun = true;
    else if (k === '--force') a.force = true;
    else if (k === '--limit') a.limit = Number(argv[++i]);
    else if (k === '--only') a.only = argv[++i];
    else if (k === '--keys') a.keys = new Set(argv[++i].split(',').map((x) => x.trim()).filter(Boolean));
    else if (k === '--env') a.env = argv[++i];
    else if (k === '--voice') a.voice = argv[++i];
    else if (k === '--model') a.model = argv[++i];
    else if (k === '--delay') a.delay = Number(argv[++i]);
  }
  return a;
}

function loadEnv(explicit) {
  const candidates = explicit ? [resolve(explicit)] : [join(ROOT, '.env'), join(ROOT, '..', '.env')];
  for (const f of candidates) {
    if (!existsSync(f)) continue;
    // Parse KEY=VALUE lines without echoing anything.
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return f;
  }
  if (explicit) throw new Error(`.env not found at ${explicit}`);
  return null;
}

// Director's notes. Gemini TTS follows natural-language style instructions.
const STYLE = {
  sound:
    'You are a warm Israeli speech therapist modelling a speech sound for a young child. ' +
    'Produce ONLY the consonant sound described, very clearly, with no vowel before or after it.',
  word:
    'You are a warm Israeli speech therapist. Say this single Hebrew word slowly and very clearly, ' +
    'in standard Israeli pronunciation, so a child can copy it. Say it once, nothing else:',
  sentence:
    'You are a warm Israeli speech therapist. Read this Hebrew sentence slowly and clearly, ' +
    'in standard Israeli pronunciation, for a child to repeat:',
  syllable:
    'You are a warm Israeli speech therapist. Say this short Hebrew nonsense syllable once, slowly and very clearly, ' +
    'exactly as written, with no word before or after it:',
  phrase:
    'You are a warm Israeli speech therapist. Say this short Hebrew phrase slowly and very clearly, ' +
    'in standard Israeli pronunciation, so a child can copy it. Say it once, nothing else:',
  line: 'You are a cheerful, warm coach for a young Israeli child. Say this in Hebrew, with energy and a smile:',
  lineEn:
    'You are a cheerful, warm coach for a young child who is learning English. ' +
    'Say this in clear, simple, slightly slow English, with energy and a smile:',
  tip:
    'You are a warm, playful Israeli speech therapist explaining to a child where the tongue goes. ' +
    'Say this in Hebrew, slowly, clearly and kindly. Where a speech sound is written repeated (like סססס or שששש), produce that sound itself:',
};

const SOUND_PROMPTS = {
  s: 'Prolong a crisp, voiceless hissing /s/ (Hebrew ס, like a snake) for about two seconds: ססססססס',
  sh: 'Prolong a soft, voiceless /ʃ/ (Hebrew שׁ, like "shh" for quiet) for about two seconds: שׁשׁשׁשׁשׁשׁ',
  ts: 'Say the affricate /ts/ (Hebrew צ) three times with a short pause between: צ... צ... צ',
  ch: 'Say the affricate /tʃ/ (Hebrew צ׳, like "ch" in chips) three times with a short pause between: צ׳... צ׳... צ׳',
};
const SOUND_LABEL = { s: 'סססס', sh: 'שששש', ts: 'צ… צ… צ', ch: 'צ׳… צ׳… צ׳' };

function buildJobs() {
  const words = JSON.parse(readFileSync(join(ROOT, 'src/content/words.json'), 'utf8'));
  const sentences = JSON.parse(readFileSync(join(ROOT, 'src/content/sentences.json'), 'utf8'));
  const lines = JSON.parse(readFileSync(join(ROOT, 'src/voice/lines.json'), 'utf8'));
  const jobs = [];
  for (const s of Object.keys(SOUND_PROMPTS)) {
    jobs.push({ key: `sound:${s}`, kind: 'sound', sound: s, text: SOUND_LABEL[s], prompt: `${STYLE.sound} ${SOUND_PROMPTS[s]}` });
  }
  for (const w of words) {
    const say = w.textWithNikud || w.text;
    // ttsHint: an optional pronunciation note for words the model gets wrong
    // (e.g. צ׳ read as צ). It only changes that word's prompt and hash.
    const hint = w.ttsHint ? ` (${w.ttsHint})` : '';
    jobs.push({ key: `word:${w.id}`, kind: 'word', sound: w.sound, text: w.text, prompt: `${STYLE.word} ${say}${hint}` });
  }
  for (const s of sentences) {
    const say = s.textWithNikud || s.text;
    const hint = s.ttsHint ? ` (${s.ttsHint})` : '';
    jobs.push({ key: `sentence:${s.id}`, kind: 'sentence', sound: s.sound, text: s.text, prompt: `${STYLE.sentence} ${say}${hint}` });
  }
  // Syllables (generated in src/content/syllables.ts; a copy is kept next to
  // this script and a unit test keeps it in sync). The latin hint pins the vowel.
  const syllables = JSON.parse(readFileSync(join(ROOT, 'scripts/media-pipeline/syllables.json'), 'utf8'));
  for (const x of syllables) {
    jobs.push({ key: `syllable:${x.id}`, kind: 'syllable', sound: x.sound, text: x.text, prompt: `${STYLE.syllable} ${x.text} (pronounced "${x.latin}")` });
  }
  const phrases = JSON.parse(readFileSync(join(ROOT, 'src/content/phrases.json'), 'utf8'));
  for (const p of phrases) {
    const say = p.textWithNikud || p.text;
    const hint = p.ttsHint ? ` (${p.ttsHint})` : '';
    jobs.push({ key: `phrase:${p.id}`, kind: 'phrase', sound: p.sound, text: p.text, prompt: `${STYLE.phrase} ${say}${hint}` });
  }
  for (const [id, l] of Object.entries(lines)) {
    jobs.push({ key: `line:${id}`, kind: 'line', text: l.text, prompt: `${STYLE.line} ${l.speak}` });
    // Bilingual guidance: the app plays the English line, then the Hebrew one.
    if (l.en) jobs.push({ key: `line:${id}@en`, kind: 'line', text: l.en, prompt: `${STYLE.lineEn} ${l.en}` });
  }
  // "The secret of the sound" narration: one line per lesson step, per child.
  const lessons = JSON.parse(readFileSync(join(ROOT, 'src/avatar/tongue/lessons.json'), 'utf8'));
  const strip = (t) => t.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
  for (const [sound, byChild] of Object.entries(lessons)) {
    for (const [child, steps] of Object.entries(byChild)) {
      steps.forEach((st, i) => {
        const say = [st.title, st.text].filter(Boolean).map(strip).join('. ');
        jobs.push({ key: `line:tip_${child}_${sound}_${i + 1}`, kind: 'line', text: say, prompt: `${STYLE.tip} ${say}` });
      });
    }
  }
  return jobs;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tts({ apiKey, model, voice, prompt }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    });
    if (res.status === 429 || res.status >= 500) {
      const wait = 4000 * 2 ** attempt;
      console.warn(`  … ${res.status}, retrying in ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const err = new Error(`Gemini TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part) throw new Error(`Gemini TTS: no audio in response: ${JSON.stringify(data).slice(0, 200)}`);
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? '')?.[1] ?? 24000);
    return { pcm: Buffer.from(part.inlineData.data, 'base64'), rate };
  }
  throw new Error('Gemini TTS: too many retries (rate limit)');
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

import { makeFast } from './make-fast.mjs';

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

function writeClip(base, pcm, rate) {
  const wavPath = join(VOICE_DIR, `${base}.wav`);
  writeFileSync(wavPath, wav(pcm, rate));
  if (!hasFfmpeg) return `${base}.wav`;
  // Trim leading/trailing silence only (inner pauses kept), normalise loudness, encode small mono mp3.
  const mp3Path = join(VOICE_DIR, `${base}.mp3`);
  const r = spawnSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', wavPath,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5',
    '-ac', '1', '-ar', '24000', '-b:a', '64k', mp3Path,
  ]);
  if (r.status !== 0) return `${base}.wav`;
  rmSync(wavPath);
  return `${base}.mp3`;
}

export async function generateVoice(args = parse()) {
  const envFile = loadEnv(args.env);
  const jobs = buildJobs().filter((j) => (!args.only || j.kind === args.only) && (!args.keys || args.keys.has(j.key)));
  const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { schemaVersion: 1, clips: {} };
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey && !args.dryRun) {
    console.error('✗ GEMINI_API_KEY not found. Pass --env "/path/to/.env" (the file is read locally; the key is never printed).');
    process.exit(2);
  }
  console.log(`voice: ${jobs.length} clips · voice=${args.voice} · model=${args.model} · ${hasFfmpeg ? 'mp3' : 'wav'}${envFile ? ` · env=${envFile}` : ''}`);
  mkdirSync(VOICE_DIR, { recursive: true });

  let model = args.model;
  let made = 0, cached = 0, failed = 0;
  for (const job of jobs) {
    if (made >= args.limit) break;
    const hash = promptHash({ p: job.prompt, v: args.voice, m: model });
    const prev = manifest.clips[job.key];
    // Clips removed by QA stay out unless --force; hand-edited clips are kept.
    if (!args.force && manifest.blocked?.[job.key]) { console.log(`⛔ ${job.key} blocked: ${manifest.blocked[job.key]}`); continue; }
    if (!args.force && prev?.edited && existsSync(join(GENERATED_DIR, '..', prev.file))) { cached++; continue; }
    if (!args.force && prev?.hash === hash && existsSync(join(GENERATED_DIR, '..', prev.file))) { cached++; continue; }
    console.log(`🗣  ${job.key}  ${job.text}${args.dryRun ? '  [dry-run]' : ''}`);
    if (args.dryRun) { made++; continue; }
    try {
      let out;
      try {
        out = await tts({ apiKey, model, voice: args.voice, prompt: job.prompt });
      } catch (e) {
        if (e.status === 404 && model !== FALLBACK_MODEL) {
          console.warn(`  model ${model} unavailable → ${FALLBACK_MODEL}`);
          model = FALLBACK_MODEL;
          out = await tts({ apiKey, model, voice: args.voice, prompt: job.prompt });
        } else throw e;
      }
      const base = job.key.replace(/[^a-zA-Z0-9_-]/g, '-');
      const file = writeClip(base, out.pcm, out.rate);
      if (manifest.blocked?.[job.key]) delete manifest.blocked[job.key]; // retried and regenerated: re-check by ear/QA
      manifest.clips[job.key] = {
        key: job.key, file: `generated/voice/${file}`, text: job.text, kind: job.kind,
        ...(job.sound ? { sound: job.sound } : {}),
        voice: args.voice, model, hash: promptHash({ p: job.prompt, v: args.voice, m: model }),
      };
      writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
      made++;
      await sleep(args.delay);
    } catch (e) {
      failed++;
      console.error(`  ✗ ${job.key}: ${e.message}`);
      if (e.status === 400 || e.status === 401 || e.status === 403) break; // bad key/request: stop early
    }
  }
  console.log(`✓ voice: ${made} generated, ${cached} cached, ${failed} failed → ${VOICE_DIR}`);
  if (!args.dryRun && made) makeFast();
  if (!args.dryRun && made) console.log('Next: the parent listens and approves each clip in the app (אזור הורים → אישור קול האווטר).');
  return { made, cached, failed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateVoice().catch((e) => { console.error(e.message); process.exit(1); });
}
