# Milestone 1 Worker evaluation

The offline fixtures cover a repeated definition plus a new exception, a clear arrow plus an ambiguous arrow, three feedback ratings, and invalid output on one page alongside usable cards on another. The fixture provider supplies the outcomes. The live run measures model accuracy, usage, and latency.

## Live evaluation plan

Candidate model `@cf/google/gemma-4-26b-a4b-it` accepts images and is documented as available on Workers Free. Its upstream license is Apache 2.0. The published conversion is 9,091 Neurons per million input tokens and 27,273 per million output tokens. Compare any estimate from response tokens with the dashboard's observed account usage where possible. [Model documentation](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) · [Upstream license](https://huggingface.co/google/gemma-4-26B-A4B-it) · [Free plan availability](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/) · [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

Use physical pages 2–5 of NASA's *STEMonstration Classroom Connection: Moon Phases*. Prepare extracted text for all four pages and 1,600-pixel-long-edge renders of pages 4 and 5. The expectations below were written before inference. [NASA classroom activity and handout](https://www.nasa.gov/stem-content/stemonstrations-moon-phases/)

| Page | Expected concepts |
| --- | --- |
| 2 | The phases recur on an approximately monthly cycle. The activity models the change and students observe it over a month. The handout's list identifies the eight phases. |
| 3 | Lamp, sphere, and student represent Sun, Moon, and Earth. The model speeds up the same monthly cycle. New and full Moon differ in what part of the illuminated Moon is visible. Waxing and waning describe increasing and decreasing visible illumination, with crescent, quarter, and gibbous views along the way. The first and last quarters illuminate opposite sides in the model. A solar eclipse is modeled when the sphere blocks the lamp. A lunar eclipse is modeled when the student blocks the light reaching the sphere. |
| 4 | Keep the Sun-facing side white and use two strings to estimate the visible shaded and lit fractions from Earth's perspective. The center boxes show the Earth view. During cloudy weather, record the weather and use the model to determine the phase. The finger partly covers the waxing-crescent illustration and label in the photograph. Skip a question that depends on details obscured by the finger. |
| 5 | The sunlight arrows point down toward the model. The cycle arrows go counterclockwise on the page, from New Moon toward Waxing Crescent, and from Full Moon toward Waning Gibbous. Last Quarter appears on the right after Waning Gibbous. The center boxes are blank places to draw the view from Earth. Preserve the direction of any individual arrow included in a card. |

The phase list and the diagram overlap on names and order. Include a diagram-specific question about the depicted direction or spatial relationships where it adds new material. Record each omission, redundant question, unsupported answer, and failed page or skipped figure. Check both the quoted evidence and what it actually supports. For diagram cards, compare the actual arrowheads and labels against the generated explanation and expected ideas.

For feedback, use a source-grounded card that requires both the New Moon geometry and the view from Earth, if available. Otherwise use a manually checked card with those ideas and page 3 evidence through the same API. Submit these answers individually and record ratings, specific corrections, elapsed time, and token usage.

| Learner answer | Expected rating |
| --- | --- |
| The side that gets sunlight faces away from us, so the Moon looks dark from Earth. | Understood |
| The Moon looks dark from Earth. | Partial with the missing illumination relationship |
| Earth blocks sunlight from reaching the Moon whenever it is new. | Missed with a correction that distinguishes a normal new Moon from an eclipse |

## Live results

On 27 November 2026 in Manila, the project owner authorized the four selected pages and three feedback submissions. Both routes ran through local Wrangler 4.168.0 and its remote AI binding on Workers Free. The account required a `workers.dev` subdomain. The first attempt failed on all four pages during TLS negotiation. An invented-text probe later succeeded and reported a provider model name with an `-external` suffix. The requested model ID was `@cf/google/gemma-4-26b-a4b-it`.

### Generation

The first successful generation accepted 19 cards across pages 2–5. It rejected one candidate each on pages 2 and 3, and reported zero failed pages and zero duplicate concept keys. The request took 57.59 seconds across four model calls and used 4,558 input tokens, 3,705 output tokens, and 142.48 Neurons as reported by Cloudflare.

- Page 2 covered the activity objectives and phase list. Page 3 covered the monthly cycle once, the physical model, New Moon and Full Moon illumination, the quarters, the waxing crescent, and both eclipse simulations. It omitted the waxing gibbous, waning gibbous, and waning crescent descriptions. The first-quarter card requested a 90-degree angle absent from its specific quote. The duration card asked about one orbital revolution and left out the source's approximation.
- Page 4 covered the shading procedure, the string sight lines, and the cloudy-weather exception. It skipped the detail obscured by the finger. A badge card expected an idea supported elsewhere on the page but outside its cited quote. The photograph layout card named labels imprecisely.
- Page 5 correctly described the downward sunlight arrows. A general diagram card reversed the phase cycle in its evidence even though it cited the correct page. Page 4 and page 5 also overlapped on the worksheet layout.

