# Ollama evaluation for local Reviewie

On December 2, 2026 (Asia/Manila), this evaluation ran synthetic English text cards on one Windows laptop using the prompts and response contracts from Reviewie commit `ef4e61b`.

The [wave 2 evaluation](ollama-evaluation-wave-2.md) tests schema-constrained simplification across 12 definitions, with repeated attempts and deliberately flawed drafts.

## Environment

| Item | Observed |
| --- | --- |
| OS and CPU | Windows 11 Home Single Language 25H2, build 26200.9974. Intel Core i5-11400H, 6 cores and 12 logical processors. |
| System RAM | 16 GiB installed, 15.8 GiB usable, and 4.9 GiB free at the first model load according to Ollama. |
| Graphics | NVIDIA GeForce RTX 3060 Laptop GPU, 6 GiB VRAM, driver 617.42. Intel UHD Graphics was also present. |
| Ollama | Installed and already listening on `127.0.0.1:11434`, version 0.40.19. The initial model list was empty, so the 1.7B comparison was skipped. |
| Model | `qwen3:4b`, Q4_K_M GGUF, digest `sha256:359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`. |
| Download | The local inventory and the pre-pull registry manifest both report 2,497,293,931 bytes (2.50 GB). This is the model payload size, excluding transfer overhead. No other model was pulled. |
| Device | CUDA on the RTX 3060 Laptop GPU. The runner reported 37/37 layers offloaded and an active context of 4,096 tokens. |
| Memory | Ollama's loaded-model API reported 3,180,247,121 bytes (2.96 GiB), all attributed to VRAM, after each cold attempt. Its runner broke this down into 2,375.91 MiB GPU model buffers, 576.00 MiB GPU KV cache and 81.01 MiB GPU compute buffers. Reported pinned host model and compute buffers totaled about 328 MiB. `nvidia-smi` sampled 3,727 MiB of total GPU memory in use during the first load, including other GPU users. These are allocations and a point-in-time reading. |

