"""Evaluate DubLock on fixed, same-speaker GRID pairs. Run from the repo root."""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import md5, sha256
from io import BytesIO
from itertools import product
import json
from pathlib import Path
import re
import struct
import subprocess
import sys
from urllib.request import Request, urlopen
from zipfile import ZIP_STORED, ZipFile

import numpy as np


CACHE = Path(".local/grid")
REV = "3c2e0462c650cbdb523e1363f0ccbbc4b03e5c95"
SOURCE = f"https://huggingface.co/datasets/MaximilianH/grid-lipread/resolve/{REV}/landmarks"
BLOCKS = list(product(("bin", "lay", "place", "set"), ("blue", "green", "red", "white")))
JOBS = [(s, s - 2) for s in range(2, 18)] + [
    (s, (i + 7) % 16) for i, s in enumerate(s for s in range(18, 35) if s != 21)
]
DIGITS = "zero one two three four five six seven eight nine".split()


def fetch(speaker, offset, size):
    """Accept only the requested slice; never fall back to downloading an NPZ."""
    span = f"-{size}" if offset is None else f"{offset}-{offset + size - 1}"
    cache = CACHE / f"{REV}-s{speaker}-{span}"
    if cache.exists():
        start, digest, data = cache.read_bytes().split(b"\n", 2)
        if len(data) == size and sha256(data).hexdigest().encode() == digest:
            return int(start), data
    request = Request(f"{SOURCE}/s{speaker}.npz", headers={"Range": f"bytes={span}"})
    with urlopen(request, timeout=90) as response:
        match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
        if response.status != 206 or not match:
            raise ValueError(f"Range unavailable: s{speaker} {span}")
        start, end, total = map(int, match.groups())
        if start != (total - size if offset is None else offset) or end != start + size - 1:
            raise ValueError(f"Unexpected range: {match[0]}")
        data = response.read(size + 1)
        if len(data) != size:
            raise ValueError("Incomplete range")
    cache.write_bytes(f"{start}\n{sha256(data).hexdigest()}\n".encode() + data)
    return start, data


def block(job):
    speaker, index = job
    tail_start, tail = fetch(speaker, None, 850_000)
    with ZipFile(BytesIO(tail)) as archive:
        text, ok, n = [np.load(BytesIO(archive.read(f"{key}.npy")), allow_pickle=False)
                       for key in ("text", "ok", "n")]
        info = archive.getinfo("lm.npy")
    words = [tuple(line.split()) for line in text]
    ids = [i for i, row in enumerate(words) if row[:2] == BLOCKS[index]]
    if not ids or ids != list(range(ids[0], ids[-1] + 1)):
        raise ValueError(f"Expected contiguous block for s{speaker}")

    # ZipFile reports offsets relative to the sliced buffer, including negative ones.
    offset = tail_start + info.header_offset
    _, header = fetch(speaker, offset, 256)
    name, extra = struct.unpack_from("<HH", header, 26)
    if (info.compress_type != ZIP_STORED or header[:4] != b"PK\x03\x04"
            or header[30:30 + name] != b"lm.npy"):
        raise ValueError("Unexpected local ZIP header")
    stream = BytesIO(header)
    stream.seek(30 + name + extra)
    if np.lib.format.read_magic(stream) != (1, 0):
        raise ValueError("Unexpected NPY version")
    shape, fortran, dtype = np.lib.format.read_array_header_1_0(stream)
    if shape != (len(n), 75, 478, 3) or fortran or dtype != np.dtype("<f2"):
        raise ValueError("Unexpected landmark layout")
    stride = 75 * 478 * 3 * dtype.itemsize
    _, raw = fetch(speaker, offset + stream.tell() + ids[0] * stride, len(ids) * stride)
    lm = np.frombuffer(raw, dtype).reshape(len(ids), 75, 478, 3)
    groups = defaultdict(list)
    for i in ids:
        groups[words[i][:4]].append(i)
    pairs = []
    for group in groups.values():
        for a, b in zip(group[::2], group[1::2]):
            if any(n[i] < 40 or not ok[i, :40].all() for i in (a, b)):
                pairs.append(None)
            else:
                pairs.append([(words[i], features(lm[i - ids[0], :40])) for i in (a, b)])
    print(f"s{speaker}: {len(pairs)} candidates", file=sys.stderr)
    return pairs


def features(frames):
    xy = frames[:, :, :2].astype(np.float64) * [720, 576]

    def distance(a, b):
        return np.linalg.norm(xy[:, a] - xy[:, b], axis=1)

    scale = distance(33, 263)
    aperture = (distance(13, 14) + distance(82, 87) + distance(312, 317)) / 3
    return np.column_stack((aperture / scale, distance(61, 291) / scale)).tolist()


def labels():
    path = CACHE / "alignments.zip"
    if not path.exists():
        with urlopen("https://zenodo.org/records/3625687/files/alignments.zip", timeout=90) as r:
            path.write_bytes(r.read())
    if md5(path.read_bytes()).hexdigest() != "df892a5adea6595339b331cc065501f9":
        raise ValueError(f"Zenodo checksum failed; remove {path} and retry")
    with ZipFile(path) as z:
        paths = [p for p in z.namelist() if re.fullmatch(r"alignments/s\d+/[a-z0-9]{6}\.align", p)]
        lookup = {Path(p).stem: p for p in paths}
        if len(lookup) != len(paths) or len(paths) != 34000:
            raise ValueError("Expected 34,000 unique annotation names")

        def starts(words):
            digit = DIGITS.index(words[4])
            key = "".join(w[0] for w in words[:4]) + (str(digit) if digit else "z") + words[5][0]
            rows = [line.split() for line in z.read(lookup[key]).decode().splitlines() if line.strip()]
            speech = [row for row in rows if row[2] not in ("sil", "sp")]
            if tuple(row[2] for row in speech) != words or len(words) != 6:
                raise ValueError(f"Transcript mismatch: {key}")
            return [int(row[0]) / 1000 * 40 for row in speech[1:3]]

        with ThreadPoolExecutor(max_workers=4) as pool:
            for pairs in pool.map(block, JOBS):
                for pair in pairs:
                    yield None if pair is None else [
                        {"samples": trace, "starts": starts(words)} for words, trace in pair
                    ]


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    candidates = list(labels())
    valid = [pair for pair in candidates if pair is not None]
    print(f"{len(valid)} valid / {len(candidates)} candidates", file=sys.stderr)
    if (len(valid), len(candidates)) != (872, 887):
        raise ValueError("Unexpected GRID sample; check the input data")
    subprocess.run(["node", "--import", "tsx", "research/score.ts"], check=True,
                   input=json.dumps(valid, allow_nan=False), text=True)
