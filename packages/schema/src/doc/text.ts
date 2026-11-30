import { z } from 'zod'
import { Color } from './values'

/** CSS generic families. Allowed only as the last entry of a stack (Pretext can't measure them reliably). */
export const GENERIC_FAMILIES = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy'] as const

export const FontStack = z
  .array(z.string().min(1).max(100))
  .min(1)
  .superRefine((stack, ctx) => {
    stack.forEach((family, index) => {
      const lower = family.toLowerCase()
      if (lower === 'system-ui' || lower === '-apple-system') {
        ctx.addIssue({
          code: 'custom',
          message: `${family} is not measurable by Pretext; use a named font`,
          path: [index],
        })
      }
      if ((GENERIC_FAMILIES as readonly string[]).includes(lower) && index !== stack.length - 1) {
        ctx.addIssue({
          code: 'custom',
          message: 'a generic family may only be the last fallback',
          path: [index],
        })
      }
    })
    const first = stack[0]
    if (
      first !== undefined &&
      (GENERIC_FAMILIES as readonly string[]).includes(first.toLowerCase())
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'the primary family must be a named font',
        path: [0],
      })
    }
  })
export type FontStack = z.infer<typeof FontStack>

export const TextCase = z.enum(['none', 'upper', 'lower'])
export type TextCase = z.infer<typeof TextCase>

// Field types are defined once without defaults: zod 4 fills defaults even inside `.partial()`, so
// a breakpoint override built from defaulted fields would silently reset values it never mentions.
const styleFields = {
  family: FontStack,
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  /** px */
  size: z.number().positive().max(1000),
  /** px between baselines of consecutive lines */
  lineHeight: z.number().positive().max(2000),
  /** letter spacing in em, converted to px at prepare time */
  trackingEm: z.number().min(-0.5).max(2),
  case: TextCase,
  color: Color,
}

/**
 * Text style. Metric fields (family, weight, italic, size, lineHeight, trackingEm, case) change glyph
 * widths and force a re-prepare. Paint fields (color) never do.
 */
export const TextStyle = z
  .object({
    ...styleFields,
    weight: styleFields.weight.default(400),
    italic: styleFields.italic.default(false),
    trackingEm: styleFields.trackingEm.default(0),
    case: styleFields.case.default('none'),
    color: styleFields.color.default('#111111'),
  })
  .strict()
export type TextStyle = z.infer<typeof TextStyle>
export type TextStyleInput = z.input<typeof TextStyle>

/** A sparse style override: only the keys present apply (no defaults are filled in). */
export const TextStylePatch = z
  .object({
    family: styleFields.family.optional(),
    weight: styleFields.weight.optional(),
    italic: styleFields.italic.optional(),
    size: styleFields.size.optional(),
    lineHeight: styleFields.lineHeight.optional(),
    trackingEm: styleFields.trackingEm.optional(),
    case: styleFields.case.optional(),
    color: styleFields.color.optional(),
  })
  .strict()
export type TextStylePatch = z.infer<typeof TextStylePatch>
