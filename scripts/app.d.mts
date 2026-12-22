export function instanceOf(path: string): string
export function driveDir(name: string): string
export function limits(total: number, env: Record<string, string | undefined>): { slots: number; minFree: number }
export function takeSlot(dir: string, slots: number, owner: string): string | undefined
export function running(dir: string): string[]
