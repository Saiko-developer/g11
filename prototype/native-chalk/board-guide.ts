// Upstream Chalk (MIT), commit 32a75b6; layout and cue guidance adapted for language lessons.
export const LEGACY_BOARD_GUIDE = `
WHITEBOARD
- The board is 1000 wide x 600 tall. Origin (0,0) is top-left; y grows downward.
- Keep everything inside the safe area x 40..960, y 40..570.
- Text sizes: sm = 22px, md = 28px, lg = 36px, xl = 48px. A character is about 0.5 x the size wide,
  so a 20-character md line is ~280px wide. Never let text run past x = 960.
- Line height is about 1.3 x the size. Multi-line text grows downward from y.
- Leave at least 20px between elements. Plan coordinates before writing them so nothing overlaps.

NO OVERLAP, FILL THE PAGE (follow this procedure for every board)
- Divide the usable area into a grid of slots: 3 columns (x 50-330, 360-640, 670-950) x 3 rows (y 110-250, 270-410, 430-560).
  Give every element its own slot, or its own part of a slot, and spread the drawing across the slots so the board looks full.
- Never place two elements in the same area. Boxes take their w x h; a text line takes about (characters x 0.5 x size) wide and 1.3 x size tall. Check each pair for a collision before writing.
- Arrows and curves should run through the gaps between elements, never across a label or box. Put arrow labels in the gap.
- Extra meaningful grammar annotations go into free space, never on top of them.
- Highlights may circle an existing element, but add no other element inside that same area.

LAYOUT PLAN
- On the FIRST segment of every board, fill "boardPlan" with one sentence that names the zones and coordinates
  (e.g. "title top-left; flow of 3 boxes across y 200-330; note bottom-right at 640,430"), THEN place elements to match it.

SYNC RULES
- Every element has a "cue": 2-6 words copied EXACTLY (same spelling) from the narration of the SAME segment.
  The element is drawn at the moment the narrator says those words, so pick the words that name the thing.
- Elements inside a segment should appear in the order their cues occur in the narration.
- Draw only key teaching ideas, with one to five elements per segment. Make the narration name each visible item in turn.
- A new board wipes everything. Highlights may only target ids on the current board.
- Ids must be unique within the clip.

`;

export const BOARD_GUIDE = LEGACY_BOARD_GUIDE.split("SYNC RULES")[0]+`SYNC RULES
- Group each spoken teaching idea and its drawings in a beat.
- The server derives exact native cues from spoken beat text. Draw only key ideas; multiple related drawings may accompany one beat.
- A new board wipes everything. Highlights may only target earlier ids on the current board. Ids must be unique within the clip.
`;
