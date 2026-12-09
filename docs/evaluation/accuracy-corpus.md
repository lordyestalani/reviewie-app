# Accuracy benchmark corpus

The [corpus inventory](../../evaluation/corpus.json) defines a small stratified benchmark. Development material exercises source extraction, source-grounded generation, local cards and quizzes. The published management glossary is held out for a final comparison after tuning. Reserve its model outputs and scoring key for that comparison. Changes to the selection require a new corpus version.

The original cases may be processed locally and by the approved evaluation account. For the published cases, use only selectable text from the listed physical pages, preserve attribution, and keep the downloaded originals and captures in the ignored local evaluation directory. The license notice in each selected PDF edition governs that edition. Live submission also requires the repository owner's approval. The texts are from [OpenStax Psychology 2e](https://openstax.org/details/books/psychology-2e) and [OpenStax Principles of Management](https://openstax.org/details/books/principles-management).

Record a skipped or unsupported fixture separately from a missed eligible objective. A missing, malformed or rejected card for an eligible objective remains in the denominator. Count each objective once and keep incorrect arrows and unjustified acceptance of ambiguous figures visible even when overall coverage is high.

This first corpus includes six authored development documents, one published development page, and one published held-out page. It exercises seven subject areas, but the small sample limits comparisons across subjects. The English source material has English, Filipino and Taglish answer probes. It does not measure generation from Filipino source documents.

Use the [benchmark runner](accuracy-runner.md) to reproduce extraction and capture sanitized outcomes.

The [accuracy findings](accuracy-findings.md) record deterministic before-and-after cases and the remaining live evidence.
