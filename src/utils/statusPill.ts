/**
 * Colours of the status pills of the lists (as in the Figma): amber while something is waiting for
 * an action, blue once it is in progress, green when it is done, red or grey when it stopped.
 */
const WAITING = ['pending', 'entry', 'issued']
const IN_PROGRESS = ['planned', 'dispatched', 'sent', 'validated']
/* Partially delivered: the violet of « En saisie », to tell it apart from « Planifiée ». */
const PARTIAL = ['partially_delivered']
const DONE = ['confirmed', 'delivered', 'completed']
const STOPPED = ['rejected', 'expired', 'cancelled']

export function statusPillClass(value: unknown): string {
  const status = String(value ?? '')
  const tone = WAITING.includes(status)
    ? 'bg-amber-100 text-amber-800'
    : PARTIAL.includes(status)
      ? 'bg-violet-100 text-violet-700'
      : IN_PROGRESS.includes(status)
        ? 'bg-blue-100 text-blue-800'
        : DONE.includes(status)
          ? 'bg-emerald-100 text-emerald-800'
          : STOPPED.includes(status)
            ? 'bg-rose-100 text-rose-800'
            : 'bg-muted text-muted-foreground'
  return `inline-block max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-medium shadow-sm ${tone}`
}
