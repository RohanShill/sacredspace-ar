"""
Generates high-craft binary glTF 2.0 (.glb) assets for SacredSpace AR's 108-bead Tulsi Japa Mala:
1. tulsi_bead.glb   - Lathe-turned Tulsi wood bead with bore collars + embedded 256x256 wood-grain PNG texture
2. active_bead.glb  - Luminous golden active bead with carved collars + subtle emissive aura
3. sumeru.glb       - Enlarged Sumeru bead, multi-tier brass lotus cap, and 18-strand fanned silk tassel
4. mala_cord.glb    - Continuous closed teardrop braided cord connecting all 108 beads & Sumeru

Outputs directly to both:
- public/models/
- android/app/src/main/assets/models/
"""

import json
import math
import os
import random
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIRS = [
    os.path.join(ROOT, "public", "models"),
    os.path.join(ROOT, "android", "app", "src", "main", "assets", "models"),
]


def make_png_rgba(width, height, pixel_fn):
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter type 0
        for x in range(width):
            r, g, b, a = pixel_fn(x, y, width, height)
            raw.extend((r & 255, g & 255, b & 255, a & 255))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def generate_tulsi_wood_png(size=256):
    rng = random.Random(108)
    # Precompute smooth harmonic grain bands
    bands = [(rng.uniform(4.0, 18.0), rng.uniform(0.0, math.tau), rng.uniform(0.4, 1.0)) for _ in range(10)]

    def px(x, y, w, h):
        u = x / w
        v = y / h
        # Longitudinal grain wave along U with slight organic V wobble
        wobble = sum(amp * math.sin(u * math.tau * 2.0 + v * freq + ph) for freq, ph, amp in bands[:4])
        grain = math.sin((u * 26.0 + wobble * 0.45) * math.pi) * 0.5 + 0.5
        fine = math.sin((u * 78.0 + v * 6.0 + wobble) * math.pi) * 0.5 + 0.5
        knot = math.exp(-(((u - 0.35) * 4.5) ** 2 + ((v - 0.52) * 3.5) ** 2)) * 0.35
        knot += math.exp(-(((u - 0.78) * 5.0) ** 2 + ((v - 0.40) * 4.0) ** 2)) * 0.25

        # Subtle darkening near top/bottom bore holes (v near 0 or 1)
        bore_shade = 0.72 + 0.28 * math.sin(v * math.pi)

        mix = max(0.0, min(1.0, grain * 0.55 + fine * 0.25 - knot))
        # Warm honey-Tulsi wood palette
        r = int((112 + mix * 76) * bore_shade)
        g = int((68 + mix * 52) * bore_shade)
        b = int((34 + mix * 28) * bore_shade)
        return (max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)), 255)

    return make_png_rgba(size, size, px)


def build_lathe_mesh(profile_points, radial_segs=24, smooth_normals=True):
    """Revolves a 2D (r, y) profile around the Y axis."""
    positions = []
    normals = []
    uvs = []
    indices = []

    n_prof = len(profile_points)
    # Compute 2D tangent normals along profile
    prof_normals = []
    for i in range(n_prof):
        r0, y0 = profile_points[max(0, i - 1)]
        r1, y1 = profile_points[min(n_prof - 1, i + 1)]
        dr = r1 - r0
        dy = y1 - y0
        # Outward normal perpendicular to (dr, dy)
        nx, ny = dy, -dr
        length = math.hypot(nx, ny) or 1.0
        prof_normals.append((nx / length, ny / length))

    for i in range(n_prof):
        r, y = profile_points[i]
        nr, ny = prof_normals[i]
        v = i / (n_prof - 1)
        for j in range(radial_segs + 1):
            u = j / radial_segs
            theta = u * math.tau
            ct = math.cos(theta)
            st = math.sin(theta)
            positions.extend((r * ct, y, r * st))
            if smooth_normals:
                normals.extend((nr * ct, ny, nr * st))
            else:
                normals.extend((ct, 0.0, st))
            uvs.extend((u, v))

    stride = radial_segs + 1
    for i in range(n_prof - 1):
        for j in range(radial_segs):
            a = i * stride + j
            b = (i + 1) * stride + j
            c = (i + 1) * stride + (j + 1)
            d = i * stride + (j + 1)
            indices.extend((a, b, d, b, c, d))

    return positions, normals, uvs, indices


