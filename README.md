# Frontier Essay Reader

Frontier Essay Reader prints two essays word for word and puts an explanation beside every sentence: Dario Amodei’s [*We Must Pace the Frontier, Part 2*](https://darioamodei.com/post/we-must-pace-the-frontier-part-2) and OpenAI’s *People must remain in control of the future*, both published on 30 November 2026. Read it at <https://wcook04.github.io/frontier-essay-reader/>.

Beside each sentence the site gives a paragraph that explains it, with a source for each phrase that states a fact, the questions you might ask there with their answers, and facts from research, each with a line on what it means for the sentence and a named source. Terms are defined where they are used, in the sense they have there. The site also compares the essays point by point, maps each essay’s argument, gives the background the essays assume, and lists the dated events and the sources behind both.

The essays belong to their authors. The explanations, notes, comparisons and maps were researched and written with AI for this site, and can be wrong; [report a mistake](https://github.com/wcook04/frontier-essay-reader/issues). Will Cook made the site as an experiment in applying [his funnel](https://www.youtube.com/watch?v=qxwZiW2ZYTQ), a set of instructions for explaining an AI-written mathematical proof at several levels, to writing that is not mathematics.

The [backend contract](docs/backend.md) describes the data and how each research round entered it. [The reading interface](docs/reader.md) describes what each part of the page shows and the rules it follows.

## Read it in a browser

Node.js 22.12 or later, with the Python environment from the next section.

```sh
.venv/bin/python tools/site.py
python3 -m http.server 8770 --bind 127.0.0.1 --directory build/site
```

Open [the local site](http://127.0.0.1:8770/). Select any sentence to read its explanation in **Context**. Try [what would show that the 14-day wait changed anything](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fourteen-day-experiment.s01?q=2). You can scroll on and return to the sentence using its paragraph number, or choose **Auto select** to follow the essay again.

Open **Timeline** beside [Amodei’s plans for outside evaluators](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/evaluator-access.s02?v=timeline) or [OpenAI’s proposal for monitoring models](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-measurement.s02?v=timeline). **See evidence** opens the dated source behind the first note. Include related events to see the broader history in date order. Each event on the full timeline links back to the individual sentences it helps explain.

The contents column rests as one block naming the part and topic of the sentence in hand; the full list and the colour key appear while you scroll, point at it or press it. The **Graph** tab shows the claims connected to this sentence across the whole pane, and **Whole map** opens the chosen one on the full map.

While changing the interface, run `npm run dev` in [`web/`](web/package.json) after `frontier-reader build web/public/data`.

Press `/` to search both essays and their annotations, map claims, comparisons, timeline entries, full research notes, source titles and the places cited within each source. On the [Astra system card](https://wcook04.github.io/frontier-essay-reader/#/sources?s=openai-gpt-6-3-astra-system-card), try filtering the passages by “parentheses”. Follow the explanation to see what the monitor missed, or open the linked PDF page. **Where this source is used** takes you back to the same passage in Sources. On the map, **Claims** lists each essay’s claims by name. Open a blue comparison to read why the two claims belong together.

[Why would chip controls give US labs more time to test a model?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=amodei-chip-controls&answers=1)
See [which controls became law on 2 January](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=export-controls-law-2027-01-02)
and [what the figure of 660,000 measures](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/geopolitical-buffer.s04?q=10).
On the map, ask [who would decide how to spend an extra month](https://wcook04.github.io/frontier-essay-reader/#/map?r=compete-and-coordinate&pair=spend-a-lead%3Eoa-three-interests&test=1).

[Did SpaceX use Claude to train Grok?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=spacex-and-claude&answers=1)
Trace [the two interruptions in access](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/leadership-tension.s02?q=7)
and [what Anthropic stood to gain](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/leadership-tension.s01?q=9).
Read the [contracts for computing capacity](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/leadership-tension.s04?q=11)
alongside [Grok’s own rules for competitors](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-competition.s01?q=13).

[What changed in December?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=december-2026&answers=1)
Follow the [subscribers’ challenge to coordinated delays](https://wcook04.github.io/frontier-essay-reader/#/timeline?e=buist-opposition-2026-12-28),
[China’s first reading of an AI bill](https://wcook04.github.io/frontier-essay-reader/#/timeline?e=china-ai-law-reading-2026-12-28)
and [evidence on hiring](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/risk-is-shaped.s02?q=11).
Each question opens at the sentence it helps explain, with the underlying evidence.

[What did Claude check on your computer?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=claude-umber-finch&answers=1)
Compare [hidden signals in Claude Code in June](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fn-5.s01?q=8)
with [the December report from a Windows computer](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/race-to-the-top.s02?q=10).
Read [Anthropic’s account of Umber Finch](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude)
alongside [the subscribers’ complaint](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/civil-liability.s02?q=7).
See [what Amodei’s security post addressed](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/race-to-the-top.s03?q=11).

[When did OpenAI stop a run?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=openai-safety-cases-december&answers=1)
Separate [a six-week pause for one model’s agent teams](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-reported-pause.s02?q=11)
from [41 interruptions in model output](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-reported-pause.s03?q=9).
Compare [former researchers’ accounts with both labs’ replies](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=contested-safety-reviews-2026-12-16).

[Could stronger security earn a lab more computing power?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=amodei-security&answers=1)
Read [Amodei’s 30 December proposal](https://x.com/DarioAmodei/status/2138418069097906601)
beside [the two options he set out in November](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/safety-thresholds.s02?q=9).
Compare [Kelsey Piper’s argument about keeping a lead](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-competition.s03?q=8)
with [what Google says the intruder copied](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=gemini-intrusion-2026-12-24).
[The reasoning map](https://wcook04.github.io/frontier-essay-reader/#/map?c=plain-cap-alternative&v=evidence&n=safety-thresholds.s02%23security-allowance)
connects the proposed security condition to Amodei’s original discussion of a compute cap.

[What happened during the first 14-day wait?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-model-8-pilot&answers=1)
See [why Anthropic chose Model 8](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fourteen-day-experiment.s02?q=1),
[what fell from 12% to 0.3%](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fourteen-day-experiment.s06?q=6)
and [which models METR examined](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/evaluator-access.s01?q=10).

[Key events](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1) gives a short route through the timeline.
What stopped? Compare [the test UK researchers halted](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=p01-r8-aisi-cyber-test),
[the two accounts of OpenAI’s training pause](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=e-2026-09-20-b)
and [the work that continued during Anthropic’s wait](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=model-8-wait-2026-12-03).
How much did AI speed up research? METR asked both
[how fast Anthropic’s test scores improved](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=e-2026-11-05-a)
and [whether AI doubled the pace of research](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=p03-e-metr-rd-review).
Anthropic also counted [which tasks and decisions researchers handed over](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=anthropic-rd-work-2026-12-21).
Choose **All events** to keep the same filters and search the wider record.

[SpaceX reports 11 days of training for Grok 5](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=spacex-grok-5-beta-2026-12-31).
Anthropic’s [14-day wait](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fourteen-day-experiment.s02?q=10) starts when training ends.
[Could Grok and GPT go on the same chart?](https://wcook04.github.io/frontier-essay-reader/#/map?r=perplexity-as-input&pair=measurement-open%3Eoa-perplexity-plus&test=1)
See what each lab asked its model to predict.

[What would Sam Altman’s proposed AI agency do?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=altman-federal-agency&answers=1)
Open [Altman’s 23 December proposal on the timeline](https://wcook04.github.io/frontier-essay-reader/#/timeline?e=altman-federal-agency-2026-12-23)
beside [Amodei’s proposal to block a training run](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/safety-thresholds.s04?v=timeline).
Read [Altman’s post](https://x.com/sama/status/2135841878721589325) alongside
[OpenAI’s November sentence about who decides](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-measurement.s03?q=13).
Compare [who could stop a training run](https://wcook04.github.io/frontier-essay-reader/#/map?r=who-decides-the-limits&pair=blocking-authority%3Eoa-society-chooses-limit&test=1)
with [whether a model could pass a safety review and still exceed a limit](https://wcook04.github.io/frontier-essay-reader/#/map?r=safe-or-capped&pair=safety-gate-policy%3Eoa-human-relative-limit&test=1).

[Read Anthropic’s alignment evaluations alongside both essays](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-alignment-evaluations&answers=1).
Why does one report say [27% of audits](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/evaluator-access.s01?q=9)
when the new chart shows 4–11% of attempts? Follow [what the monitor might miss](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-measurement.s02?q=9)
and [which models the tests can tell apart](https://wcook04.github.io/frontier-essay-reader/#/map?c=oa-moving-limit&v=evidence&n=oa-limits.s03%23near-neighbours).

[Why did OpenAI revise its account of the EIM-1 agents?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=openai-eim1-sonnet&answers=1)
See [what the lead agent had said 21 seconds earlier](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=openai-eim1-sonnet-2026-12-23)
and [when the agents went back to engineering](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-limits.s02?q=15).
For [the shutdown](https://wcook04.github.io/frontier-essay-reader/#/timeline?key=1&e=openai-eim1-2026-12-17),
compare [the September assessment with the two monitoring failures](https://wcook04.github.io/frontier-essay-reader/#/map?r=monitoring-control&pair=risk-assessment-policy%3Eoa-monitorability&test=1).
The [incident guide](https://wcook04.github.io/frontier-essay-reader/#/questions?s=openai-eim1&answers=1) links to both the preliminary report and its update.

[What did Codex decide on its own?](https://wcook04.github.io/frontier-essay-reader/#/questions?s=openai-staying-in-the-loop&answers=1)
OpenAI asked 94 researchers about their recent sessions. Compare [what they remembered](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-limits.s03?q=14)
with [what evidence reaches a reviewer](https://wcook04.github.io/frontier-essay-reader/#/map?c=review-time&v=evidence).
Each section number opens the relevant part of the article.

[Cleo Abram asks Dario Amodei](https://wcook04.github.io/frontier-essay-reader/#/questions?s=amodei-cleo-abram-2026-12-17&answers=1)
how anyone could tell that a waiting period had slowed a lab down.
Check [which models the December report covered](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-dec10-rd-update&answers=1)
and [which limits apply only to customers](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-expanding-safeguards&answers=1).
In [Inside Anthropic](https://wcook04.github.io/frontier-essay-reader/#/questions?s=inside-anthropic-conjectures&answers=1),
the producer returns to a scientist to ask what became of a promising lead.

[Read *Claude Conjectures* alongside both essays](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-conjectures-pdf&answers=1). How did Anthropic’s researchers [choose 270 ideas](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/personal-motivation.s02?q=13)? What did it mean for a model to [recover a claim 99.7% of the time](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-purpose.s02?q=11)? Follow the [grants on the timeline](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=anthropic-conjectures-2026-12-17) to see what an outside scientist can learn from the public record.

[Read *Undercurrents* alongside both essays](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-undercurrents-pdf&answers=1). What happens to [pay when output per hour rises](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/public-updates.s02?q=11)? On the [reasoning map](https://wcook04.github.io/frontier-essay-reader/#/map?c=ai-benefits&v=evidence&n=public-updates.s02%23labour-share), follow the figures back to the appendix. Then ask [which of Jack Clark’s three hiring scenarios fits the US evidence](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-benefits.s03?q=12) and [who is missing from the unemployment chart](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=anthropic-undercurrents-2026-12-15).

[Read Jack Clark’s Sky News interview alongside the essays](https://wcook04.github.io/frontier-essay-reader/#/questions?s=clark-sky-news-2026-12-15&answers=1). Start with [why he brought his forecast forward to 2027](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/recursive-speed-limit.s05?q=14) and [what he would allow a lab to do](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/recursive-speed-limit.s06?q=8). The [exchange about extinction](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/safety-levers.s05?q=4) starts with the time horizon missing from the opening clip. On the map, ask [what customers and rivals could keep using if a leading supplier left](https://wcook04.github.io/frontier-essay-reader/#/map?r=competition-with-leaders&pair=leadership-tradeoff%3Eoa-competition-disperses-power&test=1).

[Scaling agents at Anthropic](https://wcook04.github.io/frontier-essay-reader/#/questions?s=anthropic-scaling-agents-pdf&answers=1) follows the Institute’s 15 December report in page order. [What actually grew 500-fold?](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/recursive-speed-limit.s05?q=12) Compare the count of agent hours with [the time needed to reach a fixed result](https://wcook04.github.io/frontier-essay-reader/#/map?r=perplexity-as-input&pair=research-feedback%3Eoa-perplexity-plus&test=1). Then consider [which work can continue while a new model waits](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=anthropic-scaling-agents-2026-12-15).

[Follow Amodei’s interview in recording order](https://wcook04.github.io/frontier-essay-reader/#/questions?s=amodei-60-minutes-extended&answers=1). Douthat asks [what the delayed models had done](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/training-delay.s04?q=3). Amodei says they didn’t exist yet. At the end he returns to [three choices about a discovery](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/race-to-the-top.s04?q=4). Each time opens the recording. Each question opens the answer beside the relevant essay sentence. You can also follow [Bill Ackman on investment and competition](https://wcook04.github.io/frontier-essay-reader/#/questions?s=ackman-master-investor&answers=1).

[Would Amodei ever stop building AI?](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/case-for-pacing.s03?q=7) In his interview with Ross Douthat, Amodei considers a model so useful that people might willingly hand over decisions. [Compare the two promises to stop](https://wcook04.github.io/frontier-essay-reader/#/map?r=when-to-stop&pair=conditional-stop%3Eoa-conditional-stop&test=1), or jump to [the moment he explains why Anthropic postponed training](https://wcook04.github.io/frontier-essay-reader/#/sources?s=amodei-60-minutes-extended&t=3460). [Who can afford to wait?](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-safeguards.s02?q=5) brings in Bill Ackman’s view of the pressure to show investors a result.

On the map, try [the case for publishing training results](https://wcook04.github.io/frontier-essay-reader/#/map?c=oa-publish-loss&v=evidence). Why would the same researchers welcome the chart and disagree over what it predicts? Follow the first two numbers in **Our reading of the evidence**. Both lead to the same article. Each opens a different part of the argument.

On the timeline, [After the essays](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1) orders the notes by the date of the evidence. [How much time did six weeks buy?](https://wcook04.github.io/frontier-essay-reader/#/timeline?later=1&e=e-2026-11-30-e) puts Amodei’s footnote alongside his later published interview and Anthropic’s December update. Follow the blue links to compare the labs’ accounts of what continued during a delay.

In [Questions](https://wcook04.github.io/frontier-essay-reader/#/questions), search the wording of an answer or the source it cites. [82.89](https://wcook04.github.io/frontier-essay-reader/#/questions?find=82.89) finds the two KernelGen charts. [7:49](https://wcook04.github.io/frontier-essay-reader/#/questions?find=7%3A49) finds the moment Jared Kaplan explains how he estimates research progress. Open a result and use Back to keep your filters.

## Run locally

Python 3.11 or later on macOS or Linux. The installed package has zero third-party runtime dependencies.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install .
.venv/bin/frontier-reader catalog
.venv/bin/frontier-reader statement recursive-speed-limit.s07
.venv/bin/frontier-reader statement oa-measurement.s01
.venv/bin/frontier-reader packet 06
.venv/bin/frontier-reader compare
```

Use `search "perplexity"`, `graph oa-limits.s01 --hops 2`, or `timeline` for other ways into the material. `source openai-perplexity` shows both uses of the same citation. The `research`, `packet`, and `report` commands are local editorial views.

For a question with two sources, open [the comparison of two teaching experiments](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-benefits.s02?q=6). Each study has its own link and a description of where to look. The [map of benefits and control](https://wcook04.github.io/frontier-essay-reader/#/map?r=benefit-and-control) shows why these experiments matter to both essays.

## Build and verify the JSON

```sh
.venv/bin/frontier-reader validate
.venv/bin/frontier-reader build build/reader
.venv/bin/frontier-reader verify build/reader
.venv/bin/python -m unittest discover -s tests
python3 tools/check_layout.py
.venv/bin/python tools/site.py
npm --prefix web test
```

`build/reader/manifest.json` points to immutable section, sentence, and source objects. For a local HTTP consumer, run `.venv/bin/frontier-reader serve build/reader` and fetch `http://127.0.0.1:8765/manifest.json`. Each section lists the sentences in order. Its `contexts` links open the explanation, questions and citations for a sentence. Follow the matching `statements` link for the full research notes and local graph.

## Weigh the evidence

[Browse the questions about evidence](https://wcook04.github.io/frontier-essay-reader/#/questions?checks=1) or open the first question beside a sentence. Each question suggests a way to judge the argument. Follow a note to its source, return to the question or put the events for that sentence on a timeline.

Try [which models had to wait](https://wcook04.github.io/frontier-essay-reader/#/read/amodei/fourteen-day-experiment.s02?q=check) or [why the two KernelGen comparisons point different ways](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-measurement.s01?q=check). Search for [five days](https://wcook04.github.io/frontier-essay-reader/#/questions?checks=1&find=five+days) to compare three accounts of OpenAI’s September pause.

## Following an argument

On the [reasoning map](https://wcook04.github.io/frontier-essay-reader/#/map), select a claim and open **Links**. Paragraph and sentence numbers lead back to the author’s words. **Evidence** shows the research notes chosen for that claim, including later reports. A blue line joins claims across essays. Follow its label into Compare, or choose **Show on the reasoning map** in an open comparison.

Try [what a reviewer can see](https://wcook04.github.io/frontier-essay-reader/#/map?c=oa-monitorability&v=links&link=oa-understanding-control) in OpenAI’s argument or [time for human review](https://wcook04.github.io/frontier-essay-reader/#/map?c=waiting-period-policy&v=links&link=review-time) in Amodei’s. Select any label within an essay to see both claims, the passages behind them and a research note. The heading tells you when the site inferred the connection.

[What kept running?](https://wcook04.github.io/frontier-essay-reader/#/compare?r=company-pauses&pair=smaller-research-continues%3Eoa-september-pause) pairs Amodei’s footnote 8 with OpenAI’s sentence about September. Choose another link from the list under the reading to change the passages, or **All passages** for the full comparison. Press `/` to search the words on the blue lines and their explanations.

[Which version was tested?](https://wcook04.github.io/frontier-essay-reader/#/map?r=applying-safety-rules&pair=safety-review-methods%3Eoa-standard-design) connects Amodei’s proposal for safety reviews to OpenAI’s call for common standards. Open the dated sources for this link and choose 11 December. Figure 26 shows what happened when OpenAI changed the instructions given to the same model.

[Could the person catch the next mistake alone?](https://wcook04.github.io/frontier-essay-reader/#/compare?r=benefit-and-control&pair=risk-shapeable%3Eoa-human-control&test=1) compares a grade for an assistant’s reply with a quiz for the person it helped. Every blue link has a question like this. Open either research note to check the source beside the exact sentence. **Back to the comparison** brings you back to the question.

[Why did fifteen scores matter?](https://wcook04.github.io/frontier-essay-reader/#/sources?s=anthropic-dec10-rd-update&page=40) opens the notes and comparisons that use page 40 of Anthropic’s report. In a recording, the same menu lets you follow a passage such as [Jared Kaplan at 7:49](https://wcook04.github.io/frontier-essay-reader/#/sources?s=kaplan-klimovic-eth-2026-12-10&t=469) into the questions it helps answer.

Try [the note on how Anthropic scored progress](https://wcook04.github.io/frontier-essay-reader/#/map?c=speed-pressure&v=evidence&n=case-for-pacing.s01%23slope). Open the report at page 39, or follow the note back to the sentence it qualifies. From [OpenAI’s passage on safeguards](https://wcook04.github.io/frontier-essay-reader/#/read/openai/oa-safeguards.s01?v=compare&r=waiting-versus-capability), press `e` to read Amodei’s answer to the same question.

On the map, [the pauses](https://wcook04.github.io/frontier-essay-reader/#/map?r=company-pauses) separate a launch, staff access, the start of training and research use after training. The [timeline for this comparison](https://wcook04.github.io/frontier-essay-reader/#/timeline?r=company-pauses) puts three accounts of the September pause together. Open [California’s account](https://wcook04.github.io/frontier-essay-reader/#/timeline?e=e-2026-09-20-b&r=company-pauses&ref=5) to check paragraph 85 against OpenAI’s October and November reports.

[Monitoring](https://wcook04.github.io/frontier-essay-reader/#/map?r=monitoring-control) connects what an observer can see with the decision to let work proceed.

## Repository map

| Path | Owns |
| --- | --- |
| [Amodei source](src/frontier_reader/data/amodei.md) and [OpenAI source](src/frontier_reader/data/openai.md) | The two essays as captured, with their original links |
| [Edition corpus](src/frontier_reader/data/corpus.json) | Sentence anchors, topics, the argument graph and the comparisons |
| [Commentary](src/frontier_reader/data/commentary.json) | The paragraph beside each sentence, the questions and answers, and links between sentences |
| [Revision](src/frontier_reader/data/revision.json) and [how it is applied](src/frontier_reader/revision.py) | What the latest research round changed, laid over the files above when the corpus loads: revised paragraphs with a source for each cited phrase, questions, what each note tells you, new notes and events, the argument map, the comparison, the glossary and the background |
| [Editorial updates](src/frontier_reader/data/editorial.json) | The December sentence review, recording timestamps, PDF pages, later events, claim evidence and links between the essays. [Question order](src/frontier_reader/data/leads.json) selects which answers appear first |
| [Notes](src/frontier_reader/data/notes.json), [events](src/frontier_reader/data/events.json) and [research](src/frontier_reader/data/research.json) | Sourced notes, dated events, reference rows (names, numbers, precedents, terms) and the table of sources |
| [Corpus queries](src/frontier_reader/corpus.py) and [bundle publisher](src/frontier_reader/bundle.py) | Validation, sentence queries, and the static JSON contract |
| [Comparison evidence](web/src/compare/OutsideEvidence.tsx) | Dated sources shared by the comparison page, the reasoning map and the notes beside each essay |
| [Tests](tests/test_reader.py) and [reading tests](tests/test_reading.py) | Source identity, links, comparisons, the bundle, sentence marks, sourced notes, commentary and dated events |
| [Search and source grouping tests](web/src/SearchPalette.test.ts) and [browser checks](tools/reader_journey.py) | Ranking, evidence links, publisher groups and navigation on narrow and wide screens |
| [Interface](web/src/main.tsx) and [site builder](tools/site.py) | The page, its labels in [`words.ts`](web/src/words.ts), and the static site build |

The research was done in rounds: packets of questions went out, and the returned notes were checked and imported. The scripts that built those packets and imported the returns are not in this repository. The data they wrote is, and [the backend contract](docs/backend.md) describes it.

## Licence

The code and the text written for this site are released under the Apache License 2.0 ([LICENSE](LICENSE)). The two essays in `src/frontier_reader/data/amodei.md` and `openai.md` belong to their authors and are not covered by that licence. They are reproduced so that each sentence can be read beside its explanation, with a link to the original at the top of each.
