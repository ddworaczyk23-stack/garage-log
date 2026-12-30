/**
 * A number that rolls to its next value like a car's odometer: each digit is a
 * wheel (0 to 9) that turns to the new one. Nothing moves when it first shows.
 * The wheels are drawn by the styles (.roll in motion.css), so the page's text
 * stays the plain number.
 */
export function Rolling({ text }: { text: string }) {
  const chars = [...text]
  return (
    <span class="roll">
      <span class="sr-only">{text}</span>
      <span aria-hidden="true">
        {chars.map((c, i) => {
          // Counted from the right, so 9,999 to 10,000 adds a wheel in front.
          const place = chars.length - i
          return /\d/.test(c) ? (
            <i key={`d${place}`} class="roll-digit" style={`--digit:${c};--place:${place}`} />
          ) : (
            <span key={`c${place}`}>{c}</span>
          )
        })}
      </span>
    </span>
  )
}