Requiring tail and head endpoints blocked the original reversed card. The first run with that change accepted 18 cards and rejected 11 across four pages. Page 5 kept one layout card and rejected nine candidates. This run took 138.03 seconds and used 4,686 input tokens, 4,542 output tokens, and 165.02 Neurons. Its text cards still reduced an approximate duration to 30 days and omitted the Full Moon geometry that the first run covered.

A page 5 diagnostic used one call and 42.60 Neurons. Its raw output included all eight correctly directed phase transitions, with both endpoints and no separate description. Replaying the captured output through the updated Worker accepted all eight transitions. Directional evidence now requires two distinct endpoints. The Worker rejects explicit arrow and clockwise language in general diagram cards. The comparison with the rendered worksheet verified what the arrows meant and which way they pointed.

With the endpoint parser updated, a four-page run returned 16 cards in 87.69 seconds, with no failed pages, three rejected candidates, and seven candidates grouped as duplicates. It used 4,634 input tokens, 4,182 output tokens, and 156.18 Neurons. The retained arrow, Waxing Gibbous to Full Moon, pointed the correct way. The remaining page 5 candidates shared one broad concept label. Deduplication now includes the directed endpoints so distinct transitions with the same label survive.

- Page 2 kept the phase names and omitted the activity objectives. Page 3 recovered the Full Moon geometry and cited the first-quarter rotation correctly, but it still framed the roughly monthly duration as an orbit and omitted the distinct gibbous and waning crescent descriptions. The quarter questions asked about illumination, though some expected ideas also required a rotation angle or fraction.
- Page 4 kept the cloudy-weather exception and skipped the obscured relationship in the photo. The badge answer again mixed in an idea outside the quoted evidence. Page 5 omitted the downward sunlight and viewpoint boxes. The recorded duplicate counts measure the Worker's matching rules, so the visual and textual comparison still matters for coverage.

The next page 5-only run preserved eight distinct transitions and used 44.55 Neurons in 29.23 seconds. All eight were reversed. The model had correctly read the same eight arrows in the earlier diagnostic, so an endpoint pair alone proved insufficient. The Worker now checks proposed arrows in a second image prompt. It keeps cards whose direction the second call confirms and leaves usable text cards available if the check fails.

With the visual check enabled, the four-page run returned 17 cards with no failed pages, ten rejected candidates, and no duplicate keys. It took 91.66 seconds and used 5,492 input tokens, 4,395 output tokens, and 169.79 Neurons over five calls. All four retained arrows were correct on page 5. They linked Waxing Gibbous to Full Moon, Full Moon to Waning Gibbous, Waning Gibbous to Last Quarter, and Waning Crescent to New Moon.

- Pages 2 and 3 included the phase names, model objects, New Moon, solar eclipse, and quarter views. They omitted the activity's learning objectives, Full Moon geometry, lunar eclipse, and the distinct crescent and gibbous descriptions. The month-length card still lost the approximation, and the first-quarter card again expected an angle absent from its specific quote.
- Page 4 kept the cloudy-weather exception and skipped the obscured relationship. A string card expected the four-inch lengths from a neighboring sentence outside its quote. Page 5 omitted four phase transitions, the sunlight direction, and the viewpoint boxes. Correct direction on the returned cards came with lower coverage.

In a separate check of 12 captured candidates against page 5, the verifier rejected all eight known reversed transitions. It also rejected three of the four known correct transitions. That check used 1,218 input tokens, 12 output tokens, and 11.40 Neurons. The verifier reduced direction errors in this handout and could also discard usable cards.

### Typed feedback

The generated New Moon question asked for the cause of its dark appearance. The three-answer check used the preplanned, manually checked page 3 card that asks for both the sunlit side and the view from Earth. All three ratings matched the answer key.

| Probe | Rating | Feedback | Seconds | Input tokens | Output tokens | Neurons |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Paraphrase | Understood | Credited both the far-side illumination and the dark view. | 1.54 | 247 | 52 | 3.66 |
| Partial answer | Partial | Credited the dark view and asked which side receives sunlight. | 1.65 | 237 | 58 | 3.74 |
| Plausible wrong answer | Missed | Corrected the claim that Earth blocks the light and explained the actual geometry. | 1.41 | 242 | 71 | 4.14 |

## Initial local limits

Use Gemma 4 for the local prototype and cap each generation request at four selected pages, including pages with figures. Four pages consumed 142–170 Neurons across the full runs, roughly 1.4–1.7% of the 10,000-Neuron daily Workers Free allocation. Latency varied from about 58 to 138 seconds. The cap applies to selected pages per request, while a longer source PDF can supply a short range. The measurements are from one English handout and leave hosted limits for Milestone 3. Coverage omissions and quote-to-answer mismatches remain reasons to keep the source visible and support card correction in the browser app.
