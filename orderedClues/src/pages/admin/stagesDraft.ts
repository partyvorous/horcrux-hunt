import type { MissionStageRow } from '../../lib/types'

/** A stage being edited. The key is only for the screen: it keeps each editor in place while stages move. */
export interface DraftStage {
  key: string
  title: string
  description: string
}

let counter = 0
function newKey(): string {
  counter += 1
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `stage-${Date.now()}-${counter}`
}

export function newDraftStage(): DraftStage {
  return { key: newKey(), title: '', description: '' }
}

export function draftsFromRows(rows: MissionStageRow[] | null | undefined): DraftStage[] {
  return [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((r) => ({ key: r.id, title: r.title, description: r.description }))
}

/** What stops a staged mission from being saved, or null when it is fine. */
export function stagesProblem(stages: DraftStage[]): string | null {
  if (stages.length === 0) return 'Add at least one stage, or turn off "Mission has stages".'
  const blank = stages.findIndex((s) => s.title.trim() === '')
  if (blank >= 0) return `Stage ${blank + 1} needs a title.`
  return null
}
