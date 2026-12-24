// A pose's 3D model (characters.ts CharacterPose.model): one binary glTF file (.glb) that stands on
// the character's token in the 3D view instead of their picture (client/room/view3dFigureModel.ts).
// Held to a budget, so the 3D view stays quick on an old iPad or a TV and a model costs nothing to
// keep: at most MODEL_MAX_BYTES, MODEL_MAX_TRIANGLES triangles, one picture (texture) for the whole
// model of at most MODEL_MAX_TEXTURE pixels a side, or none (each part's own colour), so the 3D view
// draws it in one go. glTF is in metres: it stands as tall as it says (a person about 1.8 m).
//
// The page checks a file before it sends it, to say at once what's wrong with it; the Worker checks
// it again before it keeps it (worker/index.ts), so nothing over the budget is ever stored.

import { imageSize } from "./imageSize";

/** The biggest model file kept: 2 MB. */
export const MODEL_MAX_BYTES = 2 * 1024 * 1024;
/** The most triangles in a model, all its parts together. */
export const MODEL_MAX_TRIANGLES = 10_000;
/** The widest or tallest a model's picture (texture) can be, in pixels. */
export const MODEL_MAX_TEXTURE = 1024;
/** How tall a model can stand, in metres: below or above is a model made at the wrong size (centimetres, say). */
export const MODEL_MIN_HEIGHT = 0.1;
export const MODEL_MAX_HEIGHT = 20;

/** What a model that's within the budget is like. */
export interface ModelInfo {
  triangles: number;
  /** From its lowest point to its highest, in metres, as it stands. */
  height: number;
  /** Whether it has a picture (texture); without one, each part is its own colour. */
  textured: boolean;
}

/** The parts of a glTF file this reads. */
interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface GltfPrimitive {
  attributes?: Record<string, number>;
  indices?: number;
  mode?: number;
  material?: number;
}
interface GltfDoc {
  asset?: { version?: string };
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives?: GltfPrimitive[] }[];
  accessors?: { count?: number; min?: number[]; max?: number[] }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index?: number } } }[];
  textures?: { source?: number }[];
  images?: { uri?: string; bufferView?: number }[];
  bufferViews?: { buffer?: number; byteOffset?: number; byteLength?: number }[];
  buffers?: { uri?: string }[];
  extensionsRequired?: string[];
}

const MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"
const BIN_CHUNK = 0x004e4942; // "BIN\0"

