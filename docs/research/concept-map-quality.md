# What makes a good machine-generated concept map

Research note for the bingung.id reference-map generator. The pipeline is: lecture transcript (Indonesian) → LLM (DeepSeek V4.1 Flash) → concepts + linking phrases → propositions → Kit-Build kit → student rebuild → proposition-level diagnosis.

- **Status:** research synthesis plus a proposed rubric. Nothing here has been calibrated on our own data yet.
- **Links:** checked on 27 Nov 2026. Where a claim comes from our own design rather than the literature, it is marked **[project decision]**. Where it is an inference that no source states directly, it is marked **[inference]**.

---

## 0. TL;DR

A good reference map for bingung.id:

1. **Answers one focus question.** It has a clear root, the most general concept of the lecture.
2. **Is a hierarchy with cross-links, not a star.** No concept has more than ~4 direct children or parents. The graph is connected and has at least one cycle (a cross-link).
3. **Has short concept labels and specific linking phrases.** Every proposition reads as a true, informative sentence, e.g. "binary search *membutuhkan* data berurut". Vague links such as "O(1) *memiliki* jumlah tahapan" fail.
4. **Is grounded.** Every concept is named in the transcript and every proposition has a verbatim evidence span.
5. **Covers the lecture's key ideas, and nothing it never taught.**
6. **Is diagnostic.** Each link fits only its intended pair of concepts, so a misplaced link points to a real misconception, not to an ambiguous kit.

The deterministic checks in §4.1 catch (2), (3) and (4) cheaply. The LLM judge in §4.2 scores (1), (3), (5) and (6). A map is "good" when it passes every hard check **and** scores at least 4 on every judge dimension, with no proposition judged factually wrong (§4.3).

---

## 1. Concept map vs mind map

### 1.1 Definitions (Novak & Cañas)

