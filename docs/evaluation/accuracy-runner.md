# Run the accuracy benchmark

Use the pinned Node version and install dependencies from the lockfile. From the repository root, run any of these commands. They process the authored documents locally and use a deterministic simulated provider for the model stages.

~~~sh
node evaluation/run.ts --document computing --mode local
node evaluation/run.ts --document computing --mode enrichment
node evaluation/run.ts --document computing --mode direct
node evaluation/run.ts --document computing --mode direct-quiz
node --test evaluation/runner.test.ts
~~~

Set an unused positive trial number with `--trial`. An explicit `--retry-page` loads the original trial's last saved cards and records a separate run. The runner makes no automatic retries and lists unsubmitted pages. For the published development case, save the exact PDF in `.local/phase2/psychology.pdf`. The runner checks its hash against the [corpus inventory](../../evaluation/corpus.json). Reserve the management file and `--holdout` for final evaluation.

The runner uses PDF.js, production text extraction, section planning, local templates, request contracts, the Worker, and the production merge function. Its save timestamp is the first private file snapshot with usable cards. It measures this evaluation workflow and does not exercise IndexedDB or browser interaction. The direct quiz comparison covers choices requested in initial generation. The automatic follow-up is outside this comparison.

Each run writes a content-free summary and separate raw card snapshots into `.local/phase2/`. Keep raw captures local. Summaries record the Git revision, dirty-tree indicator, PDF digest, processing and prompt digests, mode, trial, timings, request groups, outcomes, stage counts and usage. Simulated estimates use the demo's conservative reservation calculation per call. The loopback Worker reports provider totals when it has them. Fields absent from responses, including per-stage proposal and verification counts, remain unknown. Simulated results verify the instrumentation and control flow.

Use `--live-port` only for an authorized local Worker, with `--max-posts` and the approved corpus selections. This caps submitted requests. One request can begin several model calls. Use the operator's Workers Free account and stop on provider unavailability, quota denial, or no response. The runner takes no credentials, follows no redirects and never reads the scoring key. The published pages use text only. The live biology selection excludes the ambiguous figure.

## Scoring before submission

Identify each target by document, physical page and stable objective ID. Record required facts, qualifiers, acceptable paraphrases, partial or incorrect responses and cases that should be skipped. Score every eligible objective once against the actual source. Use the submitted excerpt, proposals, verification output when available, and saved cards to identify the earliest observable loss. Use unknown for a missing stage.

Record full, partial and missing objective counts by document and trial. Track accepted choices with no defensible key or multiple defensible keys separately. Score English and equivalent Filipino or Taglish feedback independently with a 3×3 matrix of expected versus returned rating and explicit unscorable counts. Report reviewer counts and agreement only when measured. Use the same prewritten key for paired modes and keep it out of requests.

For each matched trial, record adjudications in an ignored JSON object keyed by objective ID. Each value can include `outcome`, `loss` and a `feedback` map from zero-based probe index to the observed rating. Record `null` for a probe without a usable result. The scorer preserves unjudged objectives in the denominator, produces per-document and pooled rating matrices by language, and omits source text and answers from its output.

~~~sh
node evaluation/score.ts --keys .local/phase2/development-key.json --reviews .local/phase2/adjudication.json
~~~
