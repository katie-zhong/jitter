import { z } from 'zod'

/**
 * A length on the page.
 * - a plain number is px
 * - `cqw`: 1% of the page (container) width, so it scales continuously with width
 * - `vh`: 1% of the viewport height
 * - `clamp`: CSS-like clamp(min, preferred, max) of the three simple lengths above
 */
export const LengthUnit = z.enum(['px', 'cqw', 'vh'])
export type LengthUnit = z.infer<typeof LengthUnit>

export const SimpleLength = z.union([
  z.number(),
  z.object({ value: z.number(), unit: LengthUnit }).strict(),
])
export type SimpleLength = z.infer<typeof SimpleLength>

export const Length = z.union([
  SimpleLength,
  z.object({ clamp: z.tuple([SimpleLength, SimpleLength, SimpleLength]) }).strict(),
])
export type Length = z.infer<typeof Length>

/** CSS color string, e.g. `#1a1a1a`, `rgb(...)`, `transparent`. Validated by the browser at paint time. */
export const Color = z.string().min(1)

/** Id used as a key in the doc's node and story maps. */
export const Id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'ids are 1-64 chars of [A-Za-z0-9_-]')
export type Id = z.infer<typeof Id>