def build_tube_mesh(points_3d, radius=0.0018, radial_segs=8, closed=True):
    """Builds a smooth closed or open tube along a 3D point ring."""
    n = len(points_3d)
    positions = []
    normals = []
    uvs = []
    indices = []

    ring_count = n + 1 if closed else n
    for i in range(ring_count):
        idx = i % n
        p = points_3d[idx]
        p_prev = points_3d[(idx - 1) % n]
        p_next = points_3d[(idx + 1) % n]
        tx = p_next[0] - p_prev[0]
        ty = p_next[1] - p_prev[1]
        tz = p_next[2] - p_prev[2]
        tlen = math.sqrt(tx * tx + ty * ty + tz * tz) or 1.0
        tx, ty, tz = tx / tlen, ty / tlen, tz / tlen

        # Reference up vector
        up = (0.0, 0.0, 1.0) if abs(tz) < 0.9 else (1.0, 0.0, 0.0)
        # Normal = cross(tangent, up)
        nx = ty * up[2] - tz * up[1]
        ny = tz * up[0] - tx * up[2]
        nz = tx * up[1] - ty * up[0]
        nlen = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        nx, ny, nz = nx / nlen, ny / nlen, nz / nlen
        # Binormal = cross(tangent, normal)
        bx = ty * nz - tz * ny
        by = tz * nx - tx * nz
        bz = tx * ny - ty * nx

        v = i / max(1, ring_count - 1)
        for j in range(radial_segs + 1):
            u = j / radial_segs
            ang = u * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            vx = nx * ca + bx * sa
            vy = ny * ca + by * sa
            vz = nz * ca + bz * sa
            positions.extend((p[0] + radius * vx, p[1] + radius * vy, p[2] + radius * vz))
            normals.extend((vx, vy, vz))
            uvs.extend((u, v))

    stride = radial_segs + 1
    for i in range(ring_count - 1):
        for j in range(radial_segs):
            a = i * stride + j
            b = (i + 1) * stride + j
            c = (i + 1) * stride + (j + 1)
            d = i * stride + (j + 1)
            indices.extend((a, b, d, b, c, d))

    return positions, normals, uvs, indices


def pack_glb(primitives, materials, images_png=None):
    """
    Packs a list of mesh primitives into a valid glTF 2.0 binary (.glb).
    Each primitive: dict(positions, normals, uvs, indices, material_idx, name)
    """
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []

    def append_bytes(data, target=None):
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        bin_buf.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    textures = []
    images = []
    samplers = []
    if images_png:
        samplers.append({"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497})
        for png_bytes in images_png:
            bv_idx = append_bytes(png_bytes)
            img_idx = len(images)
            images.append({"bufferView": bv_idx, "mimeType": "image/png"})
            textures.append({"sampler": 0, "source": img_idx})

    for p_idx, prim in enumerate(primitives):
        pos = prim["positions"]
        nrm = prim["normals"]
        uv = prim["uvs"]
        idx = prim["indices"]

        pos_bytes = struct.pack(f"<{len(pos)}f", *pos)
        nrm_bytes = struct.pack(f"<{len(nrm)}f", *nrm)
        uv_bytes = struct.pack(f"<{len(uv)}f", *uv)
        idx_bytes = struct.pack(f"<{len(idx)}I", *idx)

        bv_pos = append_bytes(pos_bytes, 34962)
        bv_nrm = append_bytes(nrm_bytes, 34962)
        bv_uv = append_bytes(uv_bytes, 34962)
        bv_idx = append_bytes(idx_bytes, 34963)

        xs = pos[0::3]
        ys = pos[1::3]
        zs = pos[2::3]
        count_v = len(pos) // 3

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": count_v,
            "type": "VEC3",
            "min": [min(xs), min(ys), min(zs)],
            "max": [max(xs), max(ys), max(zs)],
        })
        acc_nrm = len(accessors)
        accessors.append({
            "bufferView": bv_nrm,
            "componentType": 5126,
            "count": count_v,
            "type": "VEC3",
        })
        acc_uv = len(accessors)
        accessors.append({
            "bufferView": bv_uv,
            "componentType": 5126,
            "count": count_v,
            "type": "VEC2",
        })
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": 5125,
            "count": len(idx),
            "type": "SCALAR",
        })

        meshes.append({
            "name": prim.get("name", f"mesh_{p_idx}"),
            "primitives": [{
                "attributes": {
                    "POSITION": acc_pos,
                    "NORMAL": acc_nrm,
                    "TEXCOORD_0": acc_uv,
                },
                "indices": acc_idx,
                "material": prim["material_idx"],
            }],
        })
        nodes.append({"name": prim.get("name", f"node_{p_idx}"), "mesh": p_idx})

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "SacredSpace AR Mala Sculptor"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if images:
        gltf["images"] = images
        gltf["textures"] = textures
        gltf["samplers"] = samplers

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    chunk_json = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    chunk_bin = struct.pack("<II", len(bin_buf), 0x004E4942) + bytes(bin_buf)
    return header + chunk_json + chunk_bin


