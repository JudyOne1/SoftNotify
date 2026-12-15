/** 与 Rust clean_texts 对齐：去空白、截断 100 字、去重、保留顺序并限制条数 */
export const TEXT_POOL_MAX_LENGTH = 100

export function cleanTextPool(texts: string[], maxItems: number): string[] {
  const out: string[] = []
  for (const text of texts) {
    const value = text.trim().slice(0, TEXT_POOL_MAX_LENGTH)
    if (value && !out.includes(value)) out.push(value)
    if (out.length >= maxItems) break
  }
  return out
}

export function addTextsToPool(pool: string[], added: string[], maxItems: number): string[] {
  return cleanTextPool([...pool, ...added], maxItems)
}

export function replaceTextInPool(pool: string[], index: number, next: string, maxItems: number): string[] {
  if (index < 0 || index >= pool.length) return pool
  return cleanTextPool(pool.map((text, i) => (i === index ? next : text)), maxItems)
}

export function removeTextFromPool(pool: string[], index: number): string[] {
  return pool.filter((_, i) => i !== index)
}
