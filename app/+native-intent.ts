export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (path.includes('://oauth')) return initial ? '/' : null
  return path
}