def carved_tulsi_bead_profile(radius=0.0086, height_ratio=0.88):
    """Lathe profile for a handcrafted turned Tulsi bead with subtle bore collars."""
    pts = []
    steps = 18
    for i in range(steps + 1):
        t = i / steps
        ang = t * math.pi  # 0 (bottom) -> pi (top)
        # Oblate spherical turn + subtle carved equatorial ridge & bore lip
        r = math.sin(ang) * radius * (1.0 + 0.045 * math.cos(ang * 4.0))
        if i == 0 or i == steps:
            r = radius * 0.24  # Thread bore lip
        elif i == 1 or i == steps - 1:
            r = radius * 0.42
        y = -math.cos(ang) * radius * height_ratio
        pts.append((r, y))
    return pts


def write_to_all(filename, data):
    for d in OUT_DIRS:
        os.makedirs(d, exist_ok=True)
        path = os.path.join(d, filename)
        with open(path, "wb") as f:
            f.write(data)
        print(f"Wrote {path} ({len(data):,} bytes)")


def main():
    tulsi_png = generate_tulsi_wood_png(256)

    # 1. tulsi_bead.glb
    pos, nrm, uv, idx = build_lathe_mesh(carved_tulsi_bead_profile(0.009, 0.88), radial_segs=22)
    tulsi_mat = {
        "name": "TulsiWood",
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": 0},
            "metallicFactor": 0.04,
            "roughnessFactor": 0.58,
        },
    }
    write_to_all(
        "tulsi_bead.glb",
        pack_glb(
            [{"positions": pos, "normals": nrm, "uvs": uv, "indices": idx, "material_idx": 0, "name": "TulsiBead"}],
            [tulsi_mat],
            [tulsi_png],
        ),
    )

    # 2. active_bead.glb (luminous temple-gold bead + delicate outer halo ring)
    p1, n1, u1, i1 = build_lathe_mesh(carved_tulsi_bead_profile(0.0128, 0.90), radial_segs=24)
    halo_pts = [(math.cos(k / 32 * math.tau) * 0.0175, math.sin(k / 32 * math.tau) * 0.0175, 0.0) for k in range(32)]
    p2, n2, u2, i2 = build_tube_mesh(halo_pts, radius=0.0012, radial_segs=8, closed=True)
    gold_glow_mat = {
        "name": "ActiveGoldBead",
        "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 0.84, 0.32, 1.0],
            "metallicFactor": 0.72,
            "roughnessFactor": 0.20,
        },
        "emissiveFactor": [0.55, 0.36, 0.06],
    }
    halo_mat = {
        "name": "ActiveGoldHalo",
        "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 0.90, 0.48, 1.0],
            "metallicFactor": 0.4,
            "roughnessFactor": 0.2,
        },
        "emissiveFactor": [0.85, 0.62, 0.14],
    }
    write_to_all(
        "active_bead.glb",
        pack_glb(
            [
                {"positions": p1, "normals": n1, "uvs": u1, "indices": i1, "material_idx": 0, "name": "ActiveBead"},
                {"positions": p2, "normals": n2, "uvs": u2, "indices": i2, "material_idx": 1, "name": "ActiveHalo"},
            ],
            [gold_glow_mat, halo_mat],
        ),
    )

    # 3. sumeru.glb (Enlarged carved Sumeru bead + ornate tiered lotus brass cap + 18-strand silk tassel)
    primitives = []
    # 3a. Sumeru bead body
    sp, sn, su, si = build_lathe_mesh(carved_tulsi_bead_profile(0.0155, 0.96), radial_segs=26)
    primitives.append({"positions": sp, "normals": sn, "uvs": su, "indices": si, "material_idx": 0, "name": "SumeruBody"})

    # 3b. Ornate lotus brass cap & ferrule below Sumeru
    cap_profile = [
        (0.009, 0.0175),
        (0.012, 0.0155),
        (0.007, 0.0135),
        (0.000, 0.0185),
    ]
    cp_top, cn_top, cu_top, ci_top = build_lathe_mesh(cap_profile, radial_segs=20)
    primitives.append({"positions": cp_top, "normals": cn_top, "uvs": cu_top, "indices": ci_top, "material_idx": 1, "name": "SumeruTopFinial"})

    collar_profile = [
        (0.0055, -0.029),
        (0.0095, -0.025),
        (0.0085, -0.022),
        (0.0145, -0.018),
        (0.0130, -0.014),
        (0.0080, -0.012),
    ]
    cp_bot, cn_bot, cu_bot, ci_bot = build_lathe_mesh(collar_profile, radial_segs=24)
    primitives.append({"positions": cp_bot, "normals": cn_bot, "uvs": cu_bot, "indices": ci_bot, "material_idx": 1, "name": "SumeruBrassBell"})

    # 3c. 18 flared crimson-saffron silk tassel strands
    strand_count = 18
    for s in range(strand_count):
        ang = (s / strand_count) * math.tau
        ring_r = 0.0028 if s % 3 == 0 else 0.0046
        flare_r = 0.0065 if s % 3 == 0 else 0.0115
        strand_pts = [
            (math.cos(ang) * ring_r, -0.028, math.sin(ang) * ring_r),
            (math.cos(ang) * (ring_r + flare_r * 0.45), -0.048, math.sin(ang) * (ring_r + flare_r * 0.45)),
            (math.cos(ang) * flare_r, -0.072, math.sin(ang) * flare_r),
        ]
        tp, tn, tu, ti = build_tube_mesh(strand_pts, radius=0.00125, radial_segs=6, closed=False)
        primitives.append({"positions": tp, "normals": tn, "uvs": tu, "indices": ti, "material_idx": 2, "name": f"Tassel_{s}"})

    brass_mat = {
        "name": "OrnateBrass",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.92, 0.71, 0.24, 1.0],
            "metallicFactor": 0.88,
            "roughnessFactor": 0.22,
        },
    }
    silk_mat = {
        "name": "SacredCrimsonSilk",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.82, 0.16, 0.20, 1.0],
            "metallicFactor": 0.06,
            "roughnessFactor": 0.62,
        },
    }
    write_to_all("sumeru.glb", pack_glb(primitives, [tulsi_mat, brass_mat, silk_mat], [tulsi_png]))

    # 4. mala_cord.glb (Teardrop braided cord matching the exact 108-bead loop curve)
    cord_pts = []
    segs = 128
    for k in range(segs):
        u = k / segs
        theta = u * math.tau
        x = math.sin(theta) * 0.11 * (0.76 + 0.24 * (1.0 - math.cos(theta)) * 0.5)
        y = math.cos(theta) * 0.142
        z = -math.cos(theta) * 0.022
        cord_pts.append((x, y, z))
    mp, mn, mu, mi = build_tube_mesh(cord_pts, radius=0.0022, radial_segs=8, closed=True)
    cord_mat = {
        "name": "GoldenSilkCord",
        "pbrMetallicRoughness": {
            "baseColorFactor": [0.85, 0.63, 0.24, 1.0],
            "metallicFactor": 0.18,
            "roughnessFactor": 0.55,
        },
    }
    write_to_all(
        "mala_cord.glb",
        pack_glb(
            [{"positions": mp, "normals": mn, "uvs": mu, "indices": mi, "material_idx": 0, "name": "MalaCord"}],
            [cord_mat],
        ),
    )


if __name__ == "__main__":
    main()
