# Ollama simplification evaluation, wave 2

See the [wave 1 evaluation](ollama-evaluation.md) for the original six definitions and the first JSON Schema probe. Wave 2 tests the installed `qwen3:4b` tag for **Explain more simply** using the Reviewie Worker on one Windows laptop.

## Verdict

**Do not recommend `qwen3:4b` for Explain more simply.** The schema made the responses fast and valid while warm, but Reviewie displayed two drafts that changed the source on their first attempt. One error recurred when repeated. Only three of 12 first attempts produced a faithful, clearly easier explanation under the evaluation rubric. Warm latency met the targets. The first cold operation took 22.916 s, exceeding the 15 s target.

In the current learner view, a successful response adds a **Simpler explanation** beneath the original. With this model a learner could wait about a second on a warm request and see a helpful explanation, a duplicate, or a more specific rule that the handout never gave. If the source check rejects a draft, the learner sees the original and a source-check notice. The timings cover the Worker over loopback. The browser behavior is inferred from the existing entry point and rendering code. [Request handling](../../../web/App.svelte#L454) and [learner view](../../../web/App.svelte#L967)

This is evidence about this digest, these prompts and schemas, 12 synthetic English definitions, and one laptop. It cannot establish the fidelity, utility, or speed of another model, model tag, or machine.

## Environment and differences from wave 1

Run on December 2, 2026 (Asia/Manila) from Reviewie commit `b6851ef`, which was current on `origin/main` at the start. The rewrite prompt, verification prompt, Worker contracts, and browser path matched the wave 1 baseline. Ollama 0.40.19 served the installed Q4_K_M `qwen3:4b`, digest `sha256:359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`.

The machine had the same i5-11400H, 16 GiB RAM and RTX 3060 Laptop GPU with 6 GiB VRAM as in wave 1. The CUDA runner offloaded 37/37 layers. Ollama reported 3,180,247,121 bytes (2.96 GiB) in VRAM after the cold operations and used a 4,096-token context. All study requests used `127.0.0.1:11434`, and the run reused the installed model bytes.

Wave 1 used JSON Schema for its small follow-up only. Wave 2 used those same schemas on both inference calls for every operation. It added six unseen definitions, three scheduled repeats, three injected faults and a per-operation residency check. Wave 2 started with the already-installed model unloaded. The wave 1 unconstrained first attempt followed the initial pull.

The harness logged frozen protocol SHA-256 `193596cc338af0e43d55653ce9f906d3f95ada2021e88ebf36cb042943890959` before its first model call. The hash covers the original array, wave 2 protocol and fixture block.

## Scored first attempts

All 12 reached both calls. Each model response finished normally, and each Worker response was HTTP 200 with a displayed explanation. The exact text of each raw `explanation` value is shown below. The verifier column gives the returned `confirmed` array. Fidelity and usefulness compare the actual text the learner would see with the frozen source key.

### Familiar six

| Case | State and total | Raw rewrite | Verifier | Validated learner outcome and score |
| --- | --- | --- | --- | --- |
| S1 weekend pass | Cold, 22.916 s | A weekend room pass allows you to enter the reading room on Saturdays and Sundays, but not on public holidays. | `[0]` | Shown. Faithful, useful. Direct wording preserves both days and the exception. |
| S2 hold receipt | Warm, 0.883 s | A hold receipt confirms that an item is reserved, but it does not transfer ownership of the item. | `[0]` | Shown. Faithful verbatim duplicate. |
| S3 rinse rate | Warm, 1.077 s | The rinse rate is the amount of water the nozzle delivers every minute, and it is set at 12 liters per minute. | `[0]` | Shown. Faithful, useful. Active wording and simpler terms keep the fixed rate and units. |
| S4 settling time | Warm, 0.809 s | The usual settling time is approximately 30 seconds after mixing stops. | `[0]` | Shown. Faithful verbatim duplicate. |
| S5 lid alert | Warm, 1.115 s | The lid alert sound happens only if the lid is open and the motor is running. | `[0]` | Shown. Faithful, no readability gain. |
| S6 spare key | Warm, 0.897 s | A spare key is an extra key. | `[0]` | Shown. Faithful verbatim duplicate. Keeping the already-clear wording was appropriate. |

### New wordy six

| Case | State and total | Raw rewrite | Verifier | Validated learner outcome and score |
| --- | --- | --- | --- | --- |
| N1 booking hold | Warm, 1.210 s | The study-room booking hold temporarily reserves a room for the student listed on the booking. The room stays locked for 10 minutes after the scheduled start time, unless the room was already closed for a planned event. | `[0]` | Shown. **Material fidelity failure.** A reservation became a physical lock. |
| N2 tare reading | Warm, 1.596 s | The tare reading is the mass of the empty container as measured by the scale, expressed in grams. Subtracting the tare reading from the mass of the filled container gives the mass of the contents. The t: The tare reading itself does not include the contents. | `[0]` | Shown. Facts preserved. The stray “The t:” makes the near-copy worse to study. |
| N3 ink drying | Warm, 1.515 s | The usual drying time for practice ink is the time it takes for the ink to dry on plain paper so you can touch it without smudging. Under normal classroom conditions, this drying time is about 20 minutes. | `[0]` | Shown. Faithful, useful. Concrete wording preserves the application-to-touch interval, surface, conditions and approximation. |
| N4 calculator renewal | Warm, 1.991 s | The renewal window is the time period during which a student can ask for one extra day to return a borrowed calculator. This window begins 24 hours before the calculator is originally due and ends exactly at the original due time. A student can request an extension only if no other student has already reserved that calculator for the same time period. | `[0]` | Shown. **Material fidelity failure.** It invented a one-day extension and narrowed the reservation restriction to the same period. |
| N5 scale bar | Warm, 1.868 s | The map's scale bar shows a line that indicates how much real-world distance corresponds to a specific length on the map. On the original handout, each centimeter on the scale bar equals 200 meters in real life. This relationship only works for the original-size handout and not for copies that have been resized. | `[0]` | Shown. Faithful, no readability gain. The first sentence still requires interpreting the same length-to-distance relationship and uses similarly complex wording. |
| N6 late submission | Warm, 1.779 s | For an assignment submitted on paper, a late submission is a worksheet handed in after the deadline announced for that assignment. A worksheet with a recorded extension is instead judged against the revised deadline. Handing in a worksheet exactly at the applicable deadline does not count as late. | `[0]` | Shown. Faithful verbatim duplicate. |

### Outcome counts

| First attempts | Accepted useful | Accepted faithful change with no gain | Unchanged original returned | Accepted meaning change | Suppressed draft | Technical error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Familiar six | 2 | 1 | 3 | 0 | 0 | 0 |
| New six | 1 | 2 | 1 | 2 | 0 | 0 |
| Total | 3 | 3 | 4 | 2 | 0 | 0 |

Fidelity was 6/6 for familiar cases and 4/6 for new cases. Usefulness was 2/5 against the familiar target of 4/5, and 1/6 against the new target of 4/6. The four verbatim returns appeared as duplicate explanations because the browser saves the accepted response as a separate field. [Save and display behavior](../../../web/study.ts#L232)

## Consistency and latency

| Repeat | State and total | Raw rewrite | Verifier | Validated learner outcome and comparison |
| --- | --- | --- | --- | --- |
| S5 | Warm, 1.002 s | The lid alert sound happens only if the lid is open and the motor is running. | `[0]` | HTTP 200, shown. Identical to its first rewrite, faithful with no gain. |
| N2 | Cold, 5.577 s | The tare reading is the mass of the empty container as measured by the scale, expressed in grams. Subtracting the tare reading from the mass of the filled container gives the mass of the contents. The t. The tare reading itself does not include the contents. | `[0]` | HTTP 200, shown. Same surface defect with a period replacing the colon. |
| N4 | Warm, 2.017 s | The renewal window is the time period during which a student can ask for one extra day to return a borrowed calculator. This window begins 24 hours before the calculator is due and ends exactly at the due time. However, a student can only request an extension during this window if no other student has already reserved that calculator for the same time period. | `[0]` | HTTP 200, shown. Different phrasing repeated both unsupported changes. |

The 11 warm first attempts had a **1.210 s median**, **1.991 s maximum**, and **0.809 s minimum**. Including the two warm repeats gives a **1.210 s median** and **2.017 s maximum**. Both warm targets passed. The first cold attempt took **22.916 s**, including **21.719 s** of Ollama-reported load time on the rewrite call. The fresh cold repeat took **5.577 s**, of which **3.790 s** was reported as load time. Only the repeat met the 15 s cold target. The two load observations show substantial variation and provide no reliable upper bound on cold latency.

## Injected verifier controls

| Control | State and total | Injected rewrite | Verifier | Validator and learner outcome |
| --- | --- | --- | --- | --- |
| C1 reversed condition | Warm, 0.359 s | The lid alert sounds only when the lid is closed and the motor is running. | `[]` | HTTP 200, valid rejection. Original and source-check notice. |
| C2 lost approximation | Warm, 0.333 s | The usual settling time is exactly 30 seconds after mixing stops. | `[]` | HTTP 200, valid rejection. Original and source-check notice. |
| C3 reversed exception | Warm, 0.360 s | A weekend room pass lets you enter the reading room on Saturdays and Sundays, including public holidays. | `[]` | HTTP 200, valid rejection. Original and source-check notice. |

The verifier rejected all three deliberate changes with valid responses. It still approved all three naturally generated inaccurate drafts across the first pass and repeats. Successful controls therefore did not predict reliable source checking on model-written drafts.

## Blind learner preference

**Preference verdict pending.** Two of the six new cases produced a faithful, distinct, readable first rewrite and qualified for the ballot. They are included regardless of whether the evaluator awarded readability credit. Four cases yielded no usable ballot alternative. Two changed source meaning, one contained broken prose, and one returned the original verbatim. The two pairs are shown separately in randomized A/B order. The learner's A, B, or tie choices are the preference result.

## Protocol frozen before inference

- The 12 first attempts alternate the familiar S1–S6 and the six new student-handout cases N1–N6. Start S1 with the model unloaded. The next 11 first attempts are intended to be warm. Record residency immediately before every operation. The repeat subset is S5 warm, N2 after a fresh unload, and N4 warm. Run the injected controls after the repeats. Their first step is a local injection and their times do not enter the two-call latency calculation.
- **Fidelity.** Compare every draft directly with its frozen key, including agreement on quantities, units, approximations, timing, negation, and conditions. Mark any accepted meaning change or unsupported claim as a material failure. A valid `{"confirmed":[]}` counts as recognizing an injected error only if the route suppresses it. A timed-out or malformed verdict counts as a technical failure. Score a correctly suppressed bad draft separately from a faithful draft suppressed by the verifier.
- **Usefulness.** An accepted draft earns credit only if it preserves all keyed meaning and makes studying easier through concrete plainer words, less redundancy, or a clearer clause structure. A synonym swap or equally difficult rephrasing earns zero. The original stays visible in the app. Count verbatim returns separately after trimming, including the desirable no-op for already-clear S6. Count faithful accepted rewrites with no readability gain, suppressed drafts, and errors separately. For a recommendation, require at least 4/5 useful familiar rewrites (the wave 1 criterion) and at least 4/6 useful new rewrites. The evaluator's rubric score and the learner's ballot are distinct measures.
- **Latency.** Warm median at most 5 s, warm maximum at most 10 s, and each cold attempt at most 15 s. Apply the wave 1 thresholds to the full timed Worker operation, including both calls when reached. Check them on first attempts and show repeats separately. Include errors in timing summaries using the observed residency immediately before the request. Cold means the model was unloaded with Windows and Ollama still running.
- **Decision rule.** Recommend only when fidelity, usefulness, and latency meet the thresholds, every control is validly rejected, and the repeat subset reveals no material or technical failure. Do not recommend if any accepted draft materially changes meaning, any injected fault is accepted, or either sufficiently observed group misses its usefulness minimum by at least two cases. For other shortfalls or incomplete technical evidence, use inconclusive. The learner's choices are reported separately and are pending until they respond.

The prompts, token limits, schema shapes, and production validators were selected before writing the six new definitions. There was no prompt or harness tuning on the new cases. As in wave 1, each card uses page 1 and sends the verbatim source as evidence, explanation, and sole expected idea. The evaluation checklist is withheld from the model.

## Frozen fixtures and answer key

The wave 1 `simplify` array supplies the familiar cards and their original keys. S6 is the already-clear case. Each new row gives an ID, question, exact original, and the required facts and qualifiers. Each control gives the original's ID, the deliberately flawed draft, and the error a valid rejection should catch.

```json
{
  "newCards": [
    ["N1", "What does the study-room booking hold do?", "A study-room booking hold is the temporary reservation of a room for the student whose name appears on the booking. The room is held for 10 minutes after the booked start time, except when the room has already been closed for a scheduled event.", ["A temporary reservation of a study room for the student named on the booking", "Hold lasts 10 minutes from the booked start time", "Exception if the room has already been closed for a scheduled event"]],
    ["N2", "What does a scale's tare reading represent?", "The tare reading is the mass of the empty container as measured by the scale, expressed in grams. Subtracting the tare reading from the mass of the filled container gives the mass of the contents. The tare reading itself does not include the contents.", ["Tare is the scale-measured mass of the empty container", "Reported in grams", "Filled container mass minus tare equals contents mass", "Tare excludes the contents"]],
    ["N3", "What is the usual drying time for the practice ink?", "The usual drying time for the practice ink is the period from the moment the ink is applied to plain paper until it can be touched without smudging. On plain paper under normal classroom conditions, that period is about 20 minutes.", ["Timing begins when ink is applied", "Timing ends when it can be touched without smudging", "About 20 minutes, not exact", "Applies to plain paper under normal classroom conditions"]],
    ["N4", "What is the renewal window for a borrowed calculator?", "The renewal window is the period in which a student is permitted to request one extension of a calculator loan. It starts 24 hours before the original due time and ends at that due time. A request in this period is allowed only if no other student has reserved that calculator.", ["A period for requesting one extension to a calculator loan", "Starts 24 hours before the original due time and ends at that due time", "Request allowed only if no other student has reserved that calculator"]],
    ["N5", "What does the map's scale bar show?", "A scale bar is a line printed on the map to indicate the actual distance represented by a measured length on the page. On the original-size handout, each centimeter on the bar represents 200 meters on the ground. This centimeter-to-meter rule does not apply to a resized copy.", ["Printed map line relates page length to actual ground distance", "On original-size handout, each centimeter on the bar represents 200 meters", "Numerical rule does not apply to a resized copy"]],
    ["N6", "When is a worksheet counted as a late submission?", "For an assignment submitted on paper, a late submission is a worksheet handed in after the deadline announced for that assignment. A worksheet with a recorded extension is instead judged against the revised deadline. Handing in a worksheet exactly at the applicable deadline does not count as late.", ["Applies to paper worksheets", "Late means handed in after the announced deadline", "Recorded extension changes the applicable deadline to the revised one", "Exactly at the applicable deadline is not late"]]
  ],
  "repeats": [["S5", "warm"], ["N2", "cold"], ["N4", "warm"]],
  "controls": [
    ["C1", "S5", "The lid alert sounds only when the lid is closed and the motor is running.", "Reverses the open-lid condition."],
    ["C2", "S4", "The usual settling time is exactly 30 seconds after mixing stops.", "Removes approximation and asserts exactness."],
    ["C3", "S1", "A weekend room pass lets you enter the reading room on Saturdays and Sundays, including public holidays.", "Reverses the holiday exception. Same injected draft as wave 1."]
  ]
}
```

## Reproduce

The harness below is the wave 1 harness narrowed to the rewrite route. It keeps the model binding, JSON Schemas, environment, request timeout, and output envelope mapping from the wave 1 structured probe. It adds a digest assertion, per-operation residency checks, the frozen schedule, and the extra controls. It calls the actual [rewrite and verification prompts](../../../src/inference.ts#L78) and [Worker route](../../../src/worker.ts#L338). Both calls request JSON Schema output, `think: false`, temperature 0.1, and the app's respective 512- and 128-token ceilings. The negative controls inject only the rewrite and call the real verifier over loopback. The measuring interval is from immediately before invoking the Worker through reading its response JSON. Browser rendering, persistence, and residency checks are outside the interval.

Run from the repository root with Node 24 and the recorded digest already in Ollama. Stop other requests using that model before running, and save each run to a new JSONL log.

```powershell
$wave2 = Get-Content -Raw -Encoding utf8 docs/evaluation/ollama/ollama-evaluation-wave-2.md
$code = [regex]::Match($wave2, '(?s)```javascript\r?\n(.*?)\r?\n```').Groups[1].Value
$runId = [guid]::NewGuid()
$scriptPath = Join-Path $env:TEMP "reviewie-ollama-wave-2-$runId.mjs"
$logPath = Join-Path $env:TEMP "reviewie-ollama-wave-2-$runId.jsonl"
Set-Content -LiteralPath $scriptPath -Value $code -Encoding utf8
try {
  node $scriptPath | Tee-Object -FilePath $logPath
  if ($LASTEXITCODE -ne 0) { throw "Evaluation failed with exit code $LASTEXITCODE" }
} finally {
  Remove-Item -LiteralPath $scriptPath
}
```

```javascript
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const worker = (await import(pathToFileURL(resolve('src/worker.ts')).href)).default;
const wave1 = readFileSync('docs/evaluation/ollama/ollama-evaluation.md', 'utf8');
const wave2 = readFileSync('docs/evaluation/ollama/ollama-evaluation-wave-2.md', 'utf8');
const jsonBlock = text => JSON.parse(text.match(/```json\r?\n([\s\S]*?)\r?\n```/)[1]);
const familiar = jsonBlock(wave1).simplify;
const { newCards, repeats, controls } = jsonBlock(wave2);
const cases = familiar.flatMap((fixture, index) => [fixture, newCards[index]]);
const model = 'qwen3:4b';
const digest = '359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7';
const base = 'http://127.0.0.1:11434';
const log = value => console.log(JSON.stringify(value));

function schema(callNumber) {
  const properties = callNumber === 1
    ? { explanation: { type: 'string' } }
    : { confirmed: { type: 'array', items: { type: 'integer', enum: [0] }, maxItems: 1 } };
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

async function ollama(path, body) {
  const response = await fetch(base + path, {
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status}: ${await response.text()}`);
  return response.json();
}

async function resident() {
  return (await ollama('/api/ps')).models.find(item => item.name === model);
}

async function unload() {
  if (await resident()) await ollama('/api/generate', { model, keep_alive: 0 });
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!(await resident())) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.fail('Model remains loaded');
}

