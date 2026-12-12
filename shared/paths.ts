export function prettyPath(filePath: string): string {
  return filePath.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~");
}