/** Extensions a model can't need: they'd want a decoder the 3D view doesn't load. */
const EXTENSION_NAMES: Record<string, string> = {
  KHR_draco_mesh_compression: "Draco compression",
  EXT_meshopt_compression: "meshopt compression",
  KHR_texture_basisu: "Basis textures",
  KHR_mesh_quantization: "quantized meshes",
};

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** A 4 by 4 matrix, as glTF keeps them: column by column. */
type Mat = number[];
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a: Mat, b: Mat): Mat {
  const out = new Array<number>(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  return out;
}

/** A node's own placing: its matrix, or its translation, rotation (a quaternion) and scale. */
function placing(n: GltfNode): Mat {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.map(Number);
  const [tx, ty, tz] = n.translation?.length === 3 ? n.translation : [0, 0, 0];
  const [x, y, z, w] = n.rotation?.length === 4 ? n.rotation : [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale?.length === 3 ? n.scale : [1, 1, 1];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/** The model inside a .glb file's bytes, or why it can't be one of a pose's models. */
export function checkModel(bytes: Uint8Array): ModelInfo | { refusal: string } {
  try {
    return inspectModel(bytes);
  } catch {
    // Its lists weren't lists, or something else inside wasn't what a glTF has there.
    return { refusal: "That model's file is damaged or cut short: save it again as .glb." };
  }
}

function inspectModel(bytes: Uint8Array): ModelInfo | { refusal: string } {
  const not = { refusal: "That isn't a 3D model Table can open: it takes one .glb file (binary glTF 2.0)." };
  if (bytes.byteLength > MODEL_MAX_BYTES) {
    return { refusal: `That model is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB: a model can be 2 MB at most. Make it simpler, or its texture smaller.` };
  }
  if (bytes.byteLength < 20) return not;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC) return not;
  if (view.getUint32(4, true) !== 2) return { refusal: "That model is an old kind of glTF (version 1): save it as glTF 2.0 (.glb)." };
  const damaged = { refusal: "That model's file is damaged or cut short: save it again as .glb." };
  if (view.getUint32(8, true) !== bytes.byteLength) return damaged;
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== JSON_CHUNK || 20 + jsonLength > bytes.byteLength) return damaged;
  let doc: GltfDoc;
  try {
    doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as GltfDoc;
  } catch {
    return damaged;
  }
  if (!doc || typeof doc !== "object" || !String(doc.asset?.version ?? "").startsWith("2")) return not;
  // Its binary part, where the mesh and pictures are, when it has one.
  let bin: Uint8Array | null = null;
  const binAt = 20 + jsonLength;
  if (binAt + 8 <= bytes.byteLength) {
    const binLength = view.getUint32(binAt, true);
    if (view.getUint32(binAt + 4, true) !== BIN_CHUNK || binAt + 8 + binLength > bytes.byteLength) return damaged;
    bin = bytes.subarray(binAt + 8, binAt + 8 + binLength);
  }

  const needs = (doc.extensionsRequired ?? []).filter((e) => typeof e === "string");
  if (needs.length) {
    const what = EXTENSION_NAMES[needs[0]] ?? needs[0];
    return { refusal: `That model needs ${what}, which the 3D view doesn't open: save it again without compression.` };
  }
  if ((doc.buffers ?? []).some((b) => b.uri !== undefined) || (doc.images ?? []).some((i) => i.uri !== undefined)) {
    return { refusal: "That model points to other files beside it: save it as one .glb file, with its texture inside." };
  }
  const accessors = doc.accessors ?? [];
  const meshes = doc.meshes ?? [];
  const nodes = doc.nodes ?? [];

  // Its pictures: each within the size.
  for (const image of doc.images ?? []) {
    const bv = image.bufferView !== undefined ? doc.bufferViews?.[image.bufferView] : undefined;
    if (!bv || !bin || (bv.buffer ?? 0) !== 0) return damaged;
    const start = bv.byteOffset ?? 0;
    const size = imageSize(bin.subarray(start, start + (bv.byteLength ?? 0)));
    if (!size) return { refusal: "That model's texture isn't a PNG or JPEG picture: save it again with one." };
    if (size.width > MODEL_MAX_TEXTURE || size.height > MODEL_MAX_TEXTURE) {
      return { refusal: `That model's texture is ${size.width} × ${size.height} pixels: the most is ${MODEL_MAX_TEXTURE} × ${MODEL_MAX_TEXTURE}. Make it smaller.` };
    }
  }

  // Each part as it stands in the scene: its triangles, its picture, how high and low it reaches.
  let triangles = 0;
  let low = Infinity, high = -Infinity;
  const pictures = new Set<number>();
  let plain = 0;
  let notTriangles = false;
  const seen = new Set<number>();
  const visit = (index: number, parent: Mat, depth: number): boolean => {
    const node = nodes[index];
    if (!node || seen.has(index) || depth > 64) return false;
    seen.add(index);
    const at = multiply(parent, placing(node));
    const mesh = node.mesh !== undefined ? meshes[node.mesh] : undefined;
    if (node.mesh !== undefined && !mesh) return false;
    for (const p of mesh?.primitives ?? []) {
      if ((p.mode ?? 4) !== 4) {
        notTriangles = true;
        continue;
      }
      const position = p.attributes?.POSITION !== undefined ? accessors[p.attributes.POSITION] : undefined;
      if (!position || position.min?.length !== 3 || position.max?.length !== 3) return false;
      const listed = p.indices !== undefined ? accessors[p.indices] : position;
      if (!listed || typeof listed.count !== "number") return false;
      triangles += Math.floor(listed.count / 3);
      const [x0, y0, z0] = position.min, [x1, y1, z1] = position.max;
      for (const x of [x0, x1])
        for (const y of [y0, y1])
          for (const z of [z0, z1]) {
            const h = at[1] * x + at[5] * y + at[9] * z + at[13];
            low = Math.min(low, h);
            high = Math.max(high, h);
          }
      const texture = p.material !== undefined ? doc.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture?.index : undefined;
      const source = texture !== undefined ? doc.textures?.[texture]?.source : undefined;
      if (source !== undefined) pictures.add(source);
      else plain++;
    }
    for (const child of node.children ?? []) if (!visit(child, at, depth + 1)) return false;
    return true;
  };
  const childOf = new Set(nodes.flatMap((n) => n.children ?? []));
  const roots = doc.scenes?.[doc.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !childOf.has(i));
  for (const r of roots) if (!visit(r, IDENTITY, 0)) return damaged;

  if (triangles === 0) return { refusal: notTriangles ? "That model is made of lines or points, not a surface: Table shows triangle meshes." : "There's no model in that file." };
  if (triangles > MODEL_MAX_TRIANGLES) {
    return { refusal: `That model has ${thousands(triangles)} triangles: the most is ${thousands(MODEL_MAX_TRIANGLES)}, so it stays quick on every device. Simplify it (decimate) first.` };
  }
  if (pictures.size > 1 || (pictures.size === 1 && plain > 0)) {
    return { refusal: "That model's parts use different textures: give the whole model one texture (or none), so it's drawn in one go." };
  }
  const height = high - low;
  if (!Number.isFinite(height) || height < MODEL_MIN_HEIGHT || height > MODEL_MAX_HEIGHT) {
    const told = Number.isFinite(height) ? `${height < 1 ? height.toFixed(3) : height.toFixed(1)} m` : "no height";
    return { refusal: `That model stands ${told} tall: Table reads models in metres (a person is about 1.8). Scale it to its real size first.` };
  }
  return { triangles, height, textured: pictures.size === 1 };
}
