# Calendar review policy

**Review due cards** starts a saved round using the device’s current local calendar date. Reviewie derives each card’s due date from ratings of its current recall rubric. Practice all, quick review, and the short retries inside a round remain available. A saved round keeps the queue it started with through reload, clock changes, and midnight.

## Review examples

| History on the current rubric | Next due date |
| --- | --- |
| First **Got it** on June 1 | June 2 |
| **Got it** again on June 2 and June 4 | June 4 after the June 2 rating, then June 8 after the June 4 rating |
| **Got it** ratings grow the interval through 1, 2, 4, 8, 16 and 30 calendar days | Never more than 30 calendar days from the last rating |
| **Almost** or **Missed it** on June 8 | June 9, with the interval reset to one day |
| **Missed it** several times on June 8 and again on June 9 | June 9 after the June 8 misses, then June 10 |
| **Missed it** followed by **Got it** on the same date | That date contributes one rating. The last rating determines the interval. |
| Learner overrides **Almost** to **Got it** on the same date | The effective rating for the date is **Got it**. An override on a later date counts on that later date. |
| No rating, or a changed recall question, explanation or expected idea | Unseen on the current rubric |
| Choice-only edit or quiz result, including a skipped item | Existing recall schedule stays in effect |
| Card excluded | Omitted from due rounds while excluded. Restoration uses the current rubric’s history. |

Dates advance across local midnight, including daylight-saving transitions. A rating at 11:59 p.m. June 1 that is due tomorrow becomes due at midnight June 2. Stored timestamps are interpreted in the learner’s current time zone after travel. Ratings dated later than the device’s current time are ignored when starting a new round until the clock reaches them. The schedule works offline. Older attempts without a revision count only when they still match the original rubric, following the existing recall revision rule.

Due rounds take up to ten cards. The oldest due cards come first, with up to three places reserved for unseen current rubrics when both groups exist. Remaining places go to the group with cards left. A card due in the future stays in quick review or Practice all.

The initial policy has explicit, auditable rules and works with Reviewie’s current history. FSRS estimates memory state and can optimize its parameters from a learner’s review history. Once there is enough representative history and an evaluation design, compare observed recall and daily workload before considering a change. [Anki manual](https://github.com/ankitects/anki-manual/blob/main/src/deck-options.md)
