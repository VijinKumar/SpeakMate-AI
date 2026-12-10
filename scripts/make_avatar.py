#!/usr/bin/env python3
"""Build the app avatar from a static scanned-character GLB.

The source model (grab3d "woman", CC0) is one rigless mesh. This tool
  1. keeps only head + shoulders (smaller download),
  2. recompresses the textures,
  3. adds sparse morph targets (jawOpen, mouthWide, mouthPucker) so the
     browser can lip-sync it with normal glTF morph-target weights.

Usage: python scripts/make_avatar.py SOURCE.glb [public/models/sophia.glb]
Needs: numpy, Pillow
"""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

KEEP_Y, KEEP_X = 1.28, 0.26          # crop box (metres, model space)
YM, HY, HZ = 1.478, 1.505, 0.03      # mouth line height, jaw hinge (y, z)
JAW_ANGLE = 0.30                     # radians at jawOpen = 1
COMP = {5126: "<f4", 5123: "<u2", 5125: "<u4", 5121: "u1", 5120: "i1"}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def ss(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def read_glb(path):
    d = Path(path).read_bytes()
    assert d[:4] == b"glTF", "not a GLB file"
    jl = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack("<I", d[off:off + 4])[0]
    return j, d[off + 8:off + 8 + bl]


def accessor(j, b, i):
    a = j["accessors"][i]
    bv = j["bufferViews"][a["bufferView"]]
    n, dt = NCOMP[a["type"]], np.dtype(COMP[a["componentType"]])
    size = n * dt.itemsize
    stride = bv.get("byteStride") or size
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = np.frombuffer(b, np.uint8, count=stride * (a["count"] - 1) + size, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, (a["count"], size), (stride, 1))
    return np.ascontiguousarray(rows).view(dt).reshape(a["count"], n)


def jpeg(img, max_side, quality):
    if max(img.size) > max_side:
        s = max_side / max(img.size)
        img = img.resize((int(img.size[0] * s), int(img.size[1] * s)), Image.LANCZOS)
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def morph_deltas(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    region = (np.abs(x) < 0.085) & (y > 1.42) & (y < 1.52) & (z > 0.04)
    jaw_w = (ss(YM + 0.004, YM - 0.010, y) * (1 - ss(0.04, 0.085, np.abs(x)))
             * ss(0.05, 0.075, z) * ss(1.425, 1.447, y) * region)
    th = JAW_ANGLE
    dy, dz = y - HY, z - HZ
    jaw = np.zeros_like(P)
    jaw[:, 1] = jaw_w * (HY + dy * np.cos(th) - dz * np.sin(th) - y)
    jaw[:, 2] = jaw_w * (HZ + dy * np.sin(th) + dz * np.cos(th) - z)
    wm = (1 - ss(0, 0.05, np.hypot(x, (y - YM) * 1.5))) * ss(0.06, 0.09, z) * region
    wide = np.zeros_like(P)
    wide[:, 0] = x * 0.22 * wm
    wide[:, 1] = 0.003 * wm * np.clip(np.abs(x) / 0.03, 0, 1)
    pucker = np.zeros_like(P)
    pucker[:, 0] = -x * 0.30 * wm
    pucker[:, 2] = 0.004 * wm
    return {"jawOpen": jaw, "mouthWide": wide, "mouthPucker": pucker}


def main(src, out):
    j, b = read_glb(src)
    prim = j["meshes"][0]["primitives"][0]
    P = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float32)
    N = accessor(j, b, prim["attributes"]["NORMAL"]).astype(np.float32)
    UV = accessor(j, b, prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
    I = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)

    keep = (P[:, 1] > KEEP_Y) & (np.abs(P[:, 0]) < KEEP_X)
    T = I[keep[I].all(1)]
    used = np.unique(T)
    remap = np.full(len(P), -1, np.int64)
    remap[used] = np.arange(len(used))
    T = remap[T].astype(np.uint32)
    P, N, UV = P[used], N[used], UV[used]

    mat = j["materials"][prim["material"]]
    pbr = mat["pbrMetallicRoughness"]

    def image_bytes(tex_info):
        src_i = j["textures"][tex_info["index"]]["source"]
        bv = j["bufferViews"][j["images"][src_i]["bufferView"]]
        o = bv.get("byteOffset", 0)
        return Image.open(io.BytesIO(b[o:o + bv["byteLength"]]))

    images = [jpeg(image_bytes(pbr["baseColorTexture"]), 4096, 86),
              jpeg(image_bytes(mat["normalTexture"]), 2048, 84),
              jpeg(image_bytes(pbr["metallicRoughnessTexture"]), 1024, 80)]

    deltas = morph_deltas(P)
    blob, views = bytearray(), []

    def add(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if target:
            v["target"] = target
        views.append(v)
        blob.extend(data)
        return len(views) - 1

    accs = [
        {"bufferView": add(P.tobytes(), 34962), "componentType": 5126, "count": len(P),
         "type": "VEC3", "min": P.min(0).tolist(), "max": P.max(0).tolist()},
        {"bufferView": add(N.tobytes(), 34962), "componentType": 5126, "count": len(P), "type": "VEC3"},
        {"bufferView": add(UV.tobytes(), 34962), "componentType": 5126, "count": len(P), "type": "VEC2"},
        {"bufferView": add(T.tobytes(), 34963), "componentType": 5125, "count": int(T.size), "type": "SCALAR"},
    ]
    targets, names = [], []
    for name, d in deltas.items():
        nz = np.flatnonzero(np.abs(d).max(1) > 1e-7).astype(np.uint32)
        accs.append({"componentType": 5126, "count": len(P), "type": "VEC3",
                     "min": d.min(0).tolist(), "max": d.max(0).tolist(),
                     "sparse": {"count": int(len(nz)),
                                "indices": {"bufferView": add(nz.tobytes()), "componentType": 5125},
                                "values": {"bufferView": add(d[nz].astype(np.float32).tobytes())}}})
        targets.append({"POSITION": len(accs) - 1})
        names.append(name)
    img_views = [add(x) for x in images]

    gltf = {
        "asset": {"version": "2.0", "generator": "SpeakMate make_avatar.py",
                  "copyright": "Source model CC0-1.0 (grab3d.com)"},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": "Sophia", "mesh": 0}],
        "meshes": [{"name": "Sophia", "weights": [0.0] * len(names),
                    "extras": {"targetNames": names},
                    "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                                    "indices": 3, "material": 0, "targets": targets}]}],
        "materials": [{"name": "Sophia", "doubleSided": True,
                       "pbrMetallicRoughness": {"baseColorTexture": {"index": 0},
                                                "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}}],
        "textures": [{"source": i} for i in range(3)],
        "images": [{"bufferView": v, "mimeType": "image/jpeg"} for v in img_views],
        "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    blob += b"\0" * ((4 - len(blob) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    with open(out, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    print(f"{out}: {total/1e6:.1f} MB, {len(P)} vertices, {len(T)} triangles, morphs {names}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "public/models/sophia.glb")
