# GRID word timing benchmark

Does a single shift estimated from two recordings of the same speaker bring the starts of the second and third words closer together? This offline check runs [`align`](../src/domain/alignment.ts) directly. It uses existing landmarks and word annotations. The engine receives only lip measurements and clip duration.

## Run

From the repository root, with Node.js ≥22.18, the project dependencies installed, and Python 3.11–3.14 with `venv`:

```sh
python3 -m venv .local/grid/venv
.local/grid/venv/bin/python -m pip install numpy==2.4.3
.local/grid/venv/bin/python research/grid.py
```

Allow about 0.5 GB for the input cache in `.local/grid/`. Subsequent runs reuse it. The script checks the published MD5 for `alignments.zip`. For each speaker it requests the final 850,000 bytes of the pinned NPZ, 256 bytes at the landmark header, and the contiguous rows for one opening. It checks the server's byte ranges, ZIP metadata and NPY layout, and stores a SHA-256 alongside each slice to detect local corruption. It does not fetch the source videos or audio.

## Protocol

1. Enumerate `(bin, lay, place, set)` × `(blue, green, red, white)` in that order, color varying fastest. Select zero-based block `s−2` for speakers 2–17. For speakers 18–34, skipping 21, select `(i+7) mod 16` using their zero-based enumeration index `i`.
2. Within each speaker and first-four-word group, pair rows in dataset order (first with second, third with fourth, etc.). The first row is the reference. Drop an unpaired last row. After pairing, reject a pair if either recording lacks tracking in any of its first 40 frames.
3. Convert normalized landmark x,y to a 720×576 grid. Both [GRID resolutions](https://spandh.dcs.shef.ac.uk/gridcorpus/) have the same 5:4 ratio. Divide mouth width (61–291) and mean opening (13–14, 82–87, 312–317) by the outer eye distance (33–263). All distances are Euclidean. Use frames 0–39 at the corpus rate of 25 fps, giving 1,600 ms per recording.
4. Join annotations by unique filename across all speaker directories because directory numbers can differ. Verify the six words after removing `sil` and `sp`. Convert start ticks to frames by dividing by 1,000, then to milliseconds by multiplying by 40. Preserve fractional frames. Only the evaluator uses these timings.
5. For words 2 and 3 compute `abs(take start + shiftMs − reference start)`, then average the two errors per pair. Compare with the same pair at zero shift. Report the mean across pairs in milliseconds, the number of improvements, ties and regressions, and counts with pair error above 80 ms (two source frames). This cutoff is descriptive; it has no role in the engine.

`all` applies every returned shift, including review suggestions. `matchOnlyPolicy` uses zero for every verdict other than `match`. The verdict rows partition the valid pairs; their shares describe how often the engine returns each verdict. A match carries no calibrated probability.

## Results

The run included 32 speakers. Of 887 candidate pairs, 15 failed the tracking check. Of 872 valid pairs, 499 (57.2%) received `match`, 373 (42.8%) received `review` and none received `unmeasured`. The engine was unchanged during evaluation.

| Group or policy | Pairs | Direct MAE (ms) | Shifted MAE (ms) | Improved / tied / worse | Over 80 ms, direct → shifted |
| --- | ---: | ---: | ---: | ---: | ---: |
| All returned shifts | 872 | 134.22 | 75.10 | 566 / 196 / 110 | 483 → 152 |
| Match subset | 499 | 108.93 | 32.88 | 382 / 67 / 50 | 258 → 25 |
| Review subset | 373 | 168.06 | 131.60 | 184 / 129 / 60 | 225 → 127 |
| Apply matches only, across all pairs | 872 | 134.22 | 90.70 | 382 / 440 / 50 | 483 → 250 |

Even among matches, 50 adjustments increased the mean absolute error (MAE) and 25 pairs had more than 80 ms of residual error. Those counts can overlap. In 13 pairs, at least one evaluated word began at or after 1,600 ms. These pairs remain in the results; their timing error includes extrapolation beyond the observed opening.

Run environment: Node.js 26.15.1, Python 3.14, NumPy 2.4.3. SHA-256 of the evaluated `src/domain/alignment.ts`: `099f580fd5c7e709e69568e44182d5ba8f24cad5f486b4865bc01944c6847c30`.

## Scope

GRID contains short, scripted English sentences recorded under controlled conditions. These pairs share an opening and can differ later. They reuse speakers, and only fully tracked openings enter the evaluation. The [corpus paper](https://doi.org/10.1121/1.2229005) describes automated word alignment, so annotation boundaries are estimates. The metric measures timing at two words. It cannot establish perceived sync, performance with another speaker, or accuracy of live capture, audio processing or export.

## Sources and attribution

- Martin Cooke, Jon Barker, Stuart Cunningham and Xu Shao (2006), *An audio-visual corpus for speech perception and automatic speech recognition*, JASA 120(5), 2421–2424. [The Grid Audio-Visual Speech Corpus, v1.0](https://doi.org/10.5281/zenodo.3625687), `alignments.zip`, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- MaximilianH, [GRID: lip-reading features (derived data)](https://huggingface.co/datasets/MaximilianH/grid-lipread/tree/3c2e0462c650cbdb523e1363f0ccbbc4b03e5c95), MediaPipe landmarks derived from GRID, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This benchmark subsets the features, computes normalized distances and aggregates timing errors. No dataset files are distributed here.
