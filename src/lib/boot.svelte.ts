export const boot = $state({ settings: false, projects: false, agents: -1, saved: 0, adopted: 0, pulls: false })

let finish = () => {}
export const finished = new Promise<void>((resolve) => (finish = resolve))
export const done = () => finish()
