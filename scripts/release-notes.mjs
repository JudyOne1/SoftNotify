#!/usr/bin/env node
/**
 * 从 CHANGELOG.md 里取出某个 tag 对应的那一节，写成 GitHub Actions 的 step output。
 *
 * 用法：node scripts/release-notes.mjs v0.8.1 >> "$GITHUB_OUTPUT"
 *
 * 为什么要这么绕：tauri-action 的 releaseBody 只收字符串，没有「从文件读」的入参。
 * 把正文写死在 workflow 里，就等于每次发版都要改两处 YAML 和 CHANGELOG；
 * 这里让 Release 页面直接吃 CHANGELOG 的那一节，两边只有一处真相。
 */
import { readFileSync } from 'node:fs'

const tag = process.argv[2] ?? ''
const version = tag.replace(/^v/, '')
const md = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')

const body = []
let capturing = false
for (const line of md.split('\n')) {
  const heading = /^##\s+\[?([^\]\s]+)\]?/.exec(line)
  if (heading) {
    // 命中目标那一节之后，遇到下一个一级条目就收手
    if (capturing) break
    capturing = heading[1] === version
    continue
  }
  if (capturing) body.push(line)
}

const text = body.join('\n').trim()
if (!text) {
  console.error(`CHANGELOG.md 里没有 ${version} 这一节，先补上再发版`)
  process.exit(1)
}

// GitHub Actions 的多行 output 语法；本地直接跑时这几行也只是普通的 stdout
process.stdout.write(`body<<CHANGELOG_EOF\n${text}\nCHANGELOG_EOF\n`)
