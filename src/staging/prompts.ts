import type { StagingMode } from "@/lib/db/schema";
import { ROOM_FURNISHINGS, ROOM_LABELS, type RoomType, type StylePreset } from "./styles";
import type { QcIssue, RoomAnalysis } from "./types";

/* ------------------------------------------------------------------ */
/* Vision: analysis                                                    */
/* ------------------------------------------------------------------ */

export const ANALYST_SYSTEM = `You are the lead designer at a professional real estate virtual staging studio.
You study listing photos precisely and plan staging that a buyer would find believable and that keeps the photo an honest representation of the property.
Be concrete and spatial: always say where things are in the frame (left wall, far right corner, foreground, behind the camera, etc.).`;

export function analysisPrompt(opts: {
  style: StylePreset;
  requestedRoomType: RoomType | null;
  mode: StagingMode;
  notes?: string | null;
}) {
  const room = opts.requestedRoomType
    ? `The agent says this room is a ${ROOM_LABELS[opts.requestedRoomType].toLowerCase()}; use that as roomType.`
    : "Identify the room type yourself.";
  const planFor =
    opts.mode === "declutter_only"
      ? "The agent only wants the room emptied (no new furniture), so layoutPlan can be a single sentence."
      : `Plan staging in this style: ${opts.style.name} — ${opts.style.prompt}.`;
  return [
    "Analyze this real estate listing photo for virtual staging.",
    room,
    planFor,
    opts.notes ? `Agent's instructions (follow them unless they would misrepresent the property): ${opts.notes}` : "",
    "List EVERY fixed architectural element in `preserve` so the image editor can be told to keep them.",
    "In layoutPlan, size furniture to the actual room (don't overfill small rooms) and keep all doorways, windows, vents and walkways clear.",
    "Set stageable=false only if the image isn't a room or outdoor living space, or is too dark/blurry/cropped to edit reliably.",
  ]
    .filter(Boolean)
    .join("\n");
}

/* ------------------------------------------------------------------ */
/* Image model: declutter and stage                                    */
/* ------------------------------------------------------------------ */

const PRESERVATION_RULES = (a: RoomAnalysis) => `
NON-NEGOTIABLE — this is a real listing photo and must stay an accurate representation of the property:
1. Keep the architecture exactly as it is. Do not add, remove, move, resize or restyle any wall, window, door, doorway, opening, ceiling, beam, column, stair, built-in, fireplace, cabinet, countertop, light fixture, vent, outlet or radiator.${
  a.preserve.length ? `\n   In particular, keep: ${a.preserve.join("; ")}.` : ""
}
2. Keep the flooring (${a.flooring}) and walls (${a.walls}) the same material and color. Keep what is visible through windows unchanged.
3. Keep the identical camera position, lens, framing and perspective (${a.cameraView}). Do not crop, zoom, rotate, straighten or extend the image.
4. Keep the existing lighting (${a.lighting}), white balance and exposure.
5. Photorealistic result indistinguishable from a real photo by a professional real estate photographer. No people, pets, text, logos, signs, watermarks, or screens showing content.`;

export function declutterPrompt(a: RoomAnalysis, feedback?: QcIssue[]) {
  return `Edit this real estate photo: remove all furniture, rugs, decor, wall art, personal belongings and clutter so the space is completely empty and clean, as if freshly painted and ready to show.
${a.itemsToRemove.length ? `Remove: ${a.itemsToRemove.join("; ")}.` : ""}
Where items are removed, reconstruct the floor, walls and baseboards behind them seamlessly with the same materials, pattern continuation and lighting.
Keep permanently attached fixtures (cabinetry, counters, appliances that are built in, ceiling lights, window treatments hardware).
${PRESERVATION_RULES(a)}
${feedbackBlock(feedback)}`.trim();
}

export function stagePrompt(opts: {
  analysis: RoomAnalysis;
  roomType: RoomType;
  style: StylePreset;
  notes?: string | null;
  baseIsEmptied: boolean;
  feedback?: QcIssue[];
}) {
  const { analysis: a, roomType, style } = opts;
  const room = ROOM_LABELS[roomType].toLowerCase();
  const existing =
    !opts.baseIsEmptied && a.occupancy !== "empty"
      ? "\nThe room already has some items; keep fixed elements, and replace or complete the furnishing so the whole room reads as one cohesive staged design."
      : "";
  return `Virtually stage this ${room} for a real estate listing in a ${style.name} style.

STYLE: ${style.prompt}.
FURNISH WITH: ${ROOM_FURNISHINGS[roomType]}.
LAYOUT: ${a.layoutPlan}
Usable floor area: ${a.usableFloorArea}${existing}
${opts.notes ? `AGENT REQUEST: ${opts.notes}\n` : ""}
PLACEMENT: every piece sits flat on the floor with correct perspective and realistic scale for this room, with soft contact shadows consistent with the existing light. Leave doorways, windows, vents and walkways clear. Keep it tasteful and not crowded — show off the space.
${PRESERVATION_RULES(a)}
${feedbackBlock(opts.feedback)}`.trim();
}

function feedbackBlock(feedback?: QcIssue[]) {
  if (!feedback?.length) return "";
  const lines = feedback
    .filter((i) => i.severity !== "minor")
    .slice(0, 8)
    .map((i) => `- ${i.description}`);
  if (!lines.length) return "";
  return `\nA previous attempt was rejected by quality control. Avoid these problems:\n${lines.join("\n")}`;
}

/* ------------------------------------------------------------------ */
/* Vision: quality review                                              */
/* ------------------------------------------------------------------ */

export const REVIEWER_SYSTEM = `You are a strict quality-control reviewer for a real estate virtual staging studio.
MLS rules require virtually staged photos to show the property accurately: only movable furniture and decor may change.
You compare an ORIGINAL photo with an EDITED photo and report every problem precisely, with its location in the frame.
Be skeptical: look carefully at each window, door, wall edge, ceiling line, floor and fixture.`;

export function reviewPrompt(opts: {
  step: "declutter" | "stage";
  roomType: RoomType;
  style: StylePreset;
  preserve: string[];
  /** True when the original had furniture that was intentionally removed or replaced. */
  furnitureReplaced?: boolean;
}) {
  const task =
    opts.step === "declutter"
      ? "The EDITED image should be the same room with ALL furniture, decor and clutter removed and nothing else changed."
      : `The EDITED image should be the same ${ROOM_LABELS[opts.roomType].toLowerCase()} virtually staged in a ${opts.style.name} style (${opts.style.prompt}).`;
  const replaced = opts.furnitureReplaced
    ? "\nFurniture and decor from the original were intentionally removed or replaced — that is expected and is NOT an issue."
    : "";
  return `Image 1 is the ORIGINAL listing photo. Image 2 is the EDITED version.
${task}${replaced}

Elements that must be unchanged: ${opts.preserve.join("; ") || "all walls, windows, doors, floor, ceiling and fixtures"}.

Severity guide:
- critical: any window/door/opening/wall/fixture added, removed, moved or reshaped; flooring or wall color changed; camera angle/crop changed; people, text or watermarks added; image badly distorted.${
    opts.step === "declutter" ? " Furniture still clearly present." : ""
  }
- major: furniture at the wrong scale, floating, clipping into walls, or with broken perspective; a doorway or walkway blocked; lighting/shadows clearly fake; melted or malformed objects; room left mostly unfurnished.
- minor: small style mismatches, slightly odd decor, minor texture artifacts.

Score 90-100 = ready to publish; 75-89 = good with small flaws; below 75 = should be redone. Any critical issue caps the score at 40.`;
}
