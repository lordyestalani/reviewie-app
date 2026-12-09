# Accuracy benchmark findings

The frozen corpus has eight documents and nine selected physical pages. Two selections are from published OpenStax PDFs. The deterministic checks below exercise production extraction, validation and merge paths with simulated inference. The management selection remains unused for tuning. See the [corpus inventory](accuracy-corpus.md) and [runner instructions](accuracy-runner.md).

| Case | Before | After |
| --- | --- | --- |
| Wrapped computing prose | Extraction interleaved text from two columns. The scripted direct quiz run retained zero cards. | Each column retains its own sentence order. The scripted run proposed three cards, rejected one, verified two, discarded the exact repeat, and retained one recall card with one choice. Chromium showed the card from the upload flow and opened the citation on physical page 1. |
| Aligned business table | The frozen table uses eight distinct values in one column. | All eight recall cards and eight choice variants still pass local preparation. Tests for ordinary prose and ambiguous tables continue to exercise the classification boundary. |
| Bounded quiz alternatives | A verifier-approved option saying “at least 2 hours” could survive alongside a key saying “at least 4 hours” under a stem asking what is true of every qualifying battery. | Both generation paths reject the weaker alternative on the general stem. The verified recall survives. A stronger alternative and a stem asking for the specified minimum preserve their usable choices. Equivalent bounds remain ambiguous on the minimum stem. |
| Checkpoint compatibility | An old processing version can have matching text with outdated evidence rules. | Extraction and verification version changes invalidate prior section keys when processing is requested. Stored cards and edits remain available. Same-version unfinished sections continue to reuse valid candidate drafts. |

The scripted outputs quantify the covered pipeline behavior. Human-approved answer keys, repeated live measurements, feedback agreement, held-out accuracy and observed cost per usable card are pending. The evidence supports continued offline and limited pilot evaluation within the documented formats. A broader release decision needs the live and held-out results.
