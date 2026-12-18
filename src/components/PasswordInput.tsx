import { useId, useRef, useState, type InputHTMLAttributes } from 'react'

const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z'
const SLASH = 'M3 3l18 18'

/** Password field with a show/hide toggle. Toggling keeps focus and the cursor in the field. */
export function PasswordInput({
  label,
  testId,
  className = '',
  ...props
}: { label: string; testId: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [shown, setShown] = useState(false)

  function toggle() {
    const el = ref.current
    const focused = el !== null && document.activeElement === el
    const [start, end] = [el?.selectionStart ?? null, el?.selectionEnd ?? null]
    setShown((s) => !s)
    // Some browsers move the caret when the input type changes; put it back.
    if (focused) requestAnimationFrame(() => el.setSelectionRange(start, end))
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          {...props}
          id={id}
          ref={ref}
          data-testid={testId}
          type={shown ? 'text' : 'password'}
          className={`w-full pr-12 ${className}`}
        />
        <button
          type="button"
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          aria-controls={id}
          // Mouse/touch: don't steal focus from the field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggle}
          data-testid={`${testId}-toggle`}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-navy/70 hover:text-navy"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d={shown ? `${EYE}${SLASH}` : EYE} />
          </svg>
        </button>
      </div>
    </div>
  )
}
