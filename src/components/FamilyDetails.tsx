import { useState } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { FamilyDetail } from '../../shared/family-details.ts'

/** Star display for a library card. Renders nothing without a rating. */
export function FamilyRatingBadge({
  rating,
  compact = false,
}: {
  rating?: number | null
  compact?: boolean
}) {
  if (!rating) return null
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5',
        compact
          ? 'text-[11px] leading-none text-[var(--tile-format)] [&_svg]:size-[11px]'
          : 'text-xs text-muted-foreground',
      )}
      title={`Rated ${rating} of 5`}
      data-family-rating={rating}
    >
      <Star className={cn('fill-current', compact ? 'size-[11px]' : 'size-3')} />
      {rating}
    </span>
  )
}

/** View and edit one family's star rating and comment (Inspector). */
export function FamilyDetailsEditor({
  familyKey,
  detail,
  onRating,
  onComment,
}: {
  familyKey: string
  detail?: FamilyDetail
  onRating: (familyKey: string, rating: number | null) => void
  onComment: (familyKey: string, comment: string) => void
}) {
  const rating = detail?.rating ?? null
  const storedComment = detail?.comment ?? ''
  // The draft belongs to one family only: switching families discards it, so
  // an unsaved comment can never be saved onto the next family.
  const [draft, setDraft] = useState<{ familyKey: string; text: string } | null>(null)
  const comment = draft && draft.familyKey === familyKey ? draft.text : storedComment

  return (
    <div className="space-y-4" data-family-details>
      <div>
        <h3 className="text-[13px] font-medium text-[var(--row-ink)]">Rating</h3>
        <div className="mt-1 flex items-center gap-0.5" role="radiogroup" aria-label="Family rating">
          {[1, 2, 3, 4, 5].map((stars) => (
            <button
              key={stars}
              type="button"
              role="radio"
              aria-checked={rating === stars}
              aria-label={`${stars} star${stars === 1 ? '' : 's'}`}
              className="rounded-sm p-0.5 text-[var(--row-ink-muted)] hover:text-[var(--row-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]"
              onClick={() => onRating(familyKey, rating === stars ? null : stars)}
            >
              <Star
                className={cn('size-4', rating !== null && stars <= rating && 'fill-current text-[var(--row-ink)]')}
              />
            </button>
          ))}
          {rating !== null ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-1 h-6 px-1.5 text-xs text-[var(--row-meta)] focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)]"
              onClick={() => onRating(familyKey, null)}
            >
              Clear
            </Button>
          ) : null}
        </div>
      </div>
      <div>
        <h3 className="text-[13px] font-medium text-[var(--row-ink)]">Comment</h3>
        <textarea
          value={comment}
          aria-label="Family comment"
          placeholder="Add a comment for this family…"
          className="mt-1 min-h-16 w-full resize-none rounded-[8px] border-0 bg-[var(--detail-control)] px-2.5 py-2 text-[13px] text-[var(--detail-control-ink)] outline-none placeholder:text-[var(--row-ink-muted)] focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)]"
          onChange={(event) => setDraft({ familyKey, text: event.target.value })}
        />
        <div className="mt-1.5 flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[13px] text-[var(--row-meta)] focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] disabled:text-[var(--row-ink-muted)]"
            disabled={!draft || draft.familyKey !== familyKey || comment === storedComment}
            onClick={() => {
              onComment(familyKey, comment)
              setDraft(null)
            }}
          >
            Save comment
          </Button>
        </div>
      </div>
    </div>
  )
}
