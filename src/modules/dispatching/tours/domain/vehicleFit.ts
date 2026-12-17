/**
 * Which vehicle suits the orders of a tour (meeting of 14 December): the orders are chosen before
 * the vehicles so that the vehicles offered are the ones whose compartments, in litres, match what
 * has to be delivered, leaving as few compartments empty as possible.
 */
export interface FitCompartment {
  volumeL: number
  /** The product families the compartment accepts; none listed means any. */
  families: string[]
}

export interface FitLine {
  family: string
  litres: number
}

export interface Fit {
  /** Litres of the compartments left empty. */
  emptyL: number
  emptyCount: number
  /** Litres of the orders this vehicle cannot carry. */
  unplacedL: number
  /** What is left of each order once this vehicle is loaded, to be taken by the next vehicle. */
  residual: FitLine[]
}

/**
 * The same sharing as the first proposal of the planning: the biggest orders first, each one in
 * the compartments (filled to the brim) whose total comes closest to what is ordered without
 * going over; the fewest compartments on a tie. What finds no room stays to deliver.
 */
export function fitOf(compartments: readonly FitCompartment[], lines: readonly FitLine[]): Fit {
  const free = compartments.map((compartment) => ({ ...compartment, taken: false }))
  const residual: FitLine[] = []
  for (const line of [...lines].sort((a, b) => b.litres - a.litres)) {
    const open = free.filter(
      (compartment) =>
        !compartment.taken &&
        compartment.volumeL > 0 &&
        (!compartment.families.length || compartment.families.includes(line.family))
    )
    let best: typeof open = []
    let bestSum = 0
    for (let mask = 1; mask < 1 << open.length; mask++) {
      const picks = open.filter((_, index) => mask & (1 << index))
      const sum = picks.reduce((total, compartment) => total + compartment.volumeL, 0)
      if (sum > line.litres || sum < bestSum) continue
      if (sum === bestSum && best.length && picks.length >= best.length) continue
      best = picks
      bestSum = sum
    }
    for (const compartment of best) compartment.taken = true
    residual.push({ family: line.family, litres: line.litres - bestSum })
  }
  const empty = free.filter((compartment) => !compartment.taken)
  return {
    emptyL: empty.reduce((sum, compartment) => sum + compartment.volumeL, 0),
    emptyCount: empty.length,
    unplacedL: residual.reduce((sum, line) => sum + line.litres, 0),
    residual: residual.filter((line) => line.litres > 0)
  }
}

export interface FitCandidate {
  no: string
  compartments: FitCompartment[]
}

/**
 * The candidates, the best fit first: the fewest litres left empty, then the fewest litres left to
 * deliver, then the fewest empty compartments. A vehicle whose compartments are not known (a
 * tractor whose load depends on the trailer chosen next) comes last. Without orders there is
 * nothing to fit and no order is imposed.
 */
export function rankByFit(
  candidates: readonly FitCandidate[],
  lines: readonly FitLine[]
): string[] {
  if (!lines.some((line) => line.litres > 0)) return []
  const known = candidates.filter((candidate) => candidate.compartments.length)
  const unknown = candidates.filter((candidate) => !candidate.compartments.length)
  const scored = known.map((candidate) => ({
    no: candidate.no,
    fit: fitOf(candidate.compartments, lines),
    capacity: candidate.compartments.reduce((sum, item) => sum + item.volumeL, 0)
  }))
  scored.sort(
    (a, b) =>
      a.fit.emptyL - b.fit.emptyL ||
      a.fit.unplacedL - b.fit.unplacedL ||
      a.fit.emptyCount - b.fit.emptyCount ||
      a.capacity - b.capacity
  )
  return [...scored.map((item) => item.no), ...unknown.map((item) => item.no)]
}