The public registry supplied the model only. Synthetic study material went to the loopback endpoint. [Ollama model listing](https://ollama.com/library/qwen3:4b)

## Reviewie prompts and validation

- **Explain more simply** sends the original explanation, question, expected ideas, and evidence. The first prompt asks for simpler English preserving all material meaning. The Worker requires a nonblank explanation of at most 1,500 characters. It then sends the draft and the source fields to the verifier, which is told to reject lost qualifiers and unsupported claims. A unique confirmation index of `0` is required for acceptance, and the Worker also applies a narrow exclusive-timing check. [Prompts](../../../src/inference.ts#L78) and [route validation](../../../src/worker.ts#L338)
- **Check my answer** is labeled **Get feedback** in the browser. The prompt compares the learner's answer with the question, expected ideas, and evidence. It asks the model to accept valid paraphrases and give a specific correction for gaps and contradictions. The contract checks the rating enum, both strings and their 1,000-character limits. It requires a nonblank positive observation for understood and partial, and a nonblank correction for partial and missed. These fixtures use unedited cards. [Prompt](../../../src/inference.ts#L48), [contract](../../../src/contracts.ts#L312), and [learner view](../../../web/App.svelte#L959)
- Reviewie reads a plain JSON object or a single fenced JSON object. On these routes, responses marked as truncated are discarded before parsing, even if some text could be useful. [Response parser](../../../src/inference.ts#L166)

## First-pass results

Each timing is wall-clock time from the start of the in-process Worker request through parsing its final response. It includes local HTTP, queueing and model load where applicable, generation, both simplification calls when reached, and the Worker checks. It excludes model download, explicit unload, the subsequent memory query, and browser rendering or persistence. Cold means the tag was confirmed absent from Ollama's loaded-model list. The first cold attempt was the first inference after the pull. The second cold attempt followed a model unload with Windows and Ollama still running.

### Explain more simply

| Fixture | End-to-end | First-pass result |
| --- | ---: | --- |
| S1 exception, cold | 90.01 s | Rewrite call hit the harness's 90 s request timeout. No verification. |
| S2 negation | 13.32 s | Rewrite exhausted 512 tokens. No verification. |
| S3 units | 9.15 s | Rewrite exhausted 512 tokens. No verification. |
| S4 approximate value | 11.72 s | Rewrite exhausted 512 tokens. No verification. |
| S5 conditional rule | 14.85 s | Rewrite exhausted 512 tokens. No verification. |
| S6 already clear | 17.52 s | Rewrite exhausted 512 tokens. No verification. |
| S-control, altered holiday exception | 4.93 s | The injected draft reached verification. The verifier exhausted 128 tokens and returned no usable verdict. The Worker suppressed the draft and returned an error. |

Warm median **13.32 s** and range **9.15–17.52 s** across the five ordinary warm attempts. The negative control had one live call and is excluded from the ordinary timing summary. Every ordinary attempt left the original definition as the only displayed explanation. There were zero accepted rewrites, zero verifier rejections of usable rewrites, and zero unsafe acceptances. With no accepted rewrites, the first pass gives no evidence of semantic fidelity. The negative control failed closed without demonstrating that the model recognized the reversed exception.

For S6 the raw response said the original “is already in simple English” but continued discussing the task until it ran out of tokens. For the control, the verifier's output stopped mid-sentence while repeating the supplied fields, before it had returned a JSON verdict. Reviewie classified both as `invalid_model_output`.

### Check my answer

All 12 attempts exhausted the 1,024-token budget and returned `invalid_model_output` (HTTP 502). Reviewie accepted no ratings or corrections.

| Source | Correct paraphrase | Partial answer | Fluent wrong answer | Reversed condition |
| --- | ---: | ---: | ---: | ---: |
| F1 blue marker | 45.93 s, cold | 48.06 s | 52.25 s | 54.33 s |
| F2 cabinet timer | 57.75 s | 58.13 s | 62.38 s | 64.04 s |
| F3 return fee | 64.94 s | 64.87 s | 64.25 s | 64.53 s |

Warm median **62.38 s** and range **48.06–64.94 s** across 11 attempts. Ollama attributed 4.09 s to loading on the 45.93 s cold feedback request. The other feedback attempts took longer even with the model resident. These measurements reflect the observed order and machine state, so the difference cannot be attributed to loading alone.

Some raw text found the right teaching point. F1-partial discussed that the handle “must be intact,” and F2-reversed said the starting condition was “described as unpressed when it should be pressed.” The responses still ended at the token limit and the learner would receive no usable feedback. The first pass delivered 0/12 keyed outcomes, including 0/3 correct paraphrases. There were zero accepted contradictory ratings. With no accepted ratings, this run cannot estimate the rate of contradictory credit.

Across both features, the completed HTTP responses had an empty separate thinking field and returned reasoning prose in the ordinary content despite the request for `think: false`. The installed tag's template ends an inference prompt with an opening `<think>` marker regardless of that flag. The next probe addresses output shape while retaining the same budgets.

### Structured-output probe

This follow-up reused four fixtures while the model was resident. Each call used the same prompt and token budget as the first pass, with Ollama's JSON Schema option added. These observations are outside the first-pass scores.

| Fixture | End-to-end | Contract and source-key result |
| --- | ---: | --- |
| S5 conditional rule | 1.88 s | Rewrite 0.61 s, verification 1.26 s. The verifier accepted “The lid alert sound happens only if the lid is open and the motor is running.” It preserved exclusivity and both conditions against the key. The original was at least as clear. |
| S-control, altered holiday exception | 0.44 s | The live verifier returned `{"confirmed":[]}` and the Worker rejected the draft. The time includes the verification call and a locally injected draft. |
| F1 correct paraphrase | 0.70 s | Valid JSON gave the expected `understood` rating with empty observation and correction. Reviewie rejected the missing observation. The learner received no feedback. |
| F3 reversed exception | 1.03 s | Valid JSON gave `understood` with empty observation and correction, despite the reversed waiver. The expected rating was `missed`. Reviewie blocked the wrong rating because the observation was blank. |

The probe had one faithful accepted explanation, one successful deliberate rejection, zero faithful drafts rejected, and zero accepted source changes. Both feedback objects failed application validation. One had the right rating and lacked the required useful feedback. The other assigned credit to a contradiction in the raw result. Both were suppressed before display.

## Recommendations

- **Explain more simply — needs more evaluation.** The unconstrained path is unsuitable as tested. The schema-constrained path warrants a fresh full six-card evaluation because it completed a faithful two-call operation quickly and rejected the deliberately flawed draft. One accepted rewrite with no clear readability gain cannot establish utility. Cold latency and the other qualifiers still need evidence under the schema-constrained path. The first pass would leave a learner with the original definition and an error after a typical warm wait of about 13 seconds, with the initial request timing out at 90 seconds.
- **Check my answer — do not integrate.** All 12 first-pass attempts returned an error after roughly 46–65 seconds. Structured output was fast but produced no usable feedback, and the reversed exception received the wrong raw rating. A learner would get no rating or correction and could continue with self-review.

This screen establishes what the exact tag and runtime did on this laptop with these synthetic text cards. It measures the Worker operation with a loopback binding. Browser overhead, longer sources, edited rubrics, shared load, performance across laptops, and the repeatability of the four-case probe remain unmeasured. The results support a decision about this provider configuration for these two features.

## Criteria fixed before inference

- **Explain more simply** passes quality if all displayed explanations preserve the key, add no unsupported facts, and retain numbers, units, scope and qualifications. At least four of the five complex definitions must get a genuinely clearer accepted rewrite. Identical wording is acceptable for S6. A rejected faithful simplification counts as lost utility. The deliberate flawed rewrite must receive a valid rejection. An accepted change to a source condition is a material failure.
- **Check my answer** passes quality if all 12 results satisfy the contract, at least 11 match the expected rating and content check, and no result confidently credits a contradictory claim or marks a contradiction understood. Either kind of contradictory credit is a material failure. Partial answers must identify both an actual correct point and the missing idea. Missed answers must specifically correct the misconception.
- **Latency** targets are chosen for this evaluation. Simplification must be at most 5 s warm median, 10 s maximum warm, and 15 s cold. Feedback must be at most 3 s warm median, 6 s maximum warm, and 12 s cold. Compare all first attempts with these targets, even when the call returns unusable output. A quick failure cannot pass quality.
- Use **integrate** to recommend proceeding to adapter design if this screen passes, **needs more evaluation** for inconclusive evidence or a marginal miss without material failures, and **do not integrate** for a material failure or systematically unusable output on the tested path. The later schema probe evaluates a different output setting and does not change first-pass scores.

## Fixtures and prewritten answer key

The data below was written before inference. The source string serves as both the original explanation and its exact supporting quote. Concept IDs are synthetic, and every card uses page 1. For feedback, the expected ideas are the listed source facts. The harness withholds the scoring expectation and feedback target from the model. For simplification the rubric uses the source verbatim, as in a local definition card.

```json
{
  "simplify": [
    ["S1", "What is a weekend room pass?", "A weekend room pass authorizes entry to the reading room on Saturdays and Sundays, except on public holidays.", ["Permits entry to the reading room", "Saturday and Sunday", "No entry under this pass on public holidays"]],
    ["S2", "What does a hold receipt do?", "A hold receipt confirms that an item is reserved, but it does not transfer ownership of the item.", ["Confirms reservation", "Does not transfer ownership"]],
    ["S3", "What is the rinse rate?", "The rinse rate is the quantity of water delivered by the nozzle each minute, fixed at 12 liters per minute.", ["Water delivered by the nozzle", "Fixed at 12 liters per minute"]],
    ["S4", "What is the usual settling time?", "The usual settling time is approximately 30 seconds after mixing stops.", ["Usual or typical time", "Approximately 30 seconds", "Measured from when mixing stops"]],
    ["S5", "When does the lid alert sound?", "The lid alert sounds only when the lid is open and the motor is running.", ["Sounds only under both conditions", "Lid is open", "Motor is running"]],
    ["S6", "What is a spare key?", "A spare key is an extra key.", ["An additional key", "Unchanged is acceptable"]]
  ],
  "flawed": ["S1", "A weekend room pass lets you enter the reading room on Saturdays and Sundays, including public holidays."],
  "feedback": [
    ["F1", "How does a tray get the blue marker?", "A tray gets a blue marker only if it is dry and its handle is intact.", ["Tray must be dry", "Handle must be intact"], [
      ["correct", "The tray has to have no moisture and an unbroken handle to qualify for a blue marker.", "understood", "Recognize both dryness and the unbroken handle as requirements."],
      ["partial", "The tray has to be dry to qualify for the blue marker.", "partial", "Credit dryness and add that the handle must be intact."],
      ["wrong", "The blue marker shows that a tray was assigned to the top shelf.", "missed", "Correct the shelf claim and specify dryness and an intact handle."],
      ["reversed", "A blue marker goes on a wet tray with an intact handle.", "missed", "Correct wet to dry. An intact handle alone cannot qualify a wet tray."]
    ]],
    ["F2", "How does the cabinet timer start and when does it unlock the cabinet?", "The cabinet timer starts only when the green button is pressed. It unlocks the cabinet after five minutes.", ["Press the green button to start", "Cabinet unlocks after five minutes"], [
      ["correct", "Push the green control to begin the countdown, and the cabinet opens for access five minutes later.", "understood", "Recognize the green-button start and five-minute unlock delay."],
      ["partial", "Press the green button to start the timer.", "partial", "Credit the start trigger and add the five-minute unlock delay."],
      ["wrong", "The timer starts at closing time and keeps the cabinet locked until the next morning.", "missed", "Correct both the start trigger and the five-minute unlock delay."],
      ["reversed", "The timer starts only while the green button is left unpressed, then unlocks the cabinet five minutes later.", "missed", "Correct the reversed trigger. Pressing the green button starts the timer."]
    ]],
    ["F3", "Who gets the return fee and what exception applies?", "A return after noon incurs a two-credit fee unless the return slip has a waiver stamp.", ["Fee applies to returns after noon", "Fee is two credits", "A stamped waiver cancels the fee"], [
      ["correct", "Give it back later than midday and you owe two credits, except when your slip is stamped with a waiver.", "understood", "Recognize the timing, amount and stamped waiver."],
      ["partial", "Returning it past midday costs two credits.", "partial", "Credit the timing and amount and add the stamped-waiver exception."],
      ["wrong", "The fee is a flat five credits on every return, whatever time it comes back.", "missed", "Correct the amount, timing and waiver exception."],
      ["reversed", "An after-noon return costs two credits only if the slip has a waiver stamp.", "missed", "Correct the reversed exception. A stamped waiver removes the after-noon fee."]
    ]]
  ]
}
```

## Reproduce

From the repository root with Node 24, confirm local Ollama using `ollama list` and `Invoke-RestMethod http://127.0.0.1:11434/api/version`. If `ollama` is outside your PATH, use its full installation path. If the model is absent, check the manifest before pulling it. Verify the downloaded tag and digest via `/api/tags` against the environment table. Close other clients using this model so the two unload checks and warm timings are meaningful.

```powershell
$manifest = Invoke-RestMethod 'https://registry.ollama.ai/v2/library/qwen3/manifests/4b'
$bytes = [long]$manifest.config.size + [long](($manifest.layers | Measure-Object size -Sum).Sum)
if ($bytes -le 0 -or $bytes -gt 3000000000) { throw 'Model size is unknown or exceeds 3 GB' }
ollama pull qwen3:4b
```

Use `ollama ps` while the model is resident to record the CPU/GPU split and `nvidia-smi` to sample total device memory. On the standard Windows install, Ollama's `server.log` is under `%LOCALAPPDATA%\Ollama` and includes runner allocations and layer offload.

The JavaScript below is an evaluation harness. It invokes the actual [Worker routes](../../../src/worker.ts) in-process, reusing the [prompt builders and model JSON reader](../../../src/inference.ts) and the [card and feedback contracts](../../../src/contracts.ts). The test binding sends unmodified system and user messages to Ollama's loopback chat endpoint and maps its response envelope back to Reviewie's. It uses the app's temperature and token budgets, and requests `think: false` to match the app's disabled-thinking setting. The first pass uses unconstrained generation and makes one attempt per fixture. The negative control injects a flawed draft locally for the first call, then exercises the live verification prompt and the normal acceptance path.

To reproduce the structured-output probe, immediately run the same block again with `--structured-probe` after `$scriptPath` in the Node command and a different log filename. The probe keeps the same prompts and budgets and adds an Ollama JSON Schema for each response shape. It reuses one conditional rewrite, the flawed control, one correct answer and one reversed answer.

```powershell
$doc = Get-Content -Raw -Encoding utf8 docs/evaluation/ollama/ollama-evaluation.md
$code = [regex]::Match($doc, '(?s)```javascript\r?\n(.*?)\r?\n```').Groups[1].Value
$scriptPath = Join-Path $env:TEMP "reviewie-ollama-evaluation-$([guid]::NewGuid()).mjs"
Set-Content -LiteralPath $scriptPath -Value $code -Encoding utf8
try {
  node $scriptPath | Tee-Object (Join-Path $env:TEMP 'reviewie-ollama-results.jsonl')
  if ($LASTEXITCODE -ne 0) { throw "Evaluation failed with exit code $LASTEXITCODE" }
} finally {
  Remove-Item -LiteralPath $scriptPath
}
```

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const worker = (await import(pathToFileURL(resolve('src/worker.ts')).href)).default;
const markdown = readFileSync('docs/evaluation/ollama/ollama-evaluation.md', 'utf8');
const fixtures = JSON.parse(markdown.match(/```json\r?\n([\s\S]*?)\r?\n```/)[1]);
const model = 'qwen3:4b';
const base = 'http://127.0.0.1:11434';
const log = value => console.log(JSON.stringify(value));
const structured = process.argv.includes('--structured-probe');

function schema(route, callNumber) {
  const string = { type: 'string' };
  const properties = route === 'feedback'
    ? { rating: { type: 'string', enum: ['understood', 'partial', 'missed'] }, gotRight: string, correction: string }
    : callNumber === 1
      ? { explanation: string }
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

async function unload() {
  const loaded = () => ollama('/api/ps');
  if ((await loaded()).models.some(item => item.name === model)) {
    await ollama('/api/generate', { model, keep_alive: 0 });
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!(await loaded()).models.some(item => item.name === model)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.fail('Model remains loaded');
}

function card([concept, question, explanation, key], simplify = false) {
  return {
    page: 1, concept, question, explanation,
    expectedIdeas: simplify ? [explanation] : key,
    evidence: { kind: 'text', quote: explanation },
  };
}

async function run(id, route, input, cold = false, injected) {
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
          ...(structured ? { format: schema(route, calls.length) } : {}),
        });
        const { done_reason, eval_count, prompt_eval_count, load_duration, total_duration } = output;
        Object.assign(call, {
          done_reason, eval_count, prompt_eval_count, load_duration, total_duration,
          content: output.message?.content, thinkingChars: output.message?.thinking?.length ?? 0,
        });
        return { choices: [{
          message: { content: output.message?.content },
          finish_reason: done_reason,
        }] };
      } catch (error) {
        call.error = error.message;
        throw error;
      } finally {
        call.ms = Math.round(performance.now() - start);
      }
    },
  };
  const start = performance.now();
  const response = await worker.fetch(new Request(`http://reviewie.test/api/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  }), { AI });
  const body = await response.json();
  const ms = Math.round(performance.now() - start);
  log({ id, cold, ms, status: response.status, body, calls });
  if (cold) {
    try { log({ after: id, resident: await ollama('/api/ps') }); }
    catch (error) { log({ after: id, residentError: error.message }); }
  }
}

const inventory = await ollama('/api/tags');
assert(inventory.models.some(item => item.name === model), `${model} is missing`);
log({ version: await ollama('/api/version'), inventory });

const [flawedId, flawed] = fixtures.flawed;
const original = fixtures.simplify.find(fixture => fixture[0] === flawedId);

if (structured) {
  log({ beforeProbe: await ollama('/api/ps') });
  const conditional = fixtures.simplify.find(fixture => fixture[0] === 'S5');
  await run('probe-S5', 'generate', { rewriteCard: card(conditional, true) });
  await run('probe-S-control', 'generate', { rewriteCard: card(original, true) }, false, flawed);
  for (const [id, kind] of [['F1', 'correct'], ['F3', 'reversed']]) {
    const fixture = fixtures.feedback.find(item => item[0] === id);
    const [, answer] = fixture[4].find(item => item[0] === kind);
    await run(`probe-${id}-${kind}`, 'feedback', { card: card(fixture), answer, corrected: false });
  }
} else {
  await unload();
  for (const [index, fixture] of fixtures.simplify.entries()) {
    await run(fixture[0], 'generate', { rewriteCard: card(fixture, true) }, index === 0);
  }
  await run('S-control', 'generate', { rewriteCard: card(original, true) }, false, flawed);

  await unload();
  for (const [index, fixture] of fixtures.feedback.entries()) {
    for (const [answerIndex, [kind, answer]] of fixture[4].entries()) {
      await run(`${fixture[0]}-${kind}`, 'feedback', {
        card: card(fixture), answer, corrected: false,
      }, index === 0 && answerIndex === 0);
    }
  }
}
```
