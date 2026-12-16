# Catalogue acceptance

Record commit, browser, release, dataset hashes, coordinates and failures. Items marked **real** require local scientific files or their matching domain and native assets. Use existing files. Start with a saved session, a known inland point and a coastal point from the same release.

## Essential smoke tests (15–20 minutes)

- [ ] **Real**, 3 min. Open the library cold. Check inventory and release. Inspect one raw layer and confirm unrelated layers stay unloaded.
- [ ] 4 min. Apply the README preset. Load the linked example from SCENES.md. Switch proposal groups and edit one weight. Check that the previous applied session survives until Apply. Apply and inspect an inland cell and its sensitivity.
- [ ] **Real**, 3 min. Lock Combined to the analytical grid and zoom across the detail threshold. Compare the coarse inspector at a fixed point. Unlock and check native detail where available. Smooth colours may differ from cell values.
- [ ] **Real**, 4 min. Export a session with truth. Change a source hash in a copy and attempt replay. Expect rejection with the old applied export intact. Replay the original and compare observations, sources and scene links.
- [ ] 3 min. Start evaluation, cancel and immediately compare strategies. Only the current run may export. Clear and unload. Check for errors and lingering busy controls.

## Scientific correctness tests

- [ ] **Real**. Compare raw inland, coast and missing cells to source values and units. Check land fraction, country edges and missing coverage separately.
- [ ] Disable an invalid range and apply valid clues. Enable the invalid range and verify rejection. Switch plant variants and try conflicting variants together. Failed Apply must preserve the previous map and export.
- [ ] **Real**. Interrupt a lazy load. Retry, switch libraries and replace an applied raster with a different checksum. Check for stale scores and native overlays.

## Session and provenance tests

- [ ] Add a manual clue to a scene and edit a linked hypothesis. Compare original proposal, applied values and inspector. Apply an ordinary preset and verify scene metadata disappears.
- [ ] **Real**. Replay matching v1 and v2 fixtures. Test changed land and domain sources where recorded. Check selected country codes against the original table. Reject unsupported models.

## Quantitative evaluation tests

- [ ] **Real**. Compare eligible area against independently summed spherical cell areas times land fraction. Check unknown area, tie mass and recovery at a coast. Change minimum coverage and verify the unfiltered rank stays fixed.
- [ ] Change the applied selection during a run. Verify no stale report is published. Repeat with different rendering preferences and compare analytical metrics.

## Performance observations

- [ ] **Real**. Record cold and warm Apply times, resident layers, pan and zoom responsiveness, cancellation latency and memory after repeated comparisons and unload. Check Clear for unnecessary reads. Record browser console errors and sidebar overflow.
