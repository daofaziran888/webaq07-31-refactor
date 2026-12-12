// 考生校样的“同一次准印决定”：
// 考生预览与实际下载共用同一个选择器和同一套章节渲染，
// 因此同一已准印题在两个公开入口中的题号、允许的强调与列表顺序完全一致。

import { proofHTML } from './content'
import type { Proof } from './records'

export const CANDIDATE_AUDIENCE = '考生' as const
export const APPROVED_STATUS = '准印' as const

/** 唯一的考生签发判定：同试卷、用途为考生、当前状态为准印。 */
export function isCandidateProof(
  proof: Pick<Proof, 'paper' | 'audience' | 'status'>,
  paper: string,
): boolean {
  return proof.paper === paper && proof.audience === CANDIDATE_AUDIENCE && proof.status === APPROVED_STATUS
}

/**
 * 取出当前可签发的考生题，保持登记（存储）顺序。
 * 预览、下载、印次快照都只能经过这里，禁止各入口自行过滤。
 */
export function printableProofs(proofs: Proof[], paper: string): Proof[] {
  return proofs.filter((proof) => isCandidateProof(proof, paper))
}

export function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface CandidateItemView {
  proofId: string
  number: string
  /** 已经过白名单清洗的公开正文 HTML，不含任何属性或内部标记。 */
  html: string
}

/** 按当前准印决定构造章节视图（每次调用都重新读取，不借用旧预览）。 */
export function buildCandidateItems(proofs: Proof[], paper: string): CandidateItemView[] {
  return printableProofs(proofs, paper).map((proof) => ({
    proofId: proof.id,
    number: proof.number,
    html: proofHTML(proof.body),
  }))
}

/** 单个题目的公开章节标记；预览注入与下载文件逐字一致。 */
export function renderQuestionSection(item: { number: string; html: string }): string {
  return `<section><h2>第 ${escapeText(item.number)} 题</h2><div>${item.html}</div></section>`
}

/** 考生件正文（h1 + 各题章节），预览容器注入的就是这一段。 */
export function renderCandidateBody(
  paper: string,
  items: Array<{ number: string; html: string }>,
  heading = '考生校样',
): string {
  const head = `${escapeText(heading)} ${escapeText(paper)}`
  return `<h1>${head}</h1>${items.map(renderQuestionSection).join('')}`
}

export function renderHtmlDocument(title: string, body: string): string {
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeText(title)}</title>`,
    '</head>',
    `<body>${body}</body>`,
    '</html>',
    '',
  ].join('\n')
}

/** 考生预览页 v-html 使用的正文片段。 */
export function candidateBodyHTML(proofs: Proof[], paper: string): string {
  return renderCandidateBody(paper, buildCandidateItems(proofs, paper))
}

/** 实际下载的完整考生校样文档。 */
export function buildCandidateDocument(proofs: Proof[], paper: string): string {
  const items = buildCandidateItems(proofs, paper)
  return renderHtmlDocument(`考生校样 ${paper}`, renderCandidateBody(paper, items))
}

/** 文件名中的试卷号清洗，避免路径分隔符。 */
export function safePaperFilePart(paper: string): string {
  const cleaned = paper.trim().replace(/[\\/:*?"<>|\s]+/g, '-')
  return cleaned || 'paper'
}

export function candidateFileName(paper: string): string {
  return `proof-${safePaperFilePart(paper)}.html`
}
