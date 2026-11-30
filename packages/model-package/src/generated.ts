// 생성된 파일 — `pnpm model-schema:sync`로 다시 만든다. 원본: litor/crates/litor_pack/src/format.rs

export type BalanceGrade = "stable" | "marginal" | "unstable";
export type LoadGrade = "low" | "moderate" | "high";

/**
 * ANALYZE of the rest pose. Every number is a simulation estimate (v0.2
 * §21.3) and LEFA says so wherever it shows one.
 */
export interface AnalysisFile {
  /**
   * Absent when there is no honest verdict: nothing touches the ground,
   * or the model is mostly imported free placements whose support cannot
   * be worked out yet. Weight and centre of mass still hold then.
   */
  balance?: Balance | null;
  /**
   * @minItems 3
   * @maxItems 3
   */
  center_of_mass: [number, number, number];
  /**
   * Always true. In the file so that no reader can miss it.
   */
  estimate: boolean;
  joint_loads?: JointLoad[];
  /**
   * Parts the catalog had no weight for; the totals leave them out.
   */
  unweighed?: string[];
  /**
   * How much of each instance can be seen from outside the model, in the
   * rest pose. Absent in packages written before it was measured, and
   * when no instance has geometry to measure.
   */
  visibility?: Visibility | null;
  weight_g: number;
}
/**
 * Signed margin in millimetres, never a percentage (v0.2 §21.1).
 */
export interface Balance {
  grade: BalanceGrade;
  /**
   * How far inside the support polygon the centre of mass sits; negative
   * is outside.
   */
  margin_mm: number;
}
export interface JointLoad {
  key: string;
  load: LoadGrade;
  torque_nm: number;
}
/**
 * Which parts can be seen from outside the finished model — so a part
 * nobody can see may be bought in any colour.
 *
 * A **sampling estimate**, like the rest of this file. Rays are cast at the
 * model's actual triangles (the geometry `model.glb` draws, as placed) from
 * `directions` directions spread evenly over the sphere, as a grid of
 * parallel rays `ray_spacing_mm` apart covering the whole model. The first
 * opaque surface a ray meets marks its instance as seen from that
 * direction; a transparent instance (a colour with alpha below 1) is marked
 * seen and the ray carries on through it, so what is behind a window counts
 * as seen. A face narrower than the spacing, or a gap narrower than it, can
 * be missed, so `0` means hidden from every sampled direction rather than
 * proven hidden. Rest pose only: a part that comes into view when the model
 * is posed is not caught.
 */
export interface Visibility {
  /**
   * How many directions were sampled (64 for `rays-v1`).
   */
  directions: number;
  /**
   * Stable id (the `id` of an instance in `parts.json`) → the share of the
   * sampled directions from which some of the instance is seen, `0` to
   * `1`. `0` is hidden: no ray from any direction reached it. Every
   * instance with geometry is listed, the hidden ones included; an
   * instance that is not listed was not measured (its part has no
   * geometry in the library) and must be treated as unknown, not hidden.
   */
  instances: {
    /**
     * This interface was referenced by `undefined`'s JSON-Schema definition
     * via the `patternProperty` "^[0-9]{1,20}$".
     */
    [k: string]: number;
  };
  /**
   * How the numbers were made. `"rays-v1"` is the method described above;
   * a reader that does not know the method should not trust the numbers.
   */
  method: string;
  /**
   * The distance between neighbouring parallel rays, millimetres: 1.6 for
   * models up to about 820 mm across, coarser for larger ones, so a model
   * is never crossed by more than 512 rays per direction.
   */
  ray_spacing_mm: number;
}

/**
 * A stable instance id: Litor's `PartInstanceId`, as a decimal string.
 */
export type StableId = string;
export type ConnectionKind = "stud" | "pin" | "axle" | "hinge" | "ball" | "clip" | "other";

export interface ConnectionsFile {
  edges: Edge[];
}
export interface Edge {
  a: StableId;
  b: StableId;
  kind: ConnectionKind;
}

export type Units = "mm";
export type Up = "+y";
/**
 * A stable instance id: Litor's `PartInstanceId`, as a decimal string.
 */
