/**
 * Current document format version. Bump it on any change to the doc schema, and add a migration
 * from the previous version in `./migrations/`.
 */
export const DOC_VERSION = 2 as const

/**
 * History:
 * 1. Phase 0: frames, fitText, obstacles, stories, breakpoints.
 * 2. MVP1: image nodes and `assets`.
 */
