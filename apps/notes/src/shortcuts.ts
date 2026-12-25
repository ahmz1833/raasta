export const shortcuts = {
  quickSwitch: { key: "P", alt: false },
  reading: { key: "V", alt: true },
  save: { key: "S", alt: false },
} as const;

type Shortcut = keyof typeof shortcuts;
const apple = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");

export function shortcutLabel(action: Shortcut, aria = false, mac = apple) {
  const { key, alt } = shortcuts[action];
  if (aria) return (mac ? "Meta+" : "Control+") + (alt ? "Alt+" : "") + key;
  return mac ? (alt ? "⌘⌥" : "⌘") + key : (alt ? "Ctrl+Alt+" : "Ctrl+") + key;
}

export function matchesShortcut(event: KeyboardEvent, action: Shortcut, mac = apple) {
  const { key, alt } = shortcuts[action];
  if (event.isComposing || event.shiftKey || event.altKey !== alt) return false;
  if (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return false;
  return alt ? event.code === "Key" + key : event.key.toUpperCase() === key;
}
