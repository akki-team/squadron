import { defaultWindowIcon } from '@tauri-apps/api/app'
import { Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu'
import { TrayIcon } from '@tauri-apps/api/tray'
import { getCurrentWindow } from '@tauri-apps/api/window'

export function showWindow() {
  const window = getCurrentWindow()
  return Promise.all([window.unminimize(), window.show()]).then(() => window.setFocus())
}

export async function tray(labels: { show: string; quit: string }, quit: () => void) {
  const menu = await Menu.new({
    items: [
      { id: 'show', text: labels.show, action: () => showWindow() },
      { id: 'quit', text: labels.quit, action: quit },
    ],
  })
  const icon = await TrayIcon.new({ icon: (await defaultWindowIcon()) ?? undefined, tooltip: 'Squadron', menu, showMenuOnLeftClick: false, action: (event) => event.type === 'Click' && event.button === 'Left' && showWindow() })
  return () => {
    icon.close()
    menu.close()
  }
}

let appMenuInUse: Menu | null = null

export async function appMenu(label: string, quit: () => void) {
  const menu = await Menu.default()
  const [app] = await menu.items()
  const items = app instanceof Submenu ? await app.items() : []
  if (!(app instanceof Submenu) || !(items.at(-1) instanceof PredefinedMenuItem)) return menu.close()
  await app.removeAt(items.length - 1)
  await app.append(await MenuItem.new({ id: 'squadron-quit', text: label, accelerator: 'Cmd+Q', action: quit }))
  await menu.setAsAppMenu()
  const previous = appMenuInUse
  appMenuInUse = menu
  await previous?.close()
}
