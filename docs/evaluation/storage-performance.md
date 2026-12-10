# Reviewer storage benchmark

Run from the repository root with the pinned Node version, lockfile dependencies and Playwright Chromium installed.

~~~sh
node evaluation/storage-performance.mjs
~~~

The benchmark seeds separate Chromium contexts over loopback HTTP using seed 1729. It measures startup from navigation to a visible populated library, resume from the library click to a visible study question, and the IndexedDB transaction time for a revision-checked write. Each workload uses five warmed-server reloads and resumes and 25 sequential writes. The reported p95 uses nearest rank, so for five observations it is the largest. PDF bytes, rendering and inference are excluded.

Measured against application revision 6d29428 on Windows 11 build 26200, Intel Core i5-11400H, 12 logical CPUs and 15.8 GiB of RAM. Chromium was 159.0.8154.6 using Playwright 1.65.1. Desktop used 1280×800 pixels. The constrained profile used 390×844 pixels, touch input and 4× CPU slowdown on the same laptop.

| Profile | Reviewers × cards | Saved attempts | Startup p95 ms | Resume p95 ms | Write median / p95 ms | JS heap MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop | 1 × 50 | 0 | 405 | 117 | 3.6 / 4.1 | 13.7 |
| Desktop | 1 × 300 | 0 | 481 | 287 | 6.6 / 8.0 | 25.3 |
| Desktop | 1 × 1,000 | 0 | 310 | 93 | 18.1 / 26.1 | 24.7 |
| Desktop | 50 × 50 | 10,000 | 418 | 139 | 56.9 / 78.9 | 34.8 |
| Constrained | 1 × 50 | 0 | 1,248 | 581 | 14.3 / 19.5 | 19.1 |
| Constrained | 1 × 300 | 0 | 1,204 | 584 | 27.9 / 49.6 | 15.5 |
| Constrained | 1 × 1,000 | 0 | 1,208 | 589 | 69.4 / 76.6 | 10.5 |
| Constrained | 50 × 50 | 10,000 | 1,685 | 690 | 213.6 / 267.4 | 69.5 |

Serialized fixture sizes were 25,350, 152,951, 511,352 and 2,841,830 bytes respectively. IndexedDB origin usage estimates were 77,824, 98,304, 180,224 and 475,136 bytes. The busiest reviewer held all 10,000 attempts. The observed heap snapshot includes browser app and test activity. Browser storage estimates and the heap snapshot are implementation-dependent. These figures describe one laptop and an emulated profile. Physical mobile performance, cold installation and large PDFs need separate measurement.

## Storage decision

Keep IndexedDB schema 4 and persist the original PDF separately. The 50-reviewer library still appeared in 418 ms at desktop p95 and 1,685 ms in the constrained profile. Opening its saved round took 139 ms and 690 ms. The largest write p95 was 79 ms on the laptop and 267 ms in the constrained run. At this scale, rewriting the busiest reviewer costs more than loading its library entry. Save progress already has a visible pending state and waits for the transaction before acknowledging the write.

A lightweight library index with lazy loading is the first option to remeasure if startup becomes slow. It could reduce startup cloning. It would leave the cost of rewriting a large history. Splitting the history could help that write path and would add migration, deletion, conflict and backup complexity. Keep the current implementation while the measured workloads remain responsive. Establish device-specific latency budgets before adopting any migration, then compare the same workloads on actual constrained devices. The local backup format, source store and migration version stay compatible with this decision.
