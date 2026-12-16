import { getContext, setContext } from 'svelte'

const KEY = Symbol('shown view')

export const provideShown = (shown: () => boolean) => setContext(KEY, shown)

export const viewShown = (): (() => boolean) => getContext<() => boolean>(KEY) ?? (() => true)
