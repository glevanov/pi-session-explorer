export function prettyPath(p: string): string {
  return p.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~");
}
