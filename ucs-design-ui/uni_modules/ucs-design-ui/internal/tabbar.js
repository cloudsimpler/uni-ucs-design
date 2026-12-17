const reserved = new Set(['item', 'overlay', 'panel', '_', '_ctx', '__vInternal', '__proto__', 'constructor', 'prototype'])

export function isTabValue(value) {
  return typeof value === 'string' && !!value.trim() && !value.startsWith('$') && !reserved.has(value)
}