export interface Manifest {
  capabilities: Capabilities;
  counts: Counts;
  /**
   * Every other file in the package with its hash.
   */
  files: FileEntry[];
  generator: Generator;
  /**
   * Where the instance ids came from. `file_order` means the source had no
   * stable ids (a plain LDraw file) and ids were handed out in file order,
   * so a re-upload of an edited file cannot be matched id for id.
   */
  id_source: "litor" | "file_order";
  model: ModelInfo;
  /**
   * Always [`SCHEMA_VERSION`] for packages this crate writes.
   */
  schema_version: string;
  /**
   * The bricks the conversion could not match, by id and by part. Written
   * by every package from this version on; a package without it is from
   * before, and a reader must say the count is not known rather than
   * assume there were none.
   */
  unmatched?: Unmatched | null;
}
/**
 * What the conversion made possible. LEFA shows or hides features by
 * these, not by guessing from which files are present.
 */
export interface Capabilities {
  analysis: boolean;
  connections: boolean;
  /**
   * Every instance in `parts.json` matches one instance in `model.glb`.
   */
  part_selection: boolean;
  poses: boolean;
  shots: boolean;
  steps: boolean;
  view_3d: boolean;
}
export interface Counts {
  instances: number;
  triangles: number;
  unique_parts: number;
}
export interface FileEntry {
  bytes: number;
  path: string;
  sha256: string;
}
export interface Generator {
  name: string;
  version: string;
}
export interface ModelInfo {
  bounds: Bounds;
  name: string;
  /**
   * sha256 of the source file, lowercase hex.
   */
  source_hash: string;
  /**
   * The file name the model was built from, e.g. `elephant_v3.io`.
   */
  source_name: string;
  units: Units;
  up: Up;
}
/**
 * Axis-aligned bounds of the whole model in its rest pose.
 */
export interface Bounds {
  /**
   * @minItems 3
   * @maxItems 3
   */
  max: [number, number, number];
  /**
   * @minItems 3
   * @maxItems 3
   */
  min: [number, number, number];
}
/**
 * What the conversion could not match.
 */
export interface Unmatched {
  /**
   * Parts in the source file that neither the library nor the file itself
   * knows, left out of the model altogether, by designation as written.
   */
  skipped: SkippedPart[];
  /**
   * Instances in `parts.json` whose part has no geometry in the library:
   * listed, counted and in the steps, but not drawn in `model.glb`, so
   * they cannot be clicked or pinned. Empty exactly when
   * [`Capabilities::part_selection`] is true.
   */
  undrawn: StableId[];
}
export interface SkippedPart {
  /**
   * How many copies of it the file placed.
   */
  count: number;
  /**
   * The part as the source file names it, e.g. `"3001"` or `"x1234.dat"`.
   */
  designation: string;
}

/**
 * A stable instance id: Litor's `PartInstanceId`, as a decimal string.
 */
export interface PartsFile {
  colors: ColorDef[];
  /**
   * Every placed part. The index in this list is the `_INDEX` attribute.
   */
  instances: Instance[];
  /**
   * Part kinds used by the model, in mesh order.
   */
  parts: PartDef[];
  steps?: Step[];
  submodels?: Submodel[];
}
export interface ColorDef {
  alpha?: number | null;
  /**
   * LDraw colour code.
   */
  code: number;
  name: string;
  /**
   * sRGB, `#rrggbb`.
   */
  rgb: string;
}
export interface Instance {
  /**
   * LDraw colour code; see [`PartsFile::colors`].
   */
  color: number;
  id: StableId;
  /**
   * Index into [`PartsFile::parts`].
   */
  part: number;
  step?: number | null;
  submodel?: number | null;
  /**
   * Column-major 4x4, model space, millimetres. Rest pose. The same
   * matrix the glb instance carries, here so a server can place a pin
   * without parsing geometry.
   *
   * @minItems 16
   * @maxItems 16
   */
  transform: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number
  ];
}
export interface PartDef {
  category?: string;
  /**
   * Catalog designation, e.g. `"3001"` — what a BOM and a shop know.
   */
  designation: string;
  name: string;
  /**
   * Grams, when the catalog knows it or the builder set it.
   */
  weight_g?: number | null;
}
export interface Step {
  id: number;
  /**
   * Position in build order, from 1.
   */
  index: number;
}
export interface Submodel {
  id: number;
  name: string;
}

