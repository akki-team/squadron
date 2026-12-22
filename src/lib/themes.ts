import css from '../app.css?raw'
import { fade, hexOf, luminance, mix, rgba } from './color'

export type Vars = Record<string, string>

export type MainColor = 'bg' | 'text' | 'accent' | 'ok' | 'done' | 'err'

export type OwnTheme = { id: string; name: string; base: string; keys: Record<MainColor, string>; over: Vars; vars: Vars }

export const OWN_THEME = 'own:'

export const MAIN_COLORS: Record<MainColor, string> = { bg: 'bg-main', text: 'text', accent: 'accent', ok: 'ok', done: 'done', err: 'err' }

const MAIN = Object.keys(MAIN_COLORS) as MainColor[]

const isColor = (value: string) => /^(#|rgba?\()/.test(value)

const root = css.slice(css.indexOf(':root'), css.indexOf('\n}', css.indexOf(':root')))

const complete = (vars: Vars): Vars => ({ ...vars, recording: vars.recording ?? vars.accent })

export const CUIVRE: Vars = complete(Object.fromEntries([...root.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value] as const).filter(([, value]) => isColor(value))))

export const CORAL: Vars = {
  'bg-app': '#121212',
  'bg-sidebar': '#151515',
  'bg-main': '#1a1a1a',
  'bg-rail': '#171717',
  'bg-tabs': '#1c1c1c',
  'surface-1': '#202020',
  'surface-2': '#242424',
  'surface-3': '#2b2b2b',
  'surface-4': '#313131',
  'surface-5': '#404040',
  menu: '#282828',
  'menu-hover': '#343434',
  overlay: 'rgba(8, 8, 8, 0.74)',
  border: '#292929',
  'border-strong': '#3a3a3a',
  'border-dashed': '#474747',
  'border-focus': '#858585',
  text: '#ececec',
  'text-2': '#d4d4d4',
  'text-3': '#cacaca',
  'text-muted': '#ababab',
  'text-dim': '#a0a0a0',
  'text-faint': '#666666',
  ink: '#151515',
  accent: '#f46153',
  'accent-ink': '#2b0a06',
  'accent-soft': '#fbbcb3',
  'accent-link': '#f8897c',
  'wait-bg': '#3d1c18',
  'wait-border': '#9b4136',
  'wait-text': '#fff1ef',
  'wait-text-2': '#f8d7d2',
  'wait-muted': '#ebbfb8',
  'wait-btn': '#5d2620',
  'wait-btn-text': '#ffddd8',
  'wait-note': '#2f1613',
  option: '#4e221d',
  'option-on': '#742f27',
  'option-off': '#3d1b17',
  'sub-waiting': '#f46153',
}

export const baseVars = (theme: Vars = {}): Vars => ({ ...CUIVRE, ...complete({ accent: CUIVRE.accent, ...theme }) })

export const mainOf = (vars: Vars) => Object.fromEntries(MAIN.map((key) => [key, hexOf(vars[MAIN_COLORS[key]])])) as Record<MainColor, string>

export const sameColor = (a: string, b: string) => rgba(a).every((n, i) => Math.abs(n - rgba(b)[i]) < (i < 3 ? 0.5 : 0.005))

const WHITE = '#ffffff'
const BLACK = '#000000'