Novak & Cañas, *The Theory Underlying Concept Maps and How to Construct and Use Them*, IHMC Technical Report CmapTools 2006-01 Rev 2008-01 ([cmap.ihmc.us](https://cmap.ihmc.us/docs/theory-of-concept-maps.php), [PDF](https://cmap.ihmc.us/publications/researchpapers/theoryunderlyingconceptmaps.pdf)):

- **Concept:** "a perceived regularity in events or objects, or records of events or objects, designated by a label". The label is usually one word or a few.
- **Linking words / linking phrase:** the words on the line between two concepts. They "specify the relationship between the two concepts".
- **Proposition:** two concepts joined by a linking phrase form a meaningful statement, the "unit of meaning".
- **Hierarchy:** the most inclusive, most general concepts sit at the top and more specific ones below. The hierarchy depends on context, so a map should be built to answer a **focus question**.
- **Cross-links:** relationships between concepts in different segments or domains of the map. Once a preliminary map exists, "cross-links should be sought". They show that the learner understands how the sub-domains relate.
- **Size:** when building a map, "usually 15 to 25 concepts will suffice".
- **Anti-patterns:**
  - "Sentences in the boxes", i.e. full sentences used as concepts. This usually means a whole sub-map is hiding in that box.
  - "String maps", i.e. linear chains of concepts.
  - Students who "poorly understand the relationship" between concepts struggle to write linking words. Choosing good linking words is where understanding shows.

### 1.2 Novak's ten criteria for a good map

Novak, *Criteria and Rationale for Good Concept Maps*, 12 Jan 2004 ([PDF, hosted by MLRG](https://mlrg.org/memberpublications/CriteriaAndRationaleForGoodConceptMaps011204.pdf)). These are the most operational criteria in the original literature:

1. A context should be defined, usually by an explicit **focus question**. Novak notes that a group spends a large share of its time choosing the focus question and the "6–10 top level concepts".
2. Concept labels should be "only one or a few words". A sentence or long phrase as a label suggests that a sub-map belongs there.
3. Linking lines should carry "one or few words" and should **not contain concept labels** that matter to the map. "More specific linking words … are often preferred to more generic linking words such as: *is a, are, includes, related to*". Better examples are "*requires, composed of, derived from*". The precision of the propositions indicates the degree of understanding.
4. **Hierarchical organisation:** most general concept at the top.
5. "In general **no more than three or four sub-concept[s]** should be linked below a given concept." The reasons given are working memory and the fact that intermediate concepts are usually missing.
6. Examples may be added, but kept distinguishable from concepts.
7. Cross-links should specify **significant** interrelationships between sub-domains.
8. A concept label should appear **only once** in a map.
9. and 10. Resources and global maps (CmapTools-specific; not relevant here).

### 1.3 Quality beyond structure (Cañas, Novak & Reiska 2015)

Cañas, Novak & Reiska, "How good is my concept map? Am I a good Cmapper?", *Knowledge Management & E-Learning* 7(1), 6–19, 2015. DOI [10.34105/j.kmel.2015.07.002](https://doi.org/10.34105/j.kmel.2015.07.002); [full text PDF](https://pdfs.semanticscholar.org/633b/de79ed9d16c9f7a989b2d3d8e06d111d4634.pdf).

- **Two dimensions:**
  - **Structural quality:** levels, cross-links, branching, maximum degree, connectivity, and so on.
  - **Content quality:** proposition correctness, relevance, and similarity to an expert map.
- **Three levels:**
  - Good structure with poor content, or poor structure with good content, is **Poor (Level 1)**.
  - Good structure and good content is **Good (Level 2)**.
  - **Excellent (Level 3)** maps also have overall quality: they answer the focus question and *explain* the answer.
- **An excellent map is concise.** It has no unnecessary concepts, propositions or cross-links, and no missing key ones. "Structural and content criteria tend to reward maximizing each criterion …, while an 'excellent' map has an **optimal** number."
- Per-proposition rubrics miss the **coherence** of the map as a whole and the **relevance** of each proposition to the topic.

This matters for us: a judge that only checks "is each proposition true?" would pass the weak Big O map.

### 1.4 Static vs dynamic propositions (Safayeni, Derbentseva & Cañas)

- Safayeni, Derbentseva & Cañas, "A theoretical note on concepts and the need for cyclic concept maps", *JRST* 42(7), 741–766, 2005. DOI [10.1002/tea.20074](https://doi.org/10.1002/tea.20074).
  - Hierarchical concept maps suit **static** knowledge (classification, composition).
  - **Cyclic** maps suit **functional or dynamical** relationships between concepts.
- Derbentseva, Safayeni & Cañas, "Concept maps: Experiments on dynamic thinking", *JRST* 44(3), 448–465, 2007. DOI [10.1002/tea.20153](https://doi.org/10.1002/tea.20153).
  - Three experiments.
  - A cyclic structure, a quantified header concept and a **"How …?" focus question** each significantly increased the number of **dynamic propositions**.
  - Dynamic propositions are relationships that describe how a change in one concept affects another.

Relevance: Big O is about **how step count grows as n grows**, which is dynamic knowledge. A map made only of static links ("termasuk", "memiliki") cannot express the core idea of the lecture. Phrasing the focus question as "Bagaimana …?" is a cheap, evidence-backed lever.

### 1.5 Mind maps are a different artefact

- Eppler, "A comparison between concept maps, mind maps, conceptual diagrams, and visual metaphors…", *Information Visualization* 5(3), 202–210, 2006. DOI [10.1057/palgrave.ivs.9500131](https://doi.org/10.1057/palgrave.ivs.9500131); [PDF](http://elearnit.pbworks.com/w/file/fetch/71564540/comparison_between_concept_maps_and_other_visualizations.pdf).

| | Concept map (Novak) | Mind map (Buzan) |
|---|---|---|
| Definition (Eppler, Table 1) | "top-down diagram showing the relationships between concepts, including cross connections" | "radial diagram that represents semantic or other connections between portions of learned material hierarchically" |
| Graphic elements | boxes with text and **labelled connector arrows** | **central topic** bubble with branches, text written above the branches |
| Reading direction | top-down | **center-out** |
| Design rule | start with the main concept at the top; arrows represent relationships; **include cross-links** | start with the main topic in the centre and branch out to sub-topics |
| Macro structure | "flexible, but always branching out" | "always radial" |

- Davies, "Concept mapping, mind mapping and argument mapping: what are the differences and do they matter?", *Higher Education* 62, 279–301, 2011 (DOI [10.1007/s10734-010-9387-6](https://doi.org/10.1007/s10734-010-9387-6)), argues that the terms are often used as synonyms but name clearly different tools.
- **Spoke structure.** Kinchin, Hay & Adams, "How a qualitative approach to concept map analysis can be used to aid learning by illustrating patterns of conceptual development", *Educational Research* 42(1), 43–57, 2000 (DOI [10.1080/001318800363908](https://doi.org/10.1080/001318800363908)), classify student maps as **spoke**, **chain** or **net** structures. They read these as *progressive* levels of understanding, with spoke the least integrated.

**Implication:** a map in which most concepts point into one central node is structurally a **mind map / spoke**, even if its edges carry labels. That is exactly the weak Big O output.

---

## 2. Scoring schemes for concept maps

### 2.1 Overview

| Scheme | What is scored | Source | Use for us |
|---|---|---|---|
| **Structural** (Novak & Gowin) | 1 point per valid proposition, 5 per valid hierarchy level, 10 per valid and significant cross-link, 1 per example | Novak & Gowin, *Learning How to Learn*, CUP 1984, DOI [10.1017/CBO9781139173469](https://doi.org/10.1017/CBO9781139173469). Weights as reported in Cetin, Guler & Sarica, *Eurasian J. Educ. Res.* 66, 2016 ([PDF](https://files.eric.ed.gov/fulltext/EJ1149045.pdf)) | Rewards hierarchy and cross-links far above raw proposition count. This motivates the hierarchy and cross-link checks |
| **Relational** (McClure, Sonak & Suen) | Each proposition scored separately for correctness and quality; optionally against an expert "master/criteria map" | McClure, Sonak & Suen, *JRST* 36(4), 475–492, 1999. DOI [10.1002/(SICI)1098-2736(199904)36:4<475::AID-TEA5>3.0.CO;2-O](https://doi.org/10.1002/(SICI)1098-2736(199904)36:4%3C475::AID-TEA5%3E3.0.CO;2-O) | Six methods compared. Score reliability ranged from r = .23 to .76, and **the highest was for the method that evaluates separate propositions**. This supports scoring per proposition in the judge |
| **Holistic** | Whole map rated 1–10 | Described in Cetin et al. 2016 (above) | Map-level judge dimensions (coverage, organisation) |
| **Assessment framework** (Ruiz-Primo & Shavelson) | A concept-map assessment = **task + response format + scoring system**; hundreds of permutations | Ruiz-Primo & Shavelson, *JRST* 33(6), 569–600, 1996. DOI [10.1002/(SICI)1098-2736(199608)33:6<569::AID-TEA1>3.0.CO;2-M](https://doi.org/10.1002/(SICI)1098-2736(199608)33:6%3C569::AID-TEA1%3E3.0.CO;2-M); framework wording as summarised in [CRESST Report 624](https://cresst.org/wp-content/uploads/R624.pdf) | Kit-Build fixes the task and the response format. Reference-map quality therefore decides what the scoring system can detect |
| **Proposition accuracy 0–3** (Yin, Vanides, Ruiz-Primo, Ayala & Shavelson) | 0 = wrong or irrelevant; 1 = partially incorrect; 2 = correct but scientifically **"thin"**; 3 = correct and scientifically stated | Yin et al., *JRST* 42(2), 166–184, 2005, DOI [10.1002/tea.20049](https://doi.org/10.1002/tea.20049); rubric in [CRESST Report 624](https://cresst.org/wp-content/uploads/R624.pdf) | The 2-vs-3 distinction is exactly our "vague link" problem. Their example: "GRAM *measures* MASS" scores 2 and "GRAM *is a unit of* MASS" scores 3. This anchors the linking-precision scale (§4.2) |

Two related findings:

- **Selected vs created linking phrases.** Yin et al. (2005) found that maps built with *selected* linking phrases (S) and *created* ones (C) are **not equivalent**. C captures partial knowledge better; S is cheaper to score. Kit-Build is an even more closed S-type task. So the reference map's linking phrases are the *entire* measurement vocabulary, and a vague phrase is a lost measurement.
- **Directedness.** Pailai et al. (2017, below), citing Ruiz-Primo et al. 2001 ([*Educational Assessment* 7(2)](https://doi.org/10.1207/S15326977EA0702_2)), place Kit-Build in the *middle* of the directedness continuum: components are given and the score is relative to a possible maximum.

### 2.2 Kit-Build: goal map and proposition-level diagnosis

**Hirashima, Yamasaki, Fukuda & Funaoi**, "Framework of kit-build concept map for automatic diagnosis and its preliminary use", *RPTEL* 10, 2015. DOI [10.1186/s41039-015-0018-9](https://doi.org/10.1186/s41039-015-0018-9); [open access](https://link.springer.com/article/10.1186/s41039-015-0018-9).

- **Two sub-tasks.** Map building is split into **segmentation** (extracting nodes and links) and **structuring** (connecting them). Kit-Build replaces segmentation with recognising the given parts (the "kit"). The kit is generated by decomposing the teacher's **goal map**.
- **Grounding rule.** "Everything that learners are required to represent in their concept maps should appear explicitly in the material … the goal map should be composed of the words that explicitly appear in the material."
- **Diagnosis.** Every error is a link-connection error. The learner map is compared to the goal map by each link's source and target. Differences are:
  - **lacking** links: a goal-map proposition the learner did not build,
  - **excessive** links: a link connected between the wrong concepts,
  - **leaving** links: a link not connected at all.
- **Group map.** Overlaying all learner maps gives a group map. The **group-goal difference map** shows what many learners got wrong, filtered by appearance ratio (e.g. lacking links in more than 20% of maps, excessive links in more than 10%).
- **The goal map can be wrong too.** Discrepancies may come from "inadequate teaching, learning material, or goal map". The teacher must judge whether each excessive, lacking or leaving link is actually acceptable.
  - In the preliminary use, the authors checked **61 differences** and accepted 4 kinds of "excessive" links as valid alternative interpretations of the material, then adjusted the goal map. Two of the four used the generic link **"consist of"**, which learners attached to pairs other than the intended one (e.g. "National Diet" to "Diet Members" instead of to a House). That is direct evidence that a generic link fits several pairs and so produces spurious "errors".
  - **[inference]** For an LLM-made goal map this risk is larger. Every vague or ambiguous link produces false "excessive" diagnoses.
- **Scale data point.**
  - A 1,101-character Japanese text (six paragraphs) became a goal map with **16 nodes and 33 links**, so learners received 49 parts.
  - 30 learners correctly connected **93%** of links on the first try.

**Pailai, Wunnasri, Yoshida, Hayashi & Hirashima**, "The practical use of Kit-Build concept map on formative assessment", *RPTEL* 12, 2017. DOI [10.1186/s41039-017-0060-x](https://doi.org/10.1186/s41039-017-0060-x); [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC6294198).

- Assessment is **proposition-level exact matching** against the goal map.
- Learner map score = correct propositions ÷ goal-map propositions, on a 0–1 scale.
- In one class (N = 38), the map score correlated with an end-of-topic mini-test (r = 0.395, p = .014) and with a national science test (r = 0.337, p = .039). The second group showed a ceiling effect.
- The most frequently lacking link (e.g. "pass through") drove the instructor's in-class re-teaching. That is the use case bingung.id copies.

**Pinandito, Prasetya, Hayashi & Hirashima**, "Semi-Automatic Concept Map Generation Approach of Web-Based Kit-Build Concept Map Authoring Tool", *iJIM* 15(08), 2021. DOI [10.3991/ijim.v15i08.20489](https://doi.org/10.3991/ijim.v15i08.20489).

- A teacher's goal map must reflect "the learning context and strategy, the teacher's purpose and intention, students' understanding level, and focus questions".
- Concept-map-mining output "can only produce general concept maps that are not fit". The authors conclude that the generated map is best used **for the teacher to refine**.

This supports a lecturer-approval step for our generated maps, as already done for test items.

---

## 3. Automatic and LLM concept-map generation and its evaluation

### 3.1 Surveys

- **Aguiar, Cury & Zouaq**, "Towards Technological Approaches for Concept Maps Mining from Text", *CLEI Electronic Journal* 21(1), 2018. DOI [10.19153/cleiej.21.1.7](https://doi.org/10.19153/cleiej.21.1.7). Surveys approaches published 1994–2016 (IEEE Xplore, ACM, ScienceDirect) and categorises them by data source and graph construction.
- **Kowata, Cury & Boeres**, "Em direção à construção automática de Mapas Conceituais a partir de textos", *RBIE* 20(1), 2012. DOI [10.5753/rbie.2012.20.1.33](https://doi.org/10.5753/rbie.2012.20.1.33). Pipeline for Portuguese text. Galletti et al. (2025, Table 2) summarise its stages: segmentation, tokenisation, POS tagging, core-element candidate recognition, dependency interpretation, and map construction.
- **Zhai**, "Generative Large Language Models for Knowledge Representation: A Systematic Review of Concept Map Generation", arXiv [2509.14554](https://arxiv.org/abs/2509.14554), 2025.
  - Reviews 28 studies.
  - Finds **six method families**: human-in-the-loop, weak supervision, fine-tuned domain LLMs, prompt-engineered pre-trained LLMs, hybrids with knowledge bases, and modular symbolic+statistical frameworks.
  - Validation ranges from P/R/F1 and semantic similarity to expert review and learner feedback.
  - Fine-tuned models are evaluated with "semantic similarity scores, edge accuracy, concept alignment metrics, and structure-based assessments such as **graph edit distance**". Prompt-engineered maps are "validated primarily through expert judgment".
  - Traditional pipelines "often generate **redundant or verbose nodes**". Knowledge-base grounding is used to reduce hallucinated concepts.
  - Open challenges: validity, interpretability, **multilingual adaptability**, and classroom integration.

### 3.2 Benchmarks and LLM papers (verified)

| Paper | Setting | Metrics | Key results / failure modes |
|---|---|---|---|
| **Falke & Gurevych**, EMNLP 2017, DOI [10.18653/v1/D17-1320](https://doi.org/10.18653/v1/D17-1320) | Concept-map multi-document summarisation (EDUC corpus, 30 topics) | Proposition P/R/F1 vs reference map: strict match, METEOR, ROUGE-2 | The task requires the map to "represent its most important content, satisfy a specified size limit and [be] connected". "Good maps should be **propositionally coherent**": every relation and its two concepts must form a meaningful proposition. Reference maps have exactly **25 concepts** (citing Novak & Cañas's recommended maximum) and 24–28 relations; labels average **3.2 tokens**. Baseline strict-match F1 = **.0010** and METEOR F1 = .17: exact string matching against a reference is nearly useless |
| **Galletti, Blin & Ilkou**, LDK 2025, [ACL Anthology 2025.ldk-1.10](https://aclanthology.org/2025.ldk-1.10) ([PDF](https://aclanthology.org/2025.ldk-1.10.pdf)) | WIKI corpus. Neuro-symbolic pipeline vs GPT-3.5 zero-shot, one-shot and **decomposed** prompting (summarise → extract entities → group → extract relations → group → select most important triples) | Falke-style METEOR and ROUGE-2 P/R/F1 vs reference | Decomposed prompting was best: METEOR P 38.4, F1 **28.5**, ROUGE-2 recall 24.3, the state of the art at the time. Even so, more than 70% of the reference map is not recovered by these metrics. Failure modes: **coreference duplicates** ("King George VI" / "George VI"), a missed central concept ("constitutional crisis"), relations harder than nodes. The authors say these metrics "miss critical aspects … such as the **graph structure** and semantically equivalent concepts" and call for a new metric |
| **Ma & Chen**, LAK 2025 workshops, [CEUR Vol-3995 paper 2](https://ceur-ws.org/Vol-3995/DCLAK25_paper2.pdf) | GPT-4o on 12 lectures of an **introductory Python course**: section → concepts → relations → merge | Concept P/R/F1 vs instructor (0.80 / 0.86 / **0.83**); qualitative review of relations | 27 extra concepts and 18 omissions across 12 lectures. Relations: hierarchical ones are reliable, but GPT also produced relations "**plausible at first glance**" that "offered little meaningful insight" and added complexity. **Hallucination is "more pronounced when identifying relationships"** than concepts. Some concepts are "mentioned in passing" but are not lesson priorities (**misalignment with educational goals**). The authors recommend constraining relation generation and keeping a human in the loop |
| **Han & Choi**, BEA 2025, DOI [10.18653/v1/2025.bea-1.58](https://doi.org/10.18653/v1/2025.bea-1.58) | GPT-4o-mini, open-domain prompts, 10 disciplines | Concept precision and recall; user study (n = 14) | Section-level processing: precision **83.62%**. Paragraph-level: recall **74.51%**. Granularity trades precision against recall. Users reported 31.5% lower perceived cognitive load |
| **Schicchi, Limongelli, Monteleone & Taibi**, *Interactive Learning Environments* 34(1), 2025, DOI [10.1080/10494820.2025.2497110](https://doi.org/10.1080/10494820.2025.2497110) | ChatGPT vs teacher maps on 6 topics; 83 secondary students | Structural and quality questionnaires | ChatGPT maps were rated **comparable** to teacher maps. Evaluation is perception-based, not proposition-level |
| **Yang et al.**, arXiv [2504.08856](https://arxiv.org/abs/2504.08856), 2025 | GPT generating course concepts and their relations from course information at several levels of detail | Quality evaluation of concepts and relations | Supports LLM viability for course-level concept and relation mapping |
| **Pinandito et al.**, iJIM 2021 (above) | Concept-map mining for Kit-Build goal maps (EFL texts) | Accuracy of generated components | Generated maps are general. Best used as a draft for the teacher to refine |

### 3.3 What evaluations measure

1. **Reference overlap (proposition P/R/F1).** Strict, METEOR or ROUGE-2 matching against an expert map (Falke 2017; Galletti 2025).
   - Needs a gold map.
   - Strict match is near zero.
   - Blind to structure.
2. **Concept P/R/F1 vs instructor list** (Ma & Chen 2025; Han & Choi 2025). Cheap, but says nothing about links.
3. **Structural graph metrics.** Number of levels, cross-links, branching frequency, maximum degree of a concept, connectivity, "ruggedness (unconnected parts)", "hierarchiness". See the list compiled from Strautmane (2012) in Cañas et al. 2015, §3.1. Also graph edit distance (Zhai 2025).
4. **Expert or holistic judgment and learner perception** (Schicchi 2025; most prompt-engineering papers per Zhai 2025).
5. **Downstream validity.** Does diagnosis against the map predict learning? Pailai et al. 2017 correlated Kit-Build map scores with mini-test scores.

**LLM-as-judge.** No verified paper validates an LLM judge specifically for concept maps. The general evidence comes from Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena", NeurIPS 2023 ([arXiv 2306.05685](https://arxiv.org/abs/2306.05685)):

- Strong judges reach above 80% agreement with human preferences, the same level as agreement between humans.
- They also document **position, verbosity and self-enhancement biases**.

So a judge must be calibrated against lecturer ratings before its scores gate anything (§4.3).

### 3.4 Failure-mode catalogue

| Failure mode | Evidence | Seen in our Big O output? |
|---|---|---|
| **Hub / spoke node.** Many concepts attach to one generic node | Novak 2004 (at most 3–4 sub-concepts per concept); Kinchin et al. 2000 (spoke is the least developed pattern); Cañas 2015 / Strautmane ("maximum degree of concept") | Yes: 5–6 links into "jumlah tahapan" |
| **Vague or generic linking phrases** | Novak 2004 (prefer specific links over *is a, includes, related to*); Yin et al. 2005 ("thin" propositions score 2, not 3); Ma & Chen 2025 ("plausible but unhelpful" relations) | Yes: memiliki, mengikuti, menghasilkan, menjelaskan |
| **Ungrammatical propositions** (an intransitive verb used as a link) | Falke & Gurevych 2017 ("propositionally coherent") | Yes: "O(N²) *meningkat* jumlah tahapan" |
| **Sentence-like nodes** | Novak & Cañas 2008 ("sentences in the boxes"); Novak 2004 #2; Zhai 2025 ("verbose nodes") | No (already gated by `validateDraft`) |
| **Hallucinated or ungrounded relations** | Ma & Chen 2025 (hallucination worse for relations); Hirashima 2015 (goal map must use words in the material) | Partly: "data berurut dibutuhkan untuk O(log N)" over-generalises |
| **Missing key concepts / misaligned priorities** | Cañas 2015 (no missing key concepts); Ma & Chen 2025 (passing mentions instead of priorities); Galletti 2025 (missed the central concept) | Yes: n, worst case, growth types, nested loop |
| **Duplicates / coreference** | Novak 2004 #8 (a label appears once); Galletti 2025 | No (already gated) |
| **No hierarchy, no cross-links** | Novak & Gowin structural score (levels ×5, cross-links ×10); Novak & Cañas 2008 | Yes |
| **Static-only map for dynamic content** | Safayeni 2005; Derbentseva 2007 | Yes |
| **Disconnected fragments** | Falke 2017 (connectedness is a task constraint); "ruggedness" metric (Cañas 2015) | Likely (§5) |

---

## 4. Rubric for the bingung.id generator

The generator should emit two fields beyond the current `DraftMap` **[project decision]**:

- `focusQuestion`: one Indonesian question, preferably "Bagaimana …?" (per Derbentseva 2007).
- `root`: the key of the most general concept.

Both are needed for the hierarchy checks below.

Notation used below:

- **C** = number of concepts.
- **P** = number of propositions.
- **Graph** = concepts as nodes, one edge per proposition. Direction is used for degree; ignored for connectivity and levels.

### 4.1 Deterministic checks

**HARD** checks block the map: they go to repair, then to the fallback. **SOFT** checks are warnings. A map with more than 2 SOFT warnings goes back for one repair round.

Thresholds come from the cited source where one exists. Otherwise they are **[project decision]** defaults, to be tuned once the §4.3 calibration set exists.

#### A. Labels

| ID | Check | Threshold | Level | Basis |
|---|---|---|---|---|
| A1 | Concept label length | 1–3 words; 4 words is a warning; 5 or more fail. Also at most 30 characters. Notation tokens such as `O(N²)` count as 1 word | HARD at 5 or more, SOFT at 4 | Novak 2004 #2; Falke 2017 (mean 3.2 tokens) |
| A2 | Concept label is not a sentence | No sentence-final punctuation; no finite verb plus object pattern (already in `validateDraft`) | HARD | Novak & Cañas 2008 |
| A3 | Unique concept labels | Same label twice (case-insensitive) fails; rewordings of one idea (`Big O` / `Big O notation`) are merged by `normaliseDraft` before the check. A **category and its kinds are not duplicates** (`JOIN` / `INNER JOIN`, `exception` / `checked exception`): the concepts prompt requires both sides, so a word-subset test must not run here | HARD (exact duplicates only) | Novak 2004 #8; Galletti 2025 |
| A4 | Linking phrase is the verb, not the claim | The link names the relation; everything after the verb is the target concept. A full sentence (`ini …`, `karena …`), a clause (`baris yang …`, `ketika …`, 4+ words), or a phrase grown past seven words (Cañas' longest is five) is a definition wearing a link's clothes. **Length alone is not a failure**: Cañas' own map uses `is the capacity to do` (5 words), while `menampilkan hanya baris yang cocok di kedua tabel` is rejected for carrying its object. 1–3 words stays the default the prompt asks for | HARD on a sentence or a clause | Novak & Cañas 2008 ("words on the line … specify the relationship"); Cañas, *Constructing your First Concept Map* ("long sentences are not included … spanning through several concepts and linking phrases") |
| A5 | Linking phrase contains no concept label | No concept label (normalised) appears inside any link. This is the second half of A4: a link that repeats its target ("membuat jumlah tahapan tetap sama" → "jumlah tahapan") has swallowed the node | HARD | Novak 2004 #3 |

#### B. Linking-phrase specificity

The stoplists are matched on the whole normalised link (lowercase, trimmed).

- **Tier A, vacuous.** A link that is *only* one of these says nothing. **HARD fail on any occurrence:**
  - Indonesian: `terkait`, `terkait dengan`, `berkaitan`, `berkaitan dengan`, `berhubungan`, `berhubungan dengan`, `menyangkut`, `mengenai`, `tentang`, `dan`, `dengan`, `melibatkan`, `berasosiasi dengan`, `ada hubungannya dengan`
  - English: `related to`, `is related to`, `relates to`, `associated with`, `connected to`, `linked to`, `involves`, `about`, `and`, `with`
- **Tier B, generic.** Legitimate for real class membership or composition, but uninformative as a default. **SOFT if more than 25% of P, HARD if more than 40% of P:**
  - Indonesian: `memiliki`, `mempunyai`, `punya`, `ada`, `terdapat`, `adalah`, `merupakan`, `ialah`, `yaitu`, `termasuk`, `mencakup`, `meliputi`, `menggunakan`, `memakai`, `menjelaskan`, `menunjukkan`, `menghasilkan`, `memengaruhi`, `mempengaruhi`, `mengikuti`, `menerapkan`
  - English: `has`, `have`, `is`, `are`, `is a`, `includes`, `contains`, `uses`, `explains`, `shows`, `produces`, `affects`, `follows`, `applies`
- **Tier C, bare intransitive.** These verbs cannot take an object without a preposition or complement, so "X meningkat Y" is not a proposition. **HARD fail when the link is exactly one of these with no complement word** (`terhadap`, `sebanding`, `menjadi`, `dengan`, `secara`, `pada`, `dari`, `ke`, …):
  - Indonesian: `meningkat`, `menurun`, `bertambah`, `berkurang`, `tumbuh`, `berubah`, `naik`, `turun`, `berjalan`
  - English: `increases`, `grows`, `decreases`, `runs`, used intransitively
- **Tier D, literal translation.** The label is the English verb rendered word for word, so it names a relation nobody would say out loud in Indonesian. **HARD fail on any occurrence, with the label to use instead:**
  - `mengilustrasikan`, `menggambarkan`, `mendemonstrasikan` → `adalah contoh` (the example is the subject)
  - `menggantikan` → `dapat diganti dengan` (the concept that gets replaced comes first)
- **Tier E, co-variation.** The label only says that two things move or occur together, which is not a relation between them: `bertambah seiring`, `seiring dengan`. **HARD fail:** name what actually changes (`menambah`, `tumbuh sebanding dengan`).

The literal and co-variation lists come from the wording review of the recursion map (notes: `catatan-perbaikan-concept-map.md` §3): "faktorial **mengilustrasikan** rekursi", "iterasi **menggantikan** rekursi", "call stack **bertambah seiring** recursive case". The lecture itself says "faktorial adalah contoh", "memori … tumbuh sebanding dengan kedalaman rekursi".

| ID | Check | Threshold | Level | Basis |
|---|---|---|---|---|
| B1 | Tier A links | 0 | HARD | Novak 2004 #3 ("related to") |
| B2 | Tier B share of P | at most 25% (SOFT), at most 40% (HARD) | SOFT/HARD | Novak 2004 #3; Yin et al. 2005 ("thin" = 2/3) |
| B3 | Tier C bare intransitive links | 0 | HARD | Falke 2017 (propositional coherence) |
| B4 | Repeated link label | No single label used more than 2 times | SOFT | Hirashima 2015: diagnosis compares each link's source and target, and a generic label ("consist of") fitted several pairs and produced excessive links that had to be accepted. **[inference]** Identical labels are interchangeable parts, so swapping them is graded as an error although the propositions mean the same |
| B5 | Dynamic propositions when the topic is a process or growth (Big O, recursion, loops, sorting) | At least 2 propositions whose link contains a dynamic marker: `bertambah`, `berkurang`, `tumbuh`, `sebanding`, `berlipat`, `membagi dua`, `menyebabkan`, `mempercepat`, `memperlambat`, `tidak bergantung pada`, `increases`, `grows`, `halves`, `doubles`, `causes` | SOFT | Safayeni 2005; Derbentseva 2007 |
| B6 | Tier D literal translations | 0 | HARD | Wording review of the recursion map: the label was the English verb, so it read as a translation rather than as a sentence a lecturer says |
| B7 | Tier E co-variation links | 0 | HARD | Same review: "call stack bertambah seiring recursive case" states no relation and inverts the direction |

#### C. Structure

| ID | Check | Threshold | Level | Basis |
|---|---|---|---|---|
| C1 | Connected | Exactly 1 weakly connected component | HARD | Falke 2017 (connected is part of the task); "ruggedness" metric (Cañas 2015) |
| C2 | Every concept used | Degree at least 1 (already in `validateDraft`) | HARD | Kit-Build: every kit part must be placeable |
| C3 | In-degree cap (hub) | max in-degree ≤ 4 | HARD at 5 or more | Novak 2004 #5 ("no more than three or four") |
| C4 | Out-degree cap | max out-degree ≤ 4 | HARD at 5 or more | Novak 2004 #5 |
| C5 | Hub ratio | max in-degree ÷ P ≤ 0.35 | HARD | Kinchin 2000 (spoke) **[project decision]** for the number |
| C6 | Root valid | `root` exists, has total degree at least 2, and is not the hub of C3 | HARD | Novak 2004 #1, #4 |
| C7 | Hierarchy depth | Undirected BFS levels from `root`: at least 3 levels (root + 2) when C ≥ 8 | HARD | Novak & Gowin (hierarchy levels are scored); Novak 2004 #4 |
| C8 | Cross-links | Cyclomatic number P − C + 1 ≥ 1 when C ≥ 8, i.e. at least one proposition beyond a spanning tree. Whether it is *significant* is left to the judge | HARD | Novak & Cañas 2008; Novak & Gowin (cross-link ×10) |
| C9 | Density | C ≤ P ≤ 2.2·C. Kit-Build's example has 33 links / 16 nodes ≈ 2.06 | SOFT | Hirashima 2015 (data point); Cañas 2015 ("optimal number") |
| C10 | No definition back onto its category | A proposition running the other way is refused **only when the existing edge is the membership link** (`X --<definition>--> Y` after `Y --jenis dari--> X`): it reads as one long sentence and turns the membership edge into a cycle. Two ordinary relations may face each other (`GROUP BY --memfilter grup menggunakan--> HAVING` and `HAVING --diproses setelah--> GROUP BY` are both true), so the pair alone is not an error. The delivery pass drops the refused proposition rather than shipping it, and the run says how many were dropped | HARD; dropped at delivery | Kit-Build proposition-level exact matching (Pailai 2017); Novak & Cañas 2008 ("words on the line … specify the relationship") **[inference for the definition case]** |

#### D. Size relative to the transcript

All thresholds here are **[project decision]**.

| ID | Check | Threshold | Level | Basis |
|---|---|---|---|---|
| D1 | Concept count | 8 ≤ C ≤ 20 for a single lecture segment. Hard bounds: 6 ≤ C ≤ 25 | SOFT / HARD | Novak & Cañas 2008 (15–25 for a full map); Falke 2017 (25 max); Novak 2004 (6–10 *top-level* concepts) |
| D2 | Propositions per transcript length | Target P ≈ clamp(round(words ÷ 120), 8, 25) ± 30%. Transcripts longer than ~3,000 words should be split per segment, not squeezed into one map | SOFT | **[project decision]**, to be calibrated. The current prompt's fixed 8–12 cannot scale with lecture length |

#### E. Grounding

| ID | Check | Threshold | Level | Basis |
|---|---|---|---|---|
| E1 | Concept label appears in transcript | 100% of labels, after case/diacritic folding and notation normalisation (`O(n^2)` = `O(N²)`) | HARD | Hirashima 2015 (words must appear explicitly in the material) |
| E2 | Evidence is verbatim | 100% (already enforced by `pruneUngrounded`) | HARD | Ma & Chen 2025 (relation hallucination) |
| E3 | Evidence mentions both endpoints | At least 80% of propositions have both concept labels, or their transcript synonyms, inside the evidence span | SOFT | Falke 2017 (extractive labels) **[project decision]** for the number |

### 4.2 LLM-judge rubric

#### Protocol

**[project decision]**, informed by Zheng et al. 2023 and the per-proposition reliability finding of McClure et al. 1999.

- **Inputs:** transcript, focus question, root, and the propositions list (rendered as `source — link → target`, with evidence).
- **Step 1, blind key-idea list.** *Before* seeing the map, the judge writes the 5–10 key ideas of the lecture as Indonesian propositions, each with a supporting quote. The coverage dimension is scored against this list. This plays the role of Falke's reference map, without needing a human gold map for every lecture.
- **Step 2, per-proposition scores.** Each proposition gets a correctness score (0–3) and a link-precision score (0–3), with a one-line reason. This proposition-level scoring had the highest reliability in McClure et al. 1999, and the 0–3 scale follows Yin et al. 2005.
- **Step 3, map-level scores.** Coverage, organisation and diagnostic usefulness on 1–5 with the anchors below.
- **Output:** strict JSON only.
- **Bias controls:**
  - Use temperature 0.
  - Shuffle proposition order per run.
  - Tell the judge explicitly that **more propositions are not better** (verbosity bias; Cañas 2015 "optimal number").
  - Prefer a **different model family** from the generator (self-enhancement bias, Zheng et al. 2023).
  - Run the judge twice and average. If the two runs differ by more than 1 point on any dimension, flag the map for human review.
- **Per-proposition to 1–5:** map-level score = 1 + 4 × (mean per-proposition score ÷ 3), rounded to 0.5.

#### J1. Proposition correctness vs source

Per proposition, 0–3, adapted from Yin et al. 2005:

| Score | Anchor |
|---|---|
| 0 | False, contradicts the transcript or the domain, or not supported anywhere in the transcript |
| 1 | Partially incorrect or over-generalised. Example: "data berurut dibutuhkan untuk O(log N)" (sorted data is required by *binary search*, not by every O(log N) algorithm) |
| 2 | True but trivially so, or true only under an unstated condition. Example: "O(1) memiliki jumlah tahapan" (every algorithm has a step count) |
| 3 | True, supported by the evidence span, and stated as the lecturer means it |

Map score J1 = scaled mean. **Any proposition at 0 fails the map regardless of the mean**, because diagnosing students against a false reference creates the misconception we are trying to detect.

#### J2. Linking-phrase precision

Per proposition, 0–3:

| Score | Anchor |
|---|---|
| 0 | No relation expressed, ungrammatical, or a Tier A link ("O(N²) meningkat jumlah tahapan") |
| 1 | Generic verb that would be equally true for many other pairs in this map ("memiliki", "menjelaskan", "mengikuti") |
| 2 | Relation type is right but loose. Example: "binary search menerapkan O(log N)" (an algorithm does not *apply* a complexity class) |
| 3 | Specific relation that names *how* the two concepts relate. Examples: "binary search **berjalan dalam waktu** O(log N)", "O(N²) **tumbuh kuadratik terhadap** ukuran input n" |

#### J3. Coverage of the lecture's key ideas

Map level, 1–5, against the blind key-idea list from Step 1:

| Score | Anchor |
|---|---|
| 1 | Fewer than 30% of key ideas represented, or the map's main topic is off |
| 2 | 30–49% covered; the central mechanism of the lecture is missing |
| 3 | 50–69% covered; at most one central idea missing; possibly 1–2 peripheral concepts ("mentioned in passing", per Ma & Chen 2025) |
| 4 | 70–89% covered; no central idea missing; at most 1 peripheral proposition |
| 5 | At least 90% covered and **concise**: nothing irrelevant to the focus question (Cañas 2015) |

#### J4. Hierarchy and organisation

Map level, 1–5:

| Score | Anchor |
|---|---|
| 1 | Spoke or star (one hub), or disconnected fragments; no identifiable general-to-specific order |
| 2 | A chain or a shallow two-level tree; the root is a leaf or is missing |
| 3 | Recognisable hierarchy from the root, but with an over-branched node or a missing intermediate concept; no meaningful cross-link |
| 4 | Clear hierarchy, at most 4 children per concept, intermediate concepts present, at least 1 meaningful cross-link between branches |
| 5 | As 4, and the map *answers the focus question*: reading from the root down explains the answer (Cañas 2015 "Excellent") |

#### J5. Usefulness as a diagnostic instrument (Kit-Build)

Map level, 1–5. The judge is told how the kit works: students receive every concept and every link and must reconnect them. A wrong connection is reported as a misconception.

| Score | Anchor |
|---|---|
| 1 | Most links could be attached to many pairs and still be true, so diagnosis would mostly be noise |
| 2 | Several interchangeable links; few propositions correspond to a mistake a student plausibly makes |
| 3 | Most links have one intended pair, but 2 or more are ambiguous; misconception coverage is accidental |
| 4 | Every link has exactly one defensible pair in this map. At least 2 propositions target known confusions in the topic (e.g. O(log N) vs O(N) for binary search; a single loop vs a nested loop) |
| 5 | As 4, and the set of propositions *discriminates* between neighbouring ideas: similar links ("tumbuh linear terhadap" vs "tumbuh kuadratik terhadap") force the student to show which one belongs where. Each proposition maps to a statement a test item could probe |

The J5 anchors fill a gap: no verified study defines "diagnostic usefulness" for generated goal maps. They operationalise two findings: Hirashima 2015 (goal-map defects, including generic links such as "consist of", create spurious excessive links) and Yin et al. 2005 (with selected links, the link vocabulary bounds what can be measured). **[inference]**

#### Judge output schema

```json
{
  "keyIdeas": [{ "idea": "...", "quote": "..." }],
  "propositions": [
    { "id": "p1", "correctness": 3, "linkPrecision": 2, "ambiguousWith": ["c4->c7"], "reason": "..." }
  ],
  "coverage": { "score": 4, "covered": [0, 1, 2, 4], "missing": [3], "irrelevant": [] },
  "organisation": { "score": 4, "reason": "..." },
  "diagnostic": { "score": 4, "targetsMisconceptions": ["..."], "reason": "..." }
}
```

### 4.3 What counts as "good"

**A map is GOOD when all of these hold** **[project decision]**:

1. Every HARD deterministic check passes and there are at most 2 SOFT warnings.
2. J1 ≥ 4.5 (scaled) **and** no proposition has correctness 0 **and** at most 1 proposition has correctness 1.
3. J2 ≥ 4.0 (scaled), i.e. a per-proposition mean of at least 2.25.
4. J3 ≥ 4, J4 ≥ 4 and J5 ≥ 4.

**ACCEPTABLE, needs lecturer edit:** all HARD checks pass and every judge dimension is at least 3.

**REJECT:** anything else. Repair or fall back.

**Calibration before the gate is trusted** **[project decision]**:

- Have a lecturer rate about 20 generated maps across about 5 lectures on J1–J5.
- Report Spearman ρ between the judge and the lecturer per dimension, plus exact-or-adjacent agreement.
- If ρ < 0.6 or adjacent agreement < 80% on a dimension, that dimension stays advisory only.
- For 3–5 lectures, the lecturer also builds a **gold map**. On those, report lenient (METEOR-style) proposition P/R as in Falke 2017 / Galletti 2025. Do not report strict match: it is near zero by construction.

**Downstream check, once students use it:** per Pailai et al. 2017, the per-student map score should correlate positively with the pre/post test score on the same topic. Also, a link that is "excessive" for more than 10% of students should be reviewed as a possible goal-map defect before it is reported as a misconception (filter ratios as in Hirashima 2015).

---

## 5. Applied to the Big O example

### 5.1 Input

The task description gives 10 propositions but quotes 9 of them; it also says *six* concepts point into the hub, while five hub links are quoted. Below, the 9 quoted propositions are scored. Where the unquoted 10th matters, both readings are given.

```
1  O(1)                 —memiliki→           jumlah tahapan
2  O(N)                 —mengikuti→          jumlah tahapan
3  O(N²)                —meningkat→          jumlah tahapan
4  perulangan           —menghasilkan→       jumlah tahapan
5  Big O notation       —menjelaskan→        jumlah tahapan
6  binary search        —membutuhkan→        data berurut
7  data berurut         —dibutuhkan untuk→   O(log N)
8  binary search        —menerapkan→         O(log N)
9  pencarian sekuensial —termasuk→           O(N)
```

C = 10 quoted concepts; P = 9 quoted (10 actual). No focus question or root is emitted. The obvious root candidate, "Big O notation", has degree 1: it is a leaf.

### 5.2 Deterministic checks

| ID | Result | Detail |
|---|---|---|
| A1–A5 | ✅ pass | Labels have 1–3 words; links have 1–2 words; no label inside a link |
| B1 | ✅ pass | No Tier A link |
| B2 | ❌ **HARD** | Tier B links: memiliki, mengikuti, menghasilkan, menjelaskan, menerapkan, termasuk = 6/9 = **67%**, above 40% |
| B3 | ❌ **HARD** | "meningkat" is a bare intransitive verb: "O(N²) meningkat jumlah tahapan" is not a sentence |
| B4 | ✅ pass | No label repeated more than twice |
| B5 | ⚠️ SOFT | 0 well-formed dynamic propositions on a growth topic. #3 attempts one but is malformed |
| C1 | ❌ **HARD** (quoted 9) | Two components: {binary search, data berurut, O(log N)} is not linked to the hub component. It only joins if the unquoted 10th proposition is O(log N) → jumlah tahapan |
| C3 | ❌ **HARD** | In-degree of "jumlah tahapan" = 5 quoted, 6 per the description; the cap is 4 |
| C5 | ❌ **HARD** | Hub ratio 5/9 = 0.56, or 6/10 = 0.60, against a cap of 0.35 |
| C6 | ❌ **HARD** | No root is declared; the natural root is a leaf |
| C7 | ❌ **HARD** | From "Big O notation": level 1 = {jumlah tahapan}; level 2 = 4 concepts, all attached to the hub. The hierarchy is an artefact of the hub, and the binary-search branch is unreachable |
| C8 | ❌ **HARD** | Cross-links: the hub component is a tree (0 cycles). The only cycle is the triangle 6–7–8, which restates "binary search ↔ sorted ↔ log N" and is redundant, not a cross-link between branches |
| C9 | ⚠️ SOFT | P/C = 0.9 (1.0 with the 10th), the floor of the range |
| D1 | ✅ pass | C = 10 |
| D2 | n/a | Transcript length not given |
| E1–E3 | n/a | Transcript not given; the evidence spans must be checked |

**Deterministic verdict: REJECT, with 8 HARD failures.**

### 5.3 Judge rubric (hand-applied by the author of this note, not a model run)

| Dim | Score | Why |
|---|---|---|
| J1 correctness | ≈ 3.0 | #7 scores 1 (over-generalised: sorted data is needed by *binary search*, not by "O(log N)"). #1 and #5 score 2 (vacuous). #8 scores 2 (category error). #3 scores 0–1 (ungrammatical, so its truth cannot be judged). That fails the "no 0 / at most one 1" rule |
| J2 link precision | ≈ 1.9 | Only #6 (membutuhkan) and #9 (termasuk) score 2–3. #1, #2, #4 and #5 are generic (1). #3 scores 0 |
| J3 coverage | 2 | Covers "binary search needs sorted data" and "sequential search is O(N)". Misses the central mechanism: **how** the step count grows with **input size n** (constant / logarithmic / linear / quadratic), **worst case**, **nested loop → O(N²)**, and **halving → log N**. These are the missing ideas the task description lists; whether each is in the transcript must be confirmed |
| J4 organisation | 1 | Spoke structure (Kinchin 2000), the most general concept is a leaf, and the binary-search cluster is detached |
| J5 diagnostic | 1–2 | "memiliki", "mengikuti", "menghasilkan" and "menjelaskan" are all true of almost any concept → "jumlah tahapan", so a student who swaps them is "wrong" without holding any misconception. Conversely, the real confusion (does binary search run in O(log N) or O(N)?) is only probed by #8, whose link is itself loose |

**Judge verdict: REJECT.** No dimension reaches 4.

### 5.4 Root cause in the prompt

**[inference]** In `apps/api/src/lib/prompt.ts` (`extract-3`), several instructions plausibly produce this shape:

- "Keep one connected map: relate concepts through the lecture's central idea" invites a hub.
- "6 to 10 concepts" is below Novak & Cañas's 15–25 for a full map, and there is no intermediate-concept rule (Novak 2004 #5).
- There is no focus question and no root.
- The example link "adalah" is itself Tier B.

Suggested direction, for whoever edits the prompt:

- Have the model emit `focusQuestion` ("Bagaimana …?") and `root`.
- Allow 8–15 concepts.
- Cap any concept at 4 links.
- Require at least 1 cross-link and at least 2 growth/change links for process topics.
- Put the Tier A/B/C stoplists in the prompt as "do not use".

### 5.5 What a passing map could look like

This is an illustration, not a model run. Every concept and link must still be grounded in the actual transcript (E1–E3); drop any that the lecture does not say.

- **Focus question:** "Bagaimana Big O notation menggambarkan pertumbuhan jumlah tahapan ketika ukuran input bertambah?"
- **Root:** Big O notation

```
 1  Big O notation        —mengukur pertumbuhan→      jumlah tahapan
 2  ukuran input n        —menentukan→                jumlah tahapan
 3  Big O notation        —umumnya menyatakan→        kasus terburuk
 4  O(1)                  —tidak bergantung pada→     ukuran input n
 5  O(log N)              —tumbuh logaritmik terhadap→ ukuran input n
 6  O(N)                  —tumbuh linear terhadap→    ukuran input n
 7  O(N²)                 —tumbuh kuadratik terhadap→ ukuran input n
 8  perulangan tunggal    —menghasilkan→              O(N)
 9  perulangan bersarang  —menghasilkan→              O(N²)
10  pencarian sekuensial  —berjalan dalam waktu→      O(N)
11  binary search         —berjalan dalam waktu→      O(log N)
12  binary search         —membutuhkan→               data berurut
13  binary search         —membagi dua→               ruang pencarian
14  pencarian sekuensial  —memakai→                   perulangan tunggal
```

**Deterministic checks:**

- C = 14, P = 14, connected.
- Max in-degree = 4 ("ukuran input n"), giving a hub ratio of 4/14 = 0.29. Max out-degree = 3 ("binary search").
- Cyclomatic number = 1. #14 is a cross-link between the algorithm branch and the loop branch.
- Levels from the root ≥ 4.
- Tier B links: menghasilkan ×2 and memakai = 3/14 = 21%.
- Dynamic links: #4–#7.
- "berjalan dalam waktu" and "menghasilkan" are each used twice, which is within B4's limit. Diagnosis must then compare propositions by *label*, not by link-part ID, so swapping two identical links is not marked wrong.

**J5:** #5–#7 and #10–#11 are deliberately *confusable*. A student who attaches "tumbuh linear terhadap" to O(log N), or who connects binary search to O(N), reveals exactly the misconception bingung.id wants to flag.

---

## 6. References (all verified, 27 Nov 2026)

1. Novak, J. D., & Cañas, A. J. (2008). *The Theory Underlying Concept Maps and How to Construct and Use Them.* IHMC Technical Report CmapTools 2006-01 Rev 2008-01. https://cmap.ihmc.us/docs/theory-of-concept-maps.php
2. Novak, J. D. (2004). *Criteria and Rationale for Good Concept Maps* (12 Jan 2004). https://mlrg.org/memberpublications/CriteriaAndRationaleForGoodConceptMaps011204.pdf
3. Cañas, A. J., Novak, J. D., & Reiska, P. (2015). How good is my concept map? Am I a good Cmapper? *Knowledge Management & E-Learning*, 7(1), 6–19. https://doi.org/10.34105/j.kmel.2015.07.002
4. Safayeni, F., Derbentseva, N., & Cañas, A. J. (2005). A theoretical note on concepts and the need for cyclic concept maps. *JRST*, 42(7), 741–766. https://doi.org/10.1002/tea.20074
5. Derbentseva, N., Safayeni, F., & Cañas, A. J. (2007). Concept maps: Experiments on dynamic thinking. *JRST*, 44(3), 448–465. https://doi.org/10.1002/tea.20153
6. Eppler, M. J. (2006). A comparison between concept maps, mind maps, conceptual diagrams, and visual metaphors as complementary tools for knowledge construction and sharing. *Information Visualization*, 5(3), 202–210. https://doi.org/10.1057/palgrave.ivs.9500131
7. Davies, M. (2011). Concept mapping, mind mapping and argument mapping: what are the differences and do they matter? *Higher Education*, 62(3), 279–301. https://doi.org/10.1007/s10734-010-9387-6
8. Kinchin, I. M., Hay, D. B., & Adams, A. (2000). How a qualitative approach to concept map analysis can be used to aid learning by illustrating patterns of conceptual development. *Educational Research*, 42(1), 43–57. https://doi.org/10.1080/001318800363908
9. Novak, J. D., & Gowin, D. B. (1984). *Learning How to Learn.* Cambridge University Press. https://doi.org/10.1017/CBO9781139173469
10. Cetin, B., Guler, N., & Sarica, R. (2016). Using generalizability theory to examine different concept map scoring methods. *Eurasian Journal of Educational Research*, 66, 211–228. https://files.eric.ed.gov/fulltext/EJ1149045.pdf
11. McClure, J. R., Sonak, B., & Suen, H. K. (1999). Concept map assessment of classroom learning: Reliability, validity, and logistical practicality. *JRST*, 36(4), 475–492. https://doi.org/10.1002/(SICI)1098-2736(199904)36:4%3C475::AID-TEA5%3E3.0.CO;2-O
12. Ruiz-Primo, M. A., & Shavelson, R. J. (1996). Problems and issues in the use of concept maps in science assessment. *JRST*, 33(6), 569–600. https://doi.org/10.1002/(SICI)1098-2736(199608)33:6%3C569::AID-TEA1%3E3.0.CO;2-M
13. Ruiz-Primo, M. A., Shavelson, R. J., Li, M., & Schultz, S. E. (2001). On the validity of cognitive interpretations of scores from alternative concept-mapping techniques. *Educational Assessment*, 7(2), 99–141. https://doi.org/10.1207/S15326977EA0702_2
14. Yin, Y., Vanides, J., Ruiz-Primo, M. A., Ayala, C. C., & Shavelson, R. J. (2005). Comparison of two concept-mapping techniques: Implications for scoring, interpretation, and use. *JRST*, 42(2), 166–184. https://doi.org/10.1002/tea.20049. Report version: CRESST CSE Report 624 (2004), https://cresst.org/wp-content/uploads/R624.pdf
15. Hirashima, T., Yamasaki, K., Fukuda, H., & Funaoi, H. (2015). Framework of kit-build concept map for automatic diagnosis and its preliminary use. *RPTEL*, 10. https://doi.org/10.1186/s41039-015-0018-9
16. Pailai, J., Wunnasri, W., Yoshida, K., Hayashi, Y., & Hirashima, T. (2017). The practical use of Kit-Build concept map on formative assessment. *RPTEL*, 12. https://doi.org/10.1186/s41039-017-0060-x
17. Pinandito, A., Prasetya, D. D., Hayashi, Y., & Hirashima, T. (2021). Semi-automatic concept map generation approach of web-based Kit-Build concept map authoring tool. *iJIM*, 15(08). https://doi.org/10.3991/ijim.v15i08.20489
18. Aguiar, C. Z., Cury, D., & Zouaq, A. (2018). Towards technological approaches for concept maps mining from text. *CLEI Electronic Journal*, 21(1). https://doi.org/10.19153/cleiej.21.1.7
19. Kowata, J. H., Cury, D., & Boeres, M. C. S. (2012). Em direção à construção automática de mapas conceituais a partir de textos. *RBIE*, 20(1). https://doi.org/10.5753/rbie.2012.20.1.33
20. Zhai, X. (2025). Generative large language models for knowledge representation: A systematic review of concept map generation. arXiv:2509.14554. https://arxiv.org/abs/2509.14554
21. Falke, T., & Gurevych, I. (2017). Bringing structure into summaries: Crowdsourcing a benchmark corpus of concept maps. *EMNLP 2017*, 2951–2961. https://doi.org/10.18653/v1/D17-1320
22. Galletti, M., Blin, I., & Ilkou, E. (2025). Automated concept map extraction from text. *Proc. LDK 2025*. https://aclanthology.org/2025.ldk-1.10
23. Ma, B., & Chen, L. (2025). A framework for constructing concept maps from e-books using large language models: Challenges and future directions. *Joint Proc. LAK 2025 Workshops*, CEUR-WS Vol-3995. https://ceur-ws.org/Vol-3995/DCLAK25_paper2.pdf
24. Han, & Choi (2025). Beyond linear digital reading: An LLM-powered concept mapping approach for reducing cognitive load. *BEA 2025*, 805–817. https://doi.org/10.18653/v1/2025.bea-1.58
25. Schicchi, D., Limongelli, C., Monteleone, V., & Taibi, D. (2025). A closer look at ChatGPT's role in concept map generation for education. *Interactive Learning Environments*, 34(1), 276–296. https://doi.org/10.1080/10494820.2025.2497110
26. Yang, T., Baofeng, R., Gu, C., He, T., Ma, B., & Konomi, S. (2025). Examining GPT's capability to generate and map course concepts and their relationship. arXiv:2504.08856. https://arxiv.org/abs/2504.08856
27. Zheng, L., et al. (2023). Judging LLM-as-a-judge with MT-Bench and Chatbot Arena. *NeurIPS 2023*. https://arxiv.org/abs/2306.05685
