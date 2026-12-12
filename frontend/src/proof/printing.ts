// 浏览器下载与公开文档组装。所有考生件都由 candidate.ts 的同一套
// 选择/渲染函数生成，预览与下载不存在第二套过滤或清洗逻辑。

import {
  buildCandidateDocument,
  candidateFileName,
  renderCandidateBody,
  renderHtmlDocument,
} from './candidate'
import { buildReceiptJSON, type Edition } from './editions'
import type { Proof } from './records'

/** 兼容旧入口：构造完整考生校样文档字符串。 */
export function buildPrintDocument(proofs: Proof[], paper: string): string {
  return buildCandidateDocument(proofs, paper)
}

/** 兼容旧入口：下载当前准印考生题组成的考生校样。 */
export function downloadPrintDocument(proofs: Proof[], paper: string): void {
  downloadTextFile(candidateFileName(paper), buildCandidateDocument(proofs, paper), 'text/html;charset=utf-8')
}

/** 通用文本文件下载（Blob + 临时锚点）。 */
export function downloadTextFile(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** 印次快照对应的正文片段（供查回弹窗原样渲染，与下载文件 body 一致）。 */
export function editionBodyHTML(edition: Edition): string {
  const items = edition.items.map((item) => ({ number: item.number, html: item.bodyHTML }))
  return renderCandidateBody(edition.paper, items, edition.kind === '勘误' ? '考生校样勘误' : '考生校样')
}

/** 按印次快照重建该次实际交付的公开文档（初签/补领为整份，勘误为更正件）。 */
export function buildEditionDocument(edition: Edition): string {
  const heading = edition.kind === '勘误' ? `考生校样勘误 ${edition.paper}` : `考生校样 ${edition.paper}`
  return renderHtmlDocument(heading, editionBodyHTML(edition))
}

export function editionFileName(edition: Edition): string {
  const safeId = edition.id.replace(/[^A-Za-z0-9_-]+/g, '-')
  if (edition.kind === '勘误') return `erratum-${safeId}.html`
  if (edition.kind === '补领整份') return `proof-reissue-${safeId}.html`
  return `proof-${safeId}.html`
}

export function receiptFileName(edition: Edition): string {
  return `receipt-${edition.id.replace(/[^A-Za-z0-9_-]+/g, '-')}.json`
}

export function downloadEditionDocument(edition: Edition): void {
  downloadTextFile(editionFileName(edition), buildEditionDocument(edition), 'text/html;charset=utf-8')
}

export function downloadEditionReceipt(edition: Edition): void {
  downloadTextFile(receiptFileName(edition), buildReceiptJSON(edition), 'application/json;charset=utf-8')
}
