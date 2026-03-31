# Keyword Expansion And Clue Scoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade keyword handling from simple splitting to structured expansion, and replace the current split scoring logic with a unified clue quality model.

**Architecture:** Introduce two small backend utility modules: one for keyword expansion and one for clue scoring. Keep the existing route and agent boundaries, but route all keyword generation through the expansion utility and all initial clue ranking through the scoring utility so later validation and UI explanations share one language.

**Tech Stack:** Node.js, Express, SQLite, LangChain/OpenAI-compatible LLM calls, current backend agent architecture

---

### File Map

**Create**
- `backend/src/utils/keywordExpansion.js`
- `backend/src/utils/clueScoring.js`

**Modify**
- `backend/src/routes/cases.js`
- `backend/src/agents/chief.js`
- `backend/src/agents/collector.js`
- `backend/src/agents/validator.js`

**Optional later**
- `backend/src/db/schema.sql`
- `backend/src/db/database.js`

---

### Task 1: Add Structured Keyword Expansion Utility

**Files:**
- Create: `backend/src/utils/keywordExpansion.js`

- [ ] Add `normalizeKeywordInput(value)` to trim, lowercase for matching, and keep original display forms.
- [ ] Add `extractVersionTerms(text)` to pull things like `3.1`, `3.1 pro`, `gpt-4o`, `gemini 2.0`.
- [ ] Add `extractCompanyTerms(text)` to pull likely vendor or org phrases from keyword/title/description.
- [ ] Add `buildAliases(seedKeywords)` to produce English aliases, compact product aliases, and de-duplicated variants.
- [ ] Add `buildExcludeTerms(context)` to produce a small deny-list for noisy results such as `招聘`, `教程合集`, `广告`, `代理商`.
- [ ] Add `expandKeywords({ seedKeywords, title, description, sourceUrl })` returning:

```js
{
  seedKeywords: [],
  normalizedKeywords: [],
  aliases: [],
  companyTerms: [],
  versionTerms: [],
  excludeTerms: [],
  allTerms: []
}
```

- [ ] Keep the module deterministic and dependency-free.

---

### Task 2: Replace Route-Level Simple Keyword Suggestions

**Files:**
- Modify: `backend/src/routes/cases.js`

- [ ] Import `expandKeywords`.
- [ ] In `/manual/keyword/search`, replace the current `suggestedKeywords` builder with:
  - `seedKeywords = [query]`
  - expansion based on `query`
  - top title-derived terms from collected items
  - final merged keyword suggestion list
- [ ] Return richer metadata in the response, for example:

```js
{
  suggestedKeywords: [...],
  keywordExpansion: {
    aliases: [...],
    versionTerms: [...],
    companyTerms: [...],
    excludeTerms: [...]
  }
}
```

- [ ] In `/manual/description/suggest`, expand keywords from:
  - the raw description
  - the LLM plan output
  - the suggested title
- [ ] Keep `suggestedKeywords` backward-compatible as a flat array so the current frontend does not break.
- [ ] Optionally include `keywordExpansion` in the response for future UI display.

---

### Task 3: Feed Expanded Keywords Into ChiefAgent

**Files:**
- Modify: `backend/src/agents/chief.js`

- [ ] Import `expandKeywords`.
- [ ] Replace `deriveKeywords(caseData)` fallback so it returns a richer expansion result, not just split strings.
- [ ] Update `createPlan(caseData)` to compute:
  - `seedKeywords`
  - `aliases`
  - `versionTerms`
  - `companyTerms`
  - `excludeTerms`
- [ ] Expand the prompt so the LLM sees the grouped candidate terms, not just one flat list.
- [ ] Keep the output contract unchanged:

```js
{
  keywords: [],
  timeRange: { start, end },
  priority,
  estimatedTime
}
```

- [ ] Tighten `normalizePlan()` so it deduplicates keywords and removes obvious exclude terms from the final plan.

---

### Task 4: Add Unified Clue Scoring Utility

**Files:**
- Create: `backend/src/utils/clueScoring.js`

- [ ] Add `scoreSourceCredibility(clue)` with explicit weights for:
  - official
  - media
  - benchmark
  - community
  - unknown
- [ ] Add `scoreKeywordRelevance(clue, keywordContext)` based on:
  - exact phrase hit
  - token hits
  - title/snippet/body placement
  - alias/version/company term matches
