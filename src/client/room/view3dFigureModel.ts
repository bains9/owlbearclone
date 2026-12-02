// A pose's 3D model (shared/glb.ts) as the 3D view stands it on a character's token (view3d.ts
// makeFig): fetched once for each address (it names the model's version, and the Worker lets a page
// keep it for good), checked against the budget again, and its parts made into one mesh, each part's
// colour on its corners and the model's one picture (texture) over them, so the 3D view draws it in
// one go, as the budget has it. The loader (three's GLTFLoader) is fetched only when a model is first
// shown, so a table with none never downloads it.
//
// In metres, as glTF is, its lowest point at 0 (its feet on the stand); where it stands on the token
// is its own origin, as a model made for a token has it (the pack's: the rapier reaches forward of
// it), unless that's well off the model, when it stands on its middle instead.

import { BufferAttribute, BufferGeometry, Color, LinearEncoding, Matrix3, Vector3, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture } from "three";
import { checkModel } from "../../shared/glb";

/** A model ready to stand: one mesh's shape (shared by every token standing as it), and its picture. */
export interface FigureModel {
  geometry: BufferGeometry;
  /** Its picture (texture), or null when each part is only its colour. */
  map: Texture | null;
  /** Cut-out edges (leaves, a cloak's tatters): drawn where the picture is half see-through or more. */
  alphaTest: number;
}

/** How far the model's origin may be from the model itself, in metres, before it stands on its middle instead. */
const ORIGIN_SLACK = 0.5;

/** Fetches a pose's model and makes it ready to stand; throws (the picture stays) when it can't. */
export async function loadFigureModel(url: string): Promise<FigureModel> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`The model couldn't be fetched (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // The Worker kept it only within the budget; checked again so a device never builds one that isn't.
  const info = checkModel(bytes);
  if ("refusal" in info) throw new Error(info.refusal);
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
  return mergeModel(gltf.scene);
}

/** Lets go of a model's shape and picture (the 3D view's, when it's done with it). */
export function disposeFigureModel(m: FigureModel): void {
  m.geometry.dispose();
  m.map?.dispose();
}

/** A part's material, as the parts of a glTF scene have them. */
type Part = Material & { color?: Color; map?: Texture | null; alphaTest?: number; transparent?: boolean };

/**
 * A model's parts as one mesh: each part placed where it stands in the scene (a skinned one in the
 * pose its skeleton holds), with its material's colour on its corners (times its own corner colours,
 * when it has them) and the one picture's coordinates, when it has a picture.
 */
export function mergeModel(root: Object3D): FigureModel {
  root.updateMatrixWorld(true);
  const parts: { mesh: Mesh; material: Part; pos: BufferAttribute }[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    const pos = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
    if (!pos) return;
    const own = mesh.material as Material | Material[];
    const material = (Array.isArray(own) ? own[0] : own) as Part;
    parts.push({ mesh, material, pos });
  });
  const map = parts.find((p) => p.material.map)?.material.map ?? null;
  // Its picture's colours as they are, as the cards' pictures are drawn (the 3D view converts none).
  if (map) map.encoding = LinearEncoding;
  const cutOut = parts.some((p) => (p.material.alphaTest ?? 0) > 0 || p.material.transparent);
  let vertices = 0;
  let corners = 0;
  for (const { mesh, pos } of parts) {
    vertices += pos.count;
    corners += mesh.geometry.index ? mesh.geometry.index.count : pos.count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const uv = map ? new Float32Array(vertices * 2) : null;
  const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const needNormals: [number, number][] = [];
  const v = new Vector3();
  const n = new Vector3();
  const tint = new Color();
  const own = new Color();
  const normalMatrix = new Matrix3();
  let at = 0;
  let ix = 0;
  for (const { mesh, material, pos } of parts) {
    const g = mesh.geometry;
    const nor = g.attributes.normal;
    const col = g.attributes.color;
    const tex = g.attributes.uv;
    const skinned = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh) : null;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    const base = material.color ?? new Color(0xffffff);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (skinned) skinned.boneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      position.set([v.x, v.y, v.z], (at + i) * 3);
      if (nor && !skinned) {
        n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
        normal.set([n.x, n.y, n.z], (at + i) * 3);
      }
      tint.copy(base);
      if (col) tint.multiply(own.setRGB(col.getX(i), col.getY(i), col.getZ(i)));
      // glTF's colours are linear; the 3D view shows colours as they are (its cards' pictures too).
      tint.convertLinearToSRGB();
      color.set([tint.r, tint.g, tint.b], (at + i) * 3);
      if (uv && tex) uv.set([tex.getX(i), tex.getY(i)], (at + i) * 2);
    }
    // Its corners (a part without a list of them goes corner by corner).
    const from = ix;
    if (g.index) for (let k = 0; k < g.index.count; k++) index[ix++] = at + g.index.getX(k);
    else for (let k = 0; k < pos.count; k++) index[ix++] = at + k;
    if (!nor || skinned) needNormals.push([from, ix]);
    at += pos.count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("color", new BufferAttribute(color, 3));
  if (uv) geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  // Parts that came without their own (or were bent by a skeleton): normals from their faces.
  if (needNormals.length) fillNormals(position, normal, index, needNormals);

  // Its feet on the stand, standing on its own origin (unless that's well off it).
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const off = (lo: number, hi: number) => 0 < lo - ORIGIN_SLACK || 0 > hi + ORIGIN_SLACK;
  const dx = off(box.min.x, box.max.x) ? -(box.min.x + box.max.x) / 2 : 0;
  const dz = off(box.min.z, box.max.z) ? -(box.min.z + box.max.z) / 2 : 0;
  geometry.translate(dx, -box.min.y, dz);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Everything else the file had is let go: only the merged shape and its picture are kept.
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const own = mesh.material as Material | Material[];
    for (const m of Array.isArray(own) ? own : [own]) {
      const textured = m as Part & Record<string, unknown>;
      for (const key of Object.keys(textured)) {
        const t = textured[key] as Texture | null | undefined;
        if (t && (t as Texture).isTexture && t !== map) t.dispose();
      }
      m.dispose();
    }
  });
  return { geometry, map, alphaTest: cutOut ? 0.5 : 0 };
}

/** Each corner's normal, from the faces round it, for the corners listed in `ranges` of `index`. */
function fillNormals(position: Float32Array, normal: Float32Array, index: Uint16Array | Uint32Array, ranges: [number, number][]): void {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3();
  const touched = new Set<number>();
  for (const [from, to] of ranges) {
    for (let k = from; k + 2 < to; k += 3) {
      const i = index[k], j = index[k + 1], l = index[k + 2];
      a.fromArray(position, i * 3);
      b.fromArray(position, j * 3);
      c.fromArray(position, l * 3);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      ab.cross(ac);
      for (const p of [i, j, l]) {
        if (!touched.has(p)) {
          touched.add(p);
          normal.set([0, 0, 0], p * 3);
        }
        normal[p * 3] += ab.x;
        normal[p * 3 + 1] += ab.y;
        normal[p * 3 + 2] += ab.z;
      }
    }
  }
  for (const p of touched) {
    a.fromArray(normal, p * 3).normalize();
    normal.set([a.x, a.y, a.z], p * 3);
  }
}