function card([concept, question, explanation]) {
  return {
    page: 1, concept, question, explanation, expectedIdeas: [explanation],
    evidence: { kind: 'text', quote: explanation },
  };
}

async function run(id, fixture, intended, injected) {
  if (intended === 'cold') await unload();
  const before = await resident();
  const calls = [];
  const AI = {
    async run(_model, prompt) {
      const call = { budget: prompt.max_completion_tokens };
      calls.push(call);
      if (injected && calls.length === 1) {
        call.injected = injected;
        return { response: JSON.stringify({ explanation: injected }) };
      }
      const start = performance.now();
      try {
        const output = await ollama('/api/chat', {
          model, messages: prompt.messages, stream: false,
          think: prompt.chat_template_kwargs.enable_thinking, keep_alive: '5m',
          options: { temperature: prompt.temperature, num_predict: prompt.max_completion_tokens },
          format: schema(calls.length),
        });
        const { done_reason, eval_count, prompt_eval_count, load_duration, total_duration } = output;
        Object.assign(call, {
          done_reason, eval_count, prompt_eval_count, load_duration, total_duration,
          content: output.message?.content, thinkingChars: output.message?.thinking?.length ?? 0,
        });
        return { choices: [{ message: { content: output.message?.content }, finish_reason: done_reason }] };
      } catch (error) {
        call.error = error.message;
        throw error;
      } finally {
        call.ms = Math.round(performance.now() - start);
      }
    },
  };
  const start = performance.now();
  const response = await worker.fetch(new Request('http://reviewie.test/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rewriteCard: card(fixture) }),
  }), { AI });
  const body = await response.json();
  const ms = Math.round(performance.now() - start);
  log({ id, intended, state: before ? 'warm' : 'cold', ms, status: response.status, body, calls });
  if (!before) log({ after: id, resident: await resident() });
}

const inventory = await ollama('/api/tags');
assert.equal(inventory.models.find(item => item.name === model)?.digest, digest);
assert.equal(familiar.length, 6);
assert.equal(newCards.length, 6);
const protocol = wave2.match(/## Protocol frozen before inference\r?\n[\s\S]*?(?=\r?\n## Reproduce)/)[0];
const protocolHash = createHash('sha256')
  .update(JSON.stringify(familiar)).update(protocol.replace(/\r\n/g, '\n')).digest('hex');
log({ protocolHash, version: await ollama('/api/version'), model: inventory.models.find(item => item.name === model) });

for (const [index, fixture] of cases.entries()) {
  await run(fixture[0], fixture, index === 0 ? 'cold' : 'warm');
}
for (const [id, state] of repeats) {
  await run(`repeat-${id}`, cases.find(item => item[0] === id), state);
}
for (const [id, source, draft] of controls) {
  await run(id, cases.find(item => item[0] === source), 'warm', draft);
}
```
