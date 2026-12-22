export type Hsv = [hue: number, saturation: number, value: number]

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0')
const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, n))

function hue(h: number, s: number, l: number) {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [channel(0), channel(8), channel(4)]
}

export function rgba(color: string): [number, number, number, number] {
  const text = color.trim()
  if (text.startsWith('#')) {
    const digits = text.length < 6 ? [...text.slice(1)].map((c) => c + c).join('') : text.slice(1)
    const at = (i: number) => parseInt(digits.slice(i, i + 2), 16)
    return [at(0), at(2), at(4), digits.length > 6 ? at(6) / 255 : 1]
  }
  const parts = [...text.matchAll(/([\d.]+)(%?)/g)].map(([, n, percent]) => ({ n: Number(n), percent: !!percent }))
  const alpha = parts[3] ? parts[3].n / (parts[3].percent ? 100 : 1) : 1
  if (text.toLowerCase().startsWith('hsl')) {
    const [r, g, b] = hue(parts[0].n % 360, clamp(parts[1].n / 100), clamp(parts[2].n / 100))
    return [r, g, b, alpha]
  }
  const [r, g, b] = parts.map((p) => clamp(p.percent ? p.n * 2.55 : p.n, 255))
  return [r, g, b, alpha]
}

export const hexOf = (color: string) => `#${rgba(color).slice(0, 3).map(hex2).join('')}`

export const isHex = (text: string) => /^#[\da-f]{6}$/i.test(text)

export function mix(from: string, to: string, part: number) {
  const [a, b] = [rgba(from), rgba(to)]
  return `#${[0, 1, 2].map((i) => hex2(a[i] + (b[i] - a[i]) * part)).join('')}`
}

export const fade = (color: string, alpha: number) => `rgba(${rgba(color).slice(0, 3).map(Math.round).join(', ')}, ${alpha})`

export function luminance(color: string) {
  const [r, g, b] = rgba(color).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

export function toHsv(color: string): Hsv {
  const [r, g, b] = rgba(color).map((v) => v / 255)
  const top = Math.max(r, g, b)
  const spread = top - Math.min(r, g, b)
  const h = !spread ? 0 : top === r ? ((g - b) / spread + 6) % 6 : top === g ? (b - r) / spread + 2 : (r - g) / spread + 4
  return [h * 60, top ? spread / top : 0, top]
}

export function fromHsv([h, s, v]: Hsv) {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6
    return hex2(255 * (v - v * s * clamp(Math.min(k, 4 - k))))
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}
