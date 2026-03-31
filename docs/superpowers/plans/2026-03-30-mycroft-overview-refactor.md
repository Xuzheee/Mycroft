# Mycroft Overview Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the current homepage/list experience into the new Mycroft overview shell inspired by the approved Figma direction without losing existing data, filters, actions, or navigation.

**Architecture:** Keep the current store and API flow unchanged, and refactor only the frontend composition layer. Move the overview shell into reusable presentational pieces so the new visual system can later be reused by the case detail and report pages.

**Tech Stack:** React 18, Vite, Tailwind CSS, Zustand, existing frontend component structure

---

### Task 1: Establish Overview Shell Scope

**Files:**
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/components/CaseList.jsx`
- Modify: `frontend/src/index.css`

- [ ] Confirm the first implementation phase only touches the overview/list experience.
- [ ] Keep existing view switching for `list`, `auto`, `detail`, and `report`.
- [ ] Preserve all current store bindings and action handlers.

### Task 2: Extract Overview Presentation Components

**Files:**
- Create: `frontend/src/components/overview/OverviewHeader.jsx`
- Create: `frontend/src/components/overview/OverviewKpiGrid.jsx`
- Create: `frontend/src/components/overview/OverviewTaskCard.jsx`
- Create: `frontend/src/components/overview/OverviewOpsPanel.jsx`
- Create: `frontend/src/components/overview/OverviewFilterBar.jsx`
- Modify: `frontend/src/components/CaseList.jsx`

- [ ] Split the large list view into focused presentational pieces.
- [ ] Pass only already-available data and callbacks into the new components.
- [ ] Avoid adding any new data fetching requirements.

### Task 3: Apply Figma-Inspired App Shell

**Files:**
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/index.css`

- [ ] Rebuild the top app bar using the Mycroft branding and nav treatment from the Figma design.
- [ ] Keep the search/filter entry points and current view actions accessible.
- [ ] Preserve the existing create-case modal flow and auto-case entry point.

### Task 4: Rebuild the Overview Layout

**Files:**
- Modify: `frontend/src/components/CaseList.jsx`
- Modify: `frontend/src/components/overview/OverviewHeader.jsx`
- Modify: `frontend/src/components/overview/OverviewKpiGrid.jsx`
- Modify: `frontend/src/components/overview/OverviewTaskCard.jsx`
- Modify: `frontend/src/components/overview/OverviewOpsPanel.jsx`
- Modify: `frontend/src/components/overview/OverviewFilterBar.jsx`

- [ ] Recompose the page into title/actions, KPI grid, filter bar, task list, and operational panels.
- [ ] Map all displayed values to existing `overview`, `cases`, and `listFilter` data.
- [ ] Avoid introducing fake metrics when the backend does not provide them.

### Task 5: Verify Without Data Regression

**Files:**
- Verify: `frontend/src/App.jsx`
- Verify: `frontend/src/components/CaseList.jsx`
- Verify: `frontend/src/components/overview/*.jsx`

- [ ] Run a frontend build to catch JSX/Tailwind/runtime import issues.
- [ ] Check that overview actions still route into case detail, report, and auto-case flows.
- [ ] Document any residual gaps for the next phase (`调查简报`, `研判报告`).