export interface PosesFile {
  /**
   * The pose a viewer opens in, when not the rest pose.
   */
  default?: string | null;
  poses: Pose[];
}
export interface Pose {
  /**
   * The balance of the model in this pose, when Litor analysed it.
   */
  analysis?: Balance | null;
  /**
   * Stable within the project: a slug of the name at first save.
   */
  id: string;
  /**
   * Joint key → `[turn, lift, roll]` in radians. Joints not listed are at
   * rest.
   */
  joints: {
    /**
     * @minItems 3
     * @maxItems 3
     */
    [k: string]: [number, number, number];
  };
  name: string;
  note?: string;
}
/**
 * Signed margin in millimetres, never a percentage (v0.2 §21.1).
 */
export interface RevisionFile {
  added: StableId[];
  moved: StableId[];
  note?: string;
  /**
   * `source_hash` of the version this one replaces. `None` for the first.
   */
  parent_hash?: string | null;
  recolored: StableId[];
  removed: StableId[];
  /**
   * Same id, different part: a pin there needs review too.
   */
  replaced: StableId[];
}

/**
 * A stable instance id: Litor's `PartInstanceId`, as a decimal string.
 */
export type JointKind = "hinge" | "click_hinge" | "ball" | "axle" | "turntable" | "clip";

export interface RigFile {
  joints: Joint[];
  /**
   * The segment a builder named as the one that holds still, or the first
   * root. A model is a forest until every part is joined to every other:
   * any segment that is no joint's `child` is a root too and stays put.
   */
  root: number;
  /**
   * Groups of instances that move as one. Every instance is in exactly
   * one segment; the root segment does not move.
   */
  segments: Segment[];
}
export interface Joint {
  a: StableId;
  /**
   * The three rotation axes of `[turn, lift, roll]`, unit vectors in model
   * space. A hinge uses only the first; a ball uses all three.
   *
   * Posing walks the segments parent before child. A joint's pivot and
   * axes are first carried by its parent's accumulated transform `P`, then
   * the child segment turns about that pivot by
   * `R(axes[0], a[0]) · R(axes[1], a[1]) · R(axes[2], a[2])` — the
   * rotations applied right to left, so roll about the stalk first. The
   * child's transform is `T(pivot) · R · T(-pivot) · P`, and every instance
   * in it is drawn at that transform times its rest matrix.
   *
   * @minItems 3
   * @maxItems 3
   */
  axes: [[number, number, number], [number, number, number], [number, number, number]];
  b: StableId;
  child: number;
  /**
   * [`joint_key`] of `a` and `b`.
   */
  key: string;
  kind: JointKind;
  /**
   * Radians, `[min, max]` for each of turn, lift, roll. Outside these the
   * joint does not go — LEFA clamps, it does not warn.
   *
   * @minItems 3
   * @maxItems 3
   */
  limits: [[number, number], [number, number], [number, number]];
  /**
   * The segment nearer the root, and the one the joint turns.
   */
  parent: number;
  /**
   * Rest-pose pivot, model space, millimetres.
   *
   * @minItems 3
   * @maxItems 3
   */
  pivot: [number, number, number];
}
export interface Segment {
  id: number;
  instances: StableId[];
}

/**
 * A stable instance id: Litor's `PartInstanceId`, as a decimal string.
 */
export interface ShotsFile {
  shots: Shot[];
  /**
   * Shot ids in the order of the guided tour. Empty: no tour.
   */
  tour?: string[];
}
export interface Shot {
  camera: Camera;
  /**
   * Instances the shot is about; the viewer may highlight them.
   */
  focus?: StableId[];
  id: string;
  name: string;
  /**
   * What the creator says at this stop of the tour.
   */
  note?: string;
  /**
   * The pose the shot was framed in.
   */
  pose?: string | null;
}
export interface Camera {
  /**
   * Vertical field of view, degrees.
   */
  fov: number;
  /**
   * @minItems 3
   * @maxItems 3
   */
  position: [number, number, number];
  /**
   * @minItems 3
   * @maxItems 3
   */
  target: [number, number, number];
}
