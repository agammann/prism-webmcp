# Changelog

## 1.0.7

- Edit a fictional snapshot, preserve imported tool names and distinguish synthetic reports.

## 1.0.6

- Pasting a snapshot now applies the size limit to its UTF-8 bytes. The companion and source packages use the same release version.

## 1.0.5

- Keep symbols distinct in tool names and count each observed tool toward at most one expected capability. This prevents a false Strong rating when a required tool is missing.

## 1.0.4

- Highlight missing evidence and show the number of tools with reported outcomes. Reserve 100 and Strong for complete evidence, even with 499 of 500 outcomes verified.
- Distinguish non-Latin tool names, preserve imported JSON and explicitly empty expected tool lists, and keep the Commerce sample timestamp on startup and reset.
- Move focus to the report after a manual evaluation.

## 1.0.3

- Let first-time users download or import a synthetic snapshot with one read-only tool. Confirm before replacing edits and test the file round trip.

## 1.0.2

- Publish current dependency, licensed vendored-style, icon and CI changes in matching source and companion distributions; earlier release assets remain immutable.
- Update Vite 8.3.6 to 8.3.7 with patched Rolldown for the verified development-server advisory.
- Export the actual installed companion version from its popup runtime metadata instead of the historical hardcoded collector version. Keep snapshot construction independent of injected page execution and verify both pure output and real loaded-extension exports.
- Disable root-document ISR and require private mandatory revalidation for HTML/RSC, with repeated production HTTP/asset regression coverage. Preserve response security headers, static asset policies and real native lifecycle requirements.
- Retain evaluator weights/limits, privacy whitelist, selected-call confirmation, activeTab/scripting permissions and the five dashboard tools.

## 1.0.1

- Replace the unbounded brace dependency with a maintained compatibility package that preserves ordinary glob behavior and the upstream license.
- Reject excessive brace, parenthesis and AST-array nesting before stack exhaustion.
- Require dependency audits without accepted advisories and verify the replacement in freshly installed source distributions.

## 1.0.0

- Establish the bounded dashboard and unpacked companion release, retaining schema version 1 and the five native page tools.
- Apply available source-map-js, tinypool and sharp updates through scoped overrides.
- Provide exact source and companion ZIPs, checksums, installation, upgrade and recovery guides, and gated publication after verification.

The evidence evaluator and companion execution behavior are retained from the reviewed 0.2 dashboard and 0.2.1 companion.
