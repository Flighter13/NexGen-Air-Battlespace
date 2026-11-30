# Geographic and network visualization audit — 2026-11-29

## Verified baseline
- Current research application has five scenario JSON files and relationship records in `data/relationships/`.
- `04-sead` uses four actors, shared generic locations, and smooth interpolated paths; its assumptions explicitly call geography, timing, counts, and routes editorial illustrations.
- `05-integrated-network` uses seven actors and 80 presentation seconds, with fictional geometry and conceptual connections. These must not be interpreted as actual flight routes, tactical placement, or proven communications links.
- The legacy root `missions.json` separately contains unreferenced counts and axes; do not silently merge it into the research app.

## Corrections required
1. Default geographic view should show actors and clearly labeled conceptual regions, not every network relationship or inferred flight route.
2. Draw a path only when an authored path is intentionally being reviewed. Do not infer flight tracks from a relationship edge or from two generic location labels.
3. Network view should filter by relationship function, show link direction, and distinguish documented, inferred, and illustrative connections. Hide illustrative edges by default.
4. Show a source/evidence explanation for each visible relationship and make unsupported technical interface claims impossible to present as established facts.
5. Avoid overlapping aircraft labels and dense edge crossings. Focus on one selected actor and its immediate relationships, with an explicit 'show all' control.
6. Keep timeline seconds labeled as presentation time rather than flight time; no operational speed or geometry can be inferred.
7. Replace generic cross-region interpolation with geographically grounded research only when sources support locations; otherwise label as conceptual arrangement and avoid implied realistic routes.

## Validation checklist
- Every scenario actor resolves to an entity and every relationship endpoint resolves to an actor.
- Every displayed link has evidence status and source or explicit illustrative disclaimer.
- Map and network filters do not alter underlying data.
- No fabricated route, link protocol, sensor range, or engagement outcome is implied.
- Test desktop and mobile label density, focus selection, map zoom, and timeline transitions.

This is a review and correction plan, not a claim that operational geometry has been verified.
