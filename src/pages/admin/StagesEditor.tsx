import { useState } from 'react'
import { RichTextEditor } from '../../components/RichTextEditor'
import { ArrowDown, ArrowUp, TrashIcon } from '../../components/icons'
import { Button, ConfirmModal, Field, FieldBlock, Input } from '../../components/ui'
import { newDraftStage } from './stagesDraft'
import type { DraftStage } from './stagesDraft'

/**
 * The stages of a mission, in the order teams meet them: a title and a rich text description each,
 * with move up, move down and delete. Nothing is saved here; the location's Save button does it.
 */
export function StagesEditor({
  stages,
  onChange,
}: {
  stages: DraftStage[]
  onChange: (stages: DraftStage[]) => void
}) {
  const [removing, setRemoving] = useState<number | null>(null)

  function patch(index: number, change: Partial<DraftStage>) {
    onChange(stages.map((s, i) => (i === index ? { ...s, ...change } : s)))
  }

  function move(index: number, dir: -1 | 1) {
    const to = index + dir
    if (to < 0 || to >= stages.length) return
    const next = [...stages]
    ;[next[index], next[to]] = [next[to], next[index]]
    onChange(next)
  }

  function remove(index: number) {
    onChange(stages.filter((_, i) => i !== index))
  }

  function askRemove(index: number) {
    const s = stages[index]
    if (s.title.trim() === '' && s.description.trim() === '') remove(index)
    else setRemoving(index)
  }

  return (
    <div className="space-y-3">
      {stages.length === 0 && (
        <p className="rounded-md border border-dashed border-amber-400/40 px-3 py-2 text-sm text-amber-300">
          No stages yet. Add the first one, or turn off “Mission has stages”.
        </p>
      )}
      {stages.map((s, i) => (
        <div key={s.key} className="space-y-3 rounded-lg border border-ink-600 bg-ink-900/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-display text-sm uppercase tracking-[0.16em] text-gold-300">
              Stage {i + 1} <span className="text-parch-500">of {stages.length}</span>
            </div>
            <div className="flex items-center">
              <button
                type="button"
                aria-label={`Move stage ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                className="p-1.5 text-parch-300 disabled:opacity-30"
              >
                <ArrowUp width={16} height={16} />
              </button>
              <button
                type="button"
                aria-label={`Move stage ${i + 1} down`}
                disabled={i === stages.length - 1}
                onClick={() => move(i, 1)}
                className="p-1.5 text-parch-300 disabled:opacity-30"
              >
                <ArrowDown width={16} height={16} />
              </button>
              <button
                type="button"
                aria-label={`Delete stage ${i + 1}`}
                onClick={() => askRemove(i)}
                className="p-1.5 text-crimson-400 hover:text-crimson-500"
              >
                <TrashIcon width={16} height={16} />
              </button>
            </div>
          </div>
          <Field label="Stage title">
            <Input value={s.title} onChange={(e) => patch(i, { title: e.target.value })} placeholder="The first riddle" />
          </Field>
          <FieldBlock
            label="Stage description"
            hint="What the team must do at this stage. Format the text and add pictures; the team sees it exactly as written once this stage opens."
          >
            <RichTextEditor
              value={s.description}
              onChange={(html) => patch(i, { description: html })}
              minHeight="6rem"
              placeholder="What the team must do in this stage…"
            />
          </FieldBlock>
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange([...stages, newDraftStage()])}>
        Add a stage
      </Button>

      <ConfirmModal
        open={removing !== null}
        danger
        title={removing !== null ? `Delete stage ${removing + 1}?` : ''}
        body="Its title and description are removed from this list. Nothing is final until you press Save location."
        confirmLabel="Delete stage"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const i = removing
          setRemoving(null)
          if (i !== null) remove(i)
        }}
      />
    </div>
  )
}
