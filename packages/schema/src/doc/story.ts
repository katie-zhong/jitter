import { z } from 'zod'
import { TextStyle, TextStylePatch } from './text'
import { Id } from './values'

/**
 * A story is flowing text. It isn't positioned itself: it threads through `frames` in order,
 * continuing where the previous frame (or column) ran out of room.
 */
export const Story = z
  .object({
    id: Id,
    name: z.string().max(200).optional(),
    /** Paragraphs are separated by one or more newlines. */
    text: z.string(),
    style: TextStyle,
    /** Extra space between paragraphs, px. */
    paragraphSpacing: z.number().min(0).default(0),
    /** Frame ids in threading order. */
    frames: z.array(Id),
    /**
     * How the last frame's height is decided:
     * `grow` sizes it to the text (columns balanced; rect frames only), `clip` keeps the authored
     * height, drops leftover text and reports the story as overflowing.
     */
    overflow: z.enum(['grow', 'clip']).default('grow'),
    /** Content-binding slot name; a slot value replaces `text`. */
    slot: z.string().min(1).max(64).optional(),
    overrides: z
      .record(
        Id,
        z
          .object({
            style: TextStylePatch.optional(),
            paragraphSpacing: z.number().min(0).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
export type Story = z.infer<typeof Story>
