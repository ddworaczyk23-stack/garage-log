// ---------------------------------------------------------------------------
// Coast quote verification (Stage 5C — design/COAST-PLAN-STAGE5.md).
//
// The advocate feature: the driver types the shop's quoted total, and this
// checks it against the fair range the brief already computed, plus whether the
// diagnostic step that justifies the expensive version was actually done. PURE
// — no DOM, no Dexie, no I/O, no shop network, no referral (that would break
// the owner's-side thesis).
//
// Framing is deliberately soft and never absolute: the worst label is "worth a
// second look," not "fraud." Every rating carries a plain-language reason, and
// a usable second-opinion script is ALWAYS returned so the driver leaves with
// something to say regardless of the number.
// ---------------------------------------------------------------------------

export interface QuoteInput {
  /** Fair-range bounds from the brief; both null when there's no price anchor. */
  fairLow: number | null
  fairHigh: number | null
  quotedTotal: number
  /** What the range is called in the reasons. Default "the average range". */
  rangeName?: string
  /** Did the shop do what the brief asks before quoting? null = not answered
   *  yet (does NOT count against the shop). */
  checksDone: boolean | null
}

export type QuoteRating = 'reasonable' | 'a-bit-high' | 'worth-a-second-look' | 'no-anchor'

export interface QuoteResult {
  rating: QuoteRating
  reasons: string[]
  secondOpinionScript: string[]
}

// Above the fair top by up to this multiple reads as "a bit high" rather than
// "worth a second look" — shops legitimately land above a rough range.
const A_BIT_HIGH_CEILING = 1.3

const SCRIPT: string[] = [
  'Can you show me the worn part you’re replacing?',
  'Which test or measurement pointed to this?',
  'Is there a lower-cost parts option, like aftermarket or remanufactured?',
  'Can I get the diagnosis in writing before I decide?',
]

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`
}

function fairRangeText(low: number | null, high: number | null): string | null {
  if (low != null && high != null) return `${money(low)}–${money(high)}`
  const only = low ?? high
  return only != null ? `about ${money(only)}` : null
}

/**
 * Rate a quote against the fair range and the diagnosis steps. Rules:
 *  - quoted ≤ fair top ...................... reasonable
 *  - fair top < quoted ≤ 1.3× fair top ...... a bit high
 *  - beyond 1.3× fair top ................... worth a second look
 *  - the brief’s checks marked skipped ..... worth a second look (overrides
 *    the number — a big-ticket quote without the test that justifies it is the
 *    canonical flag, e.g. a head-gasket quote with no pressure test)
 *  - no fair anchor (both bounds null) ...... 'no-anchor' — a neutral rating,
 *    distinct from 'reasonable': the amount genuinely wasn't checked (no
 *    price data to check it against), so the UI must not show the same green
 *    "looks reasonable" it would for a number that actually passed. The
 *    reasons say so plainly. A skipped diagnosis check still overrides this.
 * Never throws; a non-positive/non-finite quote is treated as "no number yet"
 * and rated on the checks alone.
 */
export function checkQuote(input: QuoteInput): QuoteResult {
  const { fairLow, fairHigh, quotedTotal, checksDone, rangeName = 'the average range' } = input
  const hasAnchor = fairLow != null || fairHigh != null
  const hasQuote = Number.isFinite(quotedTotal) && quotedTotal > 0
  const skipped = checksDone === false
  const rangeText = fairRangeText(fairLow, fairHigh)

  const reasons: string[] = []

  // The number, when we have both a quote and an anchor to compare it to.
  let numberRating: QuoteRating | null = null
  if (hasQuote && hasAnchor) {
    const top = fairHigh ?? fairLow! // anchor guaranteed by hasAnchor
    if (quotedTotal <= top) {
      numberRating = 'reasonable'
      reasons.push(
        `The quote is ${fairLow != null && quotedTotal < fairLow ? 'below' : 'within'} ${rangeName} for this job (${rangeText}).`,
      )
    } else if (quotedTotal <= top * A_BIT_HIGH_CEILING) {
      numberRating = 'a-bit-high'
      reasons.push(
        `The quote is above ${rangeName} (${rangeText}), but not wildly. Worth asking what else they found.`,
      )
    } else {
      numberRating = 'worth-a-second-look'
      reasons.push(`The quote is well above ${rangeName} (${rangeText}), more than 30% over the top end.`)
    }
  } else if (!hasAnchor) {
    reasons.push(
      'There’s no fair-price range on file for this specific item, so this only checks the diagnosis steps, not the dollar amount.',
    )
  }

  // A skipped diagnostic step is the strongest signal — it overrides the number.
  if (skipped) {
    reasons.push('They quoted this before doing the checks in your brief. Those should come before the expensive version.')
  }

  const rating: QuoteRating =
    skipped
      ? 'worth-a-second-look'
      : hasAnchor
        ? (numberRating ?? 'reasonable')
        : 'no-anchor'

  // Make sure there's always at least one reason, even in the all-clear case.
  if (reasons.length === 0) {
    reasons.push('Nothing here stands out. The number and the diagnosis both look reasonable.')
  }

  return { rating, reasons, secondOpinionScript: SCRIPT }
}

/**
 * Whether "did they do the checks in your brief?" is a fair question: some
 * briefs ask for nothing ("no action needed if…").
 */
export function asksForChecks(request: string | null | undefined): boolean {
  const body = (request ?? '').replace(/^please[,:]?\s*/i, '').trim()
  return body !== '' && !/^no action needed/i.test(body)
}
