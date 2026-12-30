import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// David, 2026-12-30: no long dashes in anything Coast says (DESIGN.md, "Words").
// A dash alone still stands for an empty value, as in "— mi". Comments are free.

const files = (readdirSync('src', { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
  .map((f) => join('src', f))

function sentencesWithDashes(file: string): string[] {
  const source = ts.createSourceFile(
    file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const found: string[] = []
  const visit = (node: ts.Node) => {
    const isText = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)
    if (isText && node.text.includes('—') && !/^\s*—( mi)?\s*$/.test(node.text)) {
      found.push(`${file}: ${node.text.trim().replace(/\s+/g, ' ')}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

describe('long dashes', () => {
  it('never appear in the words Coast shows', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(files.flatMap(sentencesWithDashes)).toEqual([])
  })
})
