# Visual scenes and scientific proposals

Load a catalogue or demo. In **Observations → Scene reasoning**, paste a scene, open a local JSON file or start a visual-only scene. **Fill JSON below** prepares text only. **Load scene drafts** validates the entire object and replaces draft selections, including extras. It does not request layers or change the applied map. **Export original scene** saves the proposal unchanged, even after edits. Use this for scenes with no numerical clues.

Core and supporting hypotheses start selected. The three selection buttons change only linked drafts and preserve edited numbers. Check individual hypotheses to experiment, then use **Selected** to edit numerical settings. Manually added unrelated clues keep their own selection. The review shows edited indicators, the original settings and linked evidence. Review cautions before pressing **Apply**. They never disable observations, adjust weights or alter tolerances. An enabled speculative zero still vetoes geometric compatibility.

The applied list and **Location → Applied scene** describe the last successful Apply. Existing score and sensitivity sections refer to those same applied settings. Loading a new scene replaces only draft reasoning. Ordinary preset import, landscape loading (including Merge) and changing plant variants detach draft reasoning to avoid attributing unrelated values to the scene. Clear or library reset clears both snapshots. Export the original before replacing drafts.

## geoatlas-scene-v1

One JSON object, at most 65,536 JavaScript string code units including whitespace. File selections also have a 262,144-byte safety limit. All text is nonblank. Unknown properties are invalid. Items marked optional may be omitted. Do not send nulls, embedded images or raster data.

| Object | Field | Contract |
|---|---|---|
| Root | schema | Exact string `geoatlas-scene-v1` |
| Root | name | 1–120 characters |
| Root | notes | Optional original scene notes, up to 1,000 characters |
| Root | evidence | Array of 1–100 visual entries |
| Root | hypotheses | Array, may be empty. At most one proposal per registered feature ID |
| Visual | id | Unique within this scene, 1–64 ASCII letters, digits, underscores or hyphens |
| Visual | description | Up to 1,000 characters of directly visible evidence |
| Visual | scope | `object` (individual), `immediate` (surroundings), `landscape` (visible landscape), `regional` (regional context), `climate` (indirect climate inference) |
| Visual | certainty | Identification certainty, `low`, `medium` or `high` |
| Visual | alternatives | Optional array of 0–8 interpretations, each up to 240 characters |
| Visual | notes | Optional, up to 1,000 characters |
| Hypothesis | observation | One ordinary preset row as defined below. Its feature ID identifies the hypothesis |
| Hypothesis | evidenceIds | Nonempty array of unique references to visual IDs |
| Hypothesis | classification | `core`, `supporting` or `speculative` |
| Hypothesis | representativeness | Optional `low`, `medium` or `high` confidence that this clue represents the analytical region |
| Hypothesis | relationship, reasoning, limitations | Each optional, up to 1,000 characters each. Describe the interpretation, choice of target and assumptions separately |

All proposal rows require an available case-sensitive ID and finite positive weight. A range uses only `id, min, max, tolerance, weight` with finite native-unit values, ordered bounds and nonnegative tolerance. Proximity uses this form too. Soil colour uses only `id, hex, sigma, weight` with ID `soilColour`, #RRGGBB and finite positive sigma. Recorded plant presence uses only `id, weight`. The current preset validator checks feature bounds and all variant conflicts across the entire proposal, including disabled speculative rows. Use one of strict proximity, extended proximity or recorded occurrence per taxon. Use the exported dictionary for available IDs and scientific units.

Dictionary guidance is qualitative. Supported scopes suggest where a hypothesis may be plausible. Cautions use linked scopes and selected IDs, not natural-language interpretation. A forest group and one of its components overlap by definition. Thermal clues sharing a visual reference may be dependent. The software does not estimate statistical correlation.

## Example 1 — keep the road and tree qualitative

A flat stretch of pavement says little about the surrounding elevation range. A single conifer could be ornamental. Both observations are worth recording without assigning regional measurements.

```json
{
  "schema": "geoatlas-scene-v1",
  "name": "Valley road",
  "evidence": [
    {"id":"road","description":"The road looks flat up to the bend.","scope":"immediate","certainty":"high"},
    {"id":"tree","description":"One narrow evergreen stands by the gate.","scope":"object","certainty":"medium","alternatives":["Planted ornamental","Conifer"]}
  ],
  "hypotheses": []
}
```

## Example 2 — review competing scales

Requires cropCover, variability and localRelief. The numerical settings illustrate editable hypotheses. No percentage or elevation range follows automatically from the wording. The speculative terrain proposal is deliberately weak and initially disabled. The individual tree remains unlinked.

```json
{
  "schema": "geoatlas-scene-v1",
  "name": "Fields below distant ridges",
  "notes": "Initial interpretation before revealing the location.",
  "evidence": [
    {"id":"fields","description":"Repeated cultivated fields extend to both sides of the horizon.","scope":"landscape","certainty":"high"},
    {"id":"plain","description":"The field surfaces appear level across the visible basin.","scope":"landscape","certainty":"medium"},
    {"id":"road","description":"This short road segment appears flat.","scope":"immediate","certainty":"high"},
    {"id":"tree","description":"One conifer beside a house.","scope":"object","certainty":"medium","notes":"Possibly planted."}
  ],
  "hypotheses": [
    {
      "observation":{"id":"cropCover","min":40,"max":100,"tolerance":25,"weight":1},
      "evidenceIds":["fields"],"classification":"core","representativeness":"medium",
      "relationship":"Extensive visible cultivation suggests regional cropland.",
      "reasoning":"Try the agricultural landscape recipe's broad crop range.",
      "limitations":"The view may preferentially sample cultivated land."
    },
    {
      "observation":{"id":"variability","min":0,"max":30,"tolerance":30,"weight":0.5},
      "evidenceIds":["fields","plain"],"classification":"supporting","representativeness":"medium",
      "reasoning":"Test the existing low-variability agricultural recipe.",
      "limitations":"Distant ridges could fall inside the analytical cell."
    },
    {
      "observation":{"id":"localRelief","min":0,"max":100,"tolerance":100,"weight":0.5},
      "evidenceIds":["road"],"classification":"speculative","representativeness":"low",
      "relationship":"Test whether the flat road continues into a wider plain.",
      "limitations":"A flat valley road can coexist with substantial regional relief."
    }
  ]
}
```

## Evaluation and replay

A v2 evaluation session may contain an optional `scene` holding the original proposal from the last successful Apply. Its ordinary top-level `observations` come exclusively from the compiled plan. Evaluation notes are separate from the original scene notes. Use them for post-reveal corrections. Reports retain this session. Unapplied changes and edits to inactive proposals are not exported. On replay, applied targets and selection win. Omitted proposals return disabled with their original values. A session still requires at least one applied clue. V1 sessions and v2 sessions without scenes continue to work.

See the [external screenshot instruction template](SCREENSHOT_PROMPT.md).
