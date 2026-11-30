import { useId, type ReactNode } from 'react'

const input =
  'w-full rounded border border-stone-300 bg-white px-2 py-1 text-[13px] text-stone-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-stone-100 disabled:text-stone-400'

interface Override {
  /** The value comes from the breakpoint being edited, not the base. */
  overridden?: boolean | undefined
  onReset?: (() => void) | undefined
}

function Label({
  htmlFor,
  children,
  overridden,
  onReset,
}: { htmlFor: string; children: ReactNode } & Override) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <label
        htmlFor={htmlFor}
        className="text-[11px] font-medium uppercase tracking-wide text-stone-500"
      >
        {children}
        {overridden === true && (
          <span
            title="Overridden at this breakpoint"
            className="ml-1.5 inline-block size-1.5 rounded-full bg-violet-500 align-middle"
          />
        )}
      </label>
      {overridden === true && onReset !== undefined && (
        <button
          type="button"
          onClick={onReset}
          className="text-[11px] text-violet-600 hover:underline"
        >
          reset
        </button>
      )}
    </div>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-stone-200 px-4 py-3">
      <h3 className="mb-2.5 text-xs font-semibold text-stone-800">{title}</h3>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">{children}</div>
    </section>
  )
}

export function NumberField({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
  wide,
  ...o
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
  min?: number
  max?: number
  wide?: boolean
} & Override) {
  const id = useId()
  return (
    <div className={wide === true ? 'col-span-2' : ''}>
      <Label htmlFor={id} {...o}>
        {label}
      </Label>
      <input
        id={id}
        type="number"
        className={input}
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : ''}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = e.currentTarget.valueAsNumber
          if (Number.isFinite(v)) onChange(min !== undefined ? Math.max(min, v) : v)
        }}
      />
    </div>
  )
}

export function TextField({
  label,
  value,
  onChange,
  wide = true,
  ...o
}: { label: string; value: string; onChange: (v: string) => void; wide?: boolean } & Override) {
  const id = useId()
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <Label htmlFor={id} {...o}>
        {label}
      </Label>
      <input
        id={id}
        className={input}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  )
}

export function TextArea({
  label,
  value,
  onChange,
  rows = 8,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  rows?: number
}) {
  const id = useId()
  return (
    <div className="col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <textarea
        id={id}
        rows={rows}
        className={`${input} resize-y font-[inherit] leading-snug`}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  wide,
  disabled,
  ...o
}: {
  label: string
  value: T
  options: readonly { value: T; label: string; disabled?: boolean }[]
  onChange: (v: T) => void
  wide?: boolean
  disabled?: boolean
} & Override) {
  const id = useId()
  return (
    <div className={wide === true ? 'col-span-2' : ''}>
      <Label htmlFor={id} {...o}>
        {label}
      </Label>
      <select
        id={id}
        className={input}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.value as T)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function ColorField({
  label,
  value,
  onChange,
  ...o
}: { label: string; value: string; onChange: (v: string) => void } & Override) {
  const id = useId()
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'
  return (
    <div>
      <Label htmlFor={id} {...o}>
        {label}
      </Label>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="color"
          className="h-7 w-9 cursor-pointer rounded border border-stone-300 bg-white p-0.5"
          value={hex}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
        <input
          aria-label={`${label} hex`}
          className={input}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      </div>
    </div>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  wide = true,
  ...o
}: { label: string; checked: boolean; onChange: (v: boolean) => void; wide?: boolean } & Override) {
  const id = useId()
  return (
    <div className={`${wide ? 'col-span-2' : ''} flex items-center justify-between gap-2`}>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center gap-2 text-[13px] text-stone-700"
      >
        <input
          id={id}
          type="checkbox"
          className="size-3.5 accent-blue-600"
          checked={checked}
          onChange={(e) => onChange(e.currentTarget.checked)}
        />
        {label}
        {o.overridden === true && (
          <span className="inline-block size-1.5 rounded-full bg-violet-500" />
        )}
      </label>
      {o.overridden === true && o.onReset !== undefined && (
        <button
          type="button"
          onClick={o.onReset}
          className="text-[11px] text-violet-600 hover:underline"
        >
          reset
        </button>
      )}
    </div>
  )
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="col-span-2 text-[12px] leading-snug text-stone-500">{children}</p>
}
