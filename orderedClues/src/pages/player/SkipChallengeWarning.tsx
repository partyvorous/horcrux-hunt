import { Notice } from '../../components/ui'

/** What a team is told before it skips a challenge for good. */
export function SkipChallengeWarning() {
  return (
    <div className="space-y-3">
      <p>
        Skipping means you believe this is the stage <strong className="text-parch-50">with no volunteer</strong>, the one
        your team was briefed about separately.
      </p>
      <Notice tone="error">
        If you mark it as skipped, there is <strong>no chance</strong> you can attempt this challenge again, even if you find
        out later that a volunteer was supposed to be at this location.
      </Notice>
      <p>
        Its clue, hints and mission are <strong className="text-parch-50">sealed for your team for good</strong>. It costs no
        points, and your next clue opens as usual.
      </p>
    </div>
  )
}