- [ ] Add `scoreFreshness(clue, timeRange)` based on whether published time falls inside the investigation window and how close it is to the end date.
- [ ] Add `scoreTraceability(clue)` using URL presence, domain quality, source field quality, and snippet completeness.
- [ ] Add `scoreDuplicationPenalty(clue, seenKeys)` or a standalone duplication evaluator.
- [ ] Add `scoreClueQuality(clue, keywordContext, timeRange, duplicationState)` returning:

```js
{
  sourceCredibility: 0-100,
  keywordRelevance: 0-100,
  freshness: 0-100,
  traceability: 0-100,
  duplicationPenalty: 0-100,
  finalScore: 0-100,
  matchedTerms: []
}
```

- [ ] Keep weights centralized in one object so they are easy to tune later.

---

### Task 5: Use Unified Scoring In CollectorAgent

**Files:**
- Modify: `backend/src/agents/collector.js`

- [ ] Import `expandKeywords` and `scoreClueQuality`.
- [ ] Replace the current `scoreClue()` implementation with the new scoring utility.
- [ ] Build a keyword context per normalized keyword using:
  - original keyword
  - aliases
  - version terms
  - company terms
  - exclude terms
- [ ] Update clue objects to carry additional runtime metadata:

```js
{
  scoreBreakdown: {
    sourceCredibility,
    keywordRelevance,
    freshness,
    traceability,
    duplicationPenalty
  },
  matchedTerms: [...]
}
```

- [ ] Preserve the current `score` field as the final score so downstream code remains compatible.
- [ ] Keep de-duplication behavior intact.

---

### Task 6: Align ValidatorAgent With The Shared Scoring Model

**Files:**
- Modify: `backend/src/agents/validator.js`

- [ ] Import `scoreClueQuality` or its helpers.
- [ ] Before LLM validation, compute a deterministic quality snapshot for each selected clue.
- [ ] Adjust fallback validation so `keep` is based on the new final score threshold plus traceability guardrails instead of the old ad hoc logic.
- [ ] Keep the LLM focused on:
  - `credibility`
  - `relevance`
  - `stance`
  - `reason`
- [ ] When LLM output is missing or weak, use the deterministic score to decide preservation.
- [ ] Preserve the existing response shapes:
  - array of kept clues
  - `{ selected, kept }` when `includeRejected` is true

---

### Task 7: Keep Frontend Compatibility

**Files:**
- Verify: `frontend/src/components/CreateCase.jsx`
- Verify: `frontend/src/store/caseStore.js`

- [ ] Confirm frontend only relies on `suggestedKeywords` as a flat array and is unaffected by extra metadata fields.
- [ ] Confirm current clue views still read `score`, `credibility`, `relevance`, `keep_flag`, and `validation_reason`.
- [ ] Do not require any frontend change in phase 1 unless you explicitly want to surface score breakdowns.

---

### Task 8: Optional Persistence For Score Breakdown

**Files:**
- Optional Modify: `backend/src/db/schema.sql`
- Optional Modify: `backend/src/db/database.js`

- [ ] Only do this after phase 1 works.
- [ ] Add nullable columns such as:
  - `source_score`
  - `relevance_score`
  - `freshness_score`
  - `traceability_score`
  - `duplicate_penalty`
  - `matched_keywords`
- [ ] Backfill safely with migration-style `ALTER TABLE` checks in `database.js`.

---

### Expected Product Changes

- [ ] Keyword suggestions become richer and more useful: aliases, company terms, and version terms are folded in.
- [ ] Search queries become broader but more targeted because each keyword fans out into structured intent-specific searches.
- [ ] Low-value noise should decrease because exclude terms and traceability reduce weak results.
- [ ] Result ranking becomes more explainable because every clue has the same scoring dimensions.
- [ ] Validator decisions become easier to reason about because deterministic quality scoring and LLM review no longer pull in different directions.

---

### Rollout Recommendation

- [ ] Phase 1: Implement `keywordExpansion.js` and integrate routes + ChiefAgent.
- [ ] Phase 2: Implement `clueScoring.js` and switch CollectorAgent to it.
- [ ] Phase 3: Align ValidatorAgent with the unified scoring model.
- [ ] Phase 4: Decide whether to persist score breakdown and expose it in the UI.
