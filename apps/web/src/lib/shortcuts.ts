/** The modifier used by the app's global shortcuts on the current platform. */
export function isMacPlatform(platform?: string): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator as Navigator & { userAgentData?: { platform?: string } } : undefined;
  const value = (platform ?? nav?.userAgentData?.platform ?? nav?.platform ?? nav?.userAgent ?? '').toLowerCase();
  return value.includes('mac') || value.includes('iphone') || value.includes('ipad');
}

export function shortcutModifier(platform?: string): '⌘' | 'Ctrl' {
  return isMacPlatform(platform) ? '⌘' : 'Ctrl';
}

export function shortcutLabel(key: string, platform?: string): string {
  return `${shortcutModifier(platform)}+${key.toUpperCase()}`;
}
