/** Smooth, closed ring through each neighbouring pair of mesh points. */
export function ring(values: number[], multiplier = 1) {
  const point = (i: number) => values[i % values.length] * multiplier
  const pair = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`
  const mid = (i: number) => (point(i) + point(i + 2)) / 2
  let d = `M${pair(mid(0), mid(1))}`
  for (let i = 2; i <= values.length; i += 2) {
    d += `Q${pair(point(i), point(i + 1))} ${pair(mid(i), mid(i + 1))}`
  }
  return `${d}Z`
}
