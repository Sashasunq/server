// The type modules decorate fields for API documentation. Nothing in the
// filtergraph generator reads those decorations, so a no-op stands in and the
// experiment needs no project dependencies installed.
export const ApiProperty =
  (..._args: unknown[]) =>
  (..._target: unknown[]) => {};