function shades({ bg, text, accent, ok, done, err }: Record<MainColor, string>): [MainColor[], Vars][] {
  return [
    [['bg'], { 'bg-app': mix(bg, BLACK, 0.28), 'bg-sidebar': mix(bg, BLACK, 0.18), 'bg-main': bg, 'bg-rail': mix(bg, BLACK, 0.1), overlay: fade(mix(bg, BLACK, 0.55), 0.74), ink: mix(bg, BLACK, 0.1) }],
    [
      ['bg', 'text'],
      {
        'bg-tabs': mix(bg, text, 0.012),
        'surface-1': mix(bg, text, 0.03),
        'surface-2': mix(bg, text, 0.05),
        'surface-3': mix(bg, text, 0.09),
        'surface-4': mix(bg, text, 0.115),
        'surface-5': mix(bg, text, 0.19),
        menu: mix(bg, text, 0.07),
        'menu-hover': mix(bg, text, 0.125),
        border: mix(bg, text, 0.075),
        'border-strong': mix(bg, text, 0.16),
        'border-dashed': mix(bg, text, 0.22),
        'border-focus': mix(bg, text, 0.55),
        'text-2': mix(text, bg, 0.1),
        'text-3': mix(text, bg, 0.14),
        'text-muted': mix(text, bg, 0.27),
        'text-dim': mix(text, bg, 0.33),
        'text-faint': mix(text, bg, 0.58),
        'sub-stopped': mix(bg, text, 0.22),
        'text-strong': luminance(bg) < 0.18 ? WHITE : BLACK,
      },
    ],
    [['text'], { text }],
    [
      ['accent'],
      { accent, 'accent-ink': luminance(accent) > 0.18 ? mix(accent, BLACK, 0.86) : mix(accent, WHITE, 0.92), 'accent-soft': mix(accent, WHITE, 0.55), 'accent-link': mix(accent, WHITE, 0.25), recording: accent, 'sub-waiting': accent },
    ],
    [
      ['bg', 'accent'],
      {
        'wait-bg': mix(bg, accent, 0.16),
        'wait-border': mix(bg, accent, 0.58),
        'wait-text': mix(WHITE, accent, 0.07),
        'wait-text-2': mix(WHITE, accent, 0.22),
        'wait-muted': mix(WHITE, accent, 0.4),
        'wait-btn': mix(bg, accent, 0.3),
        'wait-btn-text': mix(WHITE, accent, 0.25),
        'wait-note': mix(bg, accent, 0.09),
        option: mix(bg, accent, 0.23),
        'option-on': mix(bg, accent, 0.4),
        'option-off': mix(bg, accent, 0.15),
      },
    ],
    [['ok'], { ok, 'ok-text': mix(ok, WHITE, 0.35), 'ok-bg': fade(ok, 0.1), 'sub-running': ok }],
    [['bg', 'ok'], { 'ok-line': mix(ok, bg, 0.38) }],
    [['done'], { done, 'done-text': mix(done, WHITE, 0.25) }],
    [['bg', 'done'], { 'sub-done': mix(done, bg, 0.3), 'sub-done-cell': mix(done, bg, 0.55) }],
    [['err'], { err, 'err-text': mix(err, WHITE, 0.35), 'err-muted': mix(err, WHITE, 0.55), 'err-ink': mix(err, BLACK, 0.84), 'del-bg': fade(err, 0.1), 'sub-error': err }],
    [['bg', 'err'], { 'err-bg': mix(bg, err, 0.1), 'err-border': mix(bg, err, 0.5), 'err-pre': mix(mix(bg, BLACK, 0.2), err, 0.03), 'del-line': mix(err, bg, 0.35) }],
  ]
}

export function themeVars({ keys, over }: Pick<OwnTheme, 'keys' | 'over'>, base: Vars): Vars {
  const start = mainOf(base)
  const moved = MAIN.filter((key) => !sameColor(keys[key], start[key]))
  const derived = shades(keys).filter(([from]) => from.some((key) => moved.includes(key)))
  return Object.assign({ ...base }, ...derived.map(([, vars]) => vars), over)
}

export const ownVars = (vars: Vars): Vars =>
  Object.fromEntries(Object.entries(vars).filter(([name, value]) => (name === 'recording' ? !sameColor(value, vars.accent) : !CUIVRE[name] || !sameColor(value, CUIVRE[name]))))

export function detached(theme: OwnTheme): OwnTheme {
  const vars = baseVars(theme.vars)
  const keys = mainOf(vars)
  const plain = themeVars({ keys, over: {} }, CUIVRE)
  return { ...theme, base: '', keys, over: Object.fromEntries(Object.entries(vars).filter(([name, value]) => !plain[name] || !sameColor(value, plain[name]))) }
}

export const ownTheme = (themes: OwnTheme[], id: string) => (id.startsWith(OWN_THEME) ? themes.find((theme) => OWN_THEME + theme.id === id) : undefined)
