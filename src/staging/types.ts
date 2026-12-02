import { z } from "zod";
import { ROOM_TYPES } from "./styles";

// Model output is validated leniently: clamp/trim instead of failing a paid job over a stray value.
const clamped = (min: number, max: number) => z.coerce.number().catch(min).transform((v) => Math.max(min, Math.min(max, v)));
const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .array(item)
    .catch([])
    .transform((a) => a.slice(0, max));

/* ------------------------------------------------------------------ */
/* Room analysis (vision model output)                                 */
/* ------------------------------------------------------------------ */

export const roomAnalysisSchema = z.object({
  roomType: z.enum(ROOM_TYPES).catch("other"),
  isInterior: z.boolean(),
  occupancy: z.enum(["empty", "partially_furnished", "furnished"]).catch("partially_furnished"),
  stageable: z.boolean(),
  notStageableReason: z.string().nullish(),
  cameraView: z.string().catch("same as the original photo"),
  lighting: z.string().catch("the existing lighting"),
  flooring: z.string().catch("the existing flooring"),
  walls: z.string().catch("the existing walls"),
  /** Architectural features that must not change, each with its location in frame. */
  preserve: list(z.string(), 30),
  /** Existing movable items (only relevant when decluttering). */
  itemsToRemove: list(z.string(), 40),
  /** Where furniture can go without blocking doors, windows or walkways. */
  usableFloorArea: z.string().catch("the open floor area"),
  /** Concrete furniture placement plan for the requested style. */
  layoutPlan: z.string().catch("Arrange furniture naturally for this room."),
});
export type RoomAnalysis = z.infer<typeof roomAnalysisSchema>;

/** JSON Schema twin of roomAnalysisSchema, used for provider-side structured output. */
export const roomAnalysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "roomType",
    "isInterior",
    "occupancy",
    "stageable",
    "notStageableReason",
    "cameraView",
    "lighting",
    "flooring",
    "walls",
    "preserve",
    "itemsToRemove",
    "usableFloorArea",
    "layoutPlan",
  ],
  properties: {
    roomType: { type: "string", enum: [...ROOM_TYPES] },
    isInterior: { type: "boolean" },
    occupancy: { type: "string", enum: ["empty", "partially_furnished", "furnished"] },
    stageable: {
      type: "boolean",
      description: "False if this is not a photo of a real room/outdoor living space, or staging would not help.",
    },
    notStageableReason: { type: ["string", "null"] },
    cameraView: {
      type: "string",
      description: "Camera position, height, direction, lens (e.g. 'wide-angle, chest height, from the doorway looking at the window wall').",
    },
    lighting: { type: "string", description: "Light sources, direction, time of day, color temperature." },
    flooring: { type: "string" },
    walls: { type: "string", description: "Wall color/finish and ceiling details." },
    preserve: {
      type: "array",
      items: { type: "string" },
      description:
        "Every fixed architectural element with its position in frame: windows (count, type), doors/doorways, fireplace, built-ins, stairs, columns, beams, light fixtures, vents, outlets, radiators.",
    },
    itemsToRemove: { type: "array", items: { type: "string" }, description: "Movable furniture, decor and clutter currently visible." },
    usableFloorArea: { type: "string", description: "Where furniture can go without blocking doors, windows, vents or walkways." },
    layoutPlan: {
      type: "string",
      description: "Specific placement plan: each piece, where it goes relative to the walls/windows in frame, and its orientation.",
    },
  },
} as const;

/* ------------------------------------------------------------------ */
/* Quality review (vision model output)                                */
/* ------------------------------------------------------------------ */

export const qcIssueSchema = z.object({
  severity: z.enum(["critical", "major", "minor"]).catch("major"),
  category: z
    .enum(["architecture", "camera", "scale", "perspective", "artifact", "blocking", "lighting", "style", "incomplete", "other"])
    .catch("other"),
  description: z.string(),
});
export type QcIssue = z.infer<typeof qcIssueSchema>;

export const qcReviewSchema = z.object({
  architecturePreserved: z.boolean(),
  cameraPreserved: z.boolean(),
  issues: list(qcIssueSchema, 20),
  realism: clamped(0, 10),
  styleMatch: clamped(0, 10),
  score: clamped(0, 100),
  summary: z.string().catch(""),
});
export type QcReview = z.infer<typeof qcReviewSchema>;

export const qcReviewJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["architecturePreserved", "cameraPreserved", "issues", "realism", "styleMatch", "score", "summary"],
  properties: {
    architecturePreserved: {
      type: "boolean",
      description: "True only if every window, door, wall, ceiling, floor surface and fixed fixture is unchanged.",
    },
    cameraPreserved: { type: "boolean", description: "True if framing, angle and perspective are unchanged." },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severity", "category", "description"],
        properties: {
          severity: { type: "string", enum: ["critical", "major", "minor"] },
          category: {
            type: "string",
            enum: ["architecture", "camera", "scale", "perspective", "artifact", "blocking", "lighting", "style", "incomplete", "other"],
          },
          description: { type: "string", description: "Specific and actionable, including where in the image." },
        },
      },
    },
    realism: { type: "number", description: "0-10: would a buyer believe this is a real photograph?" },
    styleMatch: { type: "number", description: "0-10: how well the furnishing matches the requested style." },
    score: { type: "number", description: "0-100 overall listing-readiness score." },
    summary: { type: "string", description: "One or two sentences." },
  },
} as const;

/* ------------------------------------------------------------------ */
/* Attempt log stored on the staging row                               */
/* ------------------------------------------------------------------ */

export interface StagingAttempt {
  step: "declutter" | "stage";
  n: number;
  key: string;
  passed: boolean;
  score: number;
  summary: string;
  issues: QcIssue[];
  durationMs: number;
  at: string;
}
