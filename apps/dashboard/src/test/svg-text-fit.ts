/**
 * jsdom has no text metrics, so SVG text overflowing its box is invisible to the
 * test suite and to the build. JetBrains Mono is a fixed 0.6em per character,
 * which makes mono label widths predictable enough to guard against.
 *
 * Returns a description of every mono <text> that does not fit inside the <rect>
 * containing it on both axes. Text outside every rect (leader-line annotations)
 * is deliberately not checked.
 */
const MONO_RATIO = 0.6
const PADDING = 8

export function findOverflowingMonoLabels(svg: Element): string[] {
  const rects = Array.from(svg.querySelectorAll('rect'))
  const overflowing: string[] = []

  svg.querySelectorAll('text').forEach((node) => {
    const className = node.getAttribute('class') ?? ''
    if (!className.includes('font-mono')) return

    const size = Number(/text-\[([\d.]+)px\]/.exec(className)?.[1] ?? 0)
    if (!size) return

    const x = Number(node.getAttribute('x'))
    const y = Number(node.getAttribute('y'))

    const box = rects.find((r) => {
      const rx = Number(r.getAttribute('x'))
      const ry = Number(r.getAttribute('y'))
      return (
        x >= rx &&
        x <= rx + Number(r.getAttribute('width')) &&
        y >= ry &&
        y <= ry + Number(r.getAttribute('height'))
      )
    })
    if (!box) return

    const available = Number(box.getAttribute('x')) + Number(box.getAttribute('width')) - PADDING - x
    const needed = (node.textContent ?? '').length * size * MONO_RATIO
    if (needed > available) {
      overflowing.push(`"${node.textContent}" needs ${needed.toFixed(0)}, has ${available.toFixed(0)}`)
    }
  })

  return overflowing
}
