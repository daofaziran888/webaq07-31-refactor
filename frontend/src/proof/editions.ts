// 考生校样印次登记：每一次签发（初签 / 勘误 / 补领整份）都留下
// 不可变的题目快照与回执。已交出的考生件凭印次编号永远可以查回原内容，
// 后续撤回、撤换都不会改写旧印次。

import { proofHTML } from './content'
import { printableProofs } from './candidate'
import type { Proof } from './records'

export type EditionKind = '初签' | '勘误' | '补领整份'
/**
 * 印次生命周期：
 * - 已签发：初签件仍可作为当前决定的凭据；
 * - 已出勘误：原印次的失效题已有更正件；
 * - 只可查回：旧件归档，仅允许查回，等待重新确认后补领整份；
 * - 已补领整份：归档后已出具新的完整考生件。
 */
export type EditionState = '已签发' | '已出勘误' | '只可查回' | '已补领整份'

export interface EditionItem {
  /** 对应校样记录 id；旧题被退回后仍可凭它核对。 */
  proofId: string
  number: string
  audience: Proof['audience']
  /** 签发当时经统一清洗的公开正文（快照，不随后续编辑变化）。 */
  bodyHTML: string
  enteredAt: string
}

export interface EditionEvent {
  at: string
  type: '签发' | '试办查询' | '领取' | '归档' | '出勘误' | '补领整份' | '状态变更'
  text: string
  actor?: string
}

export interface Edition {
  /** 印次编号（回执号），例如 YC-20261212-7F3K-01。 */
  id: string
  paper: string
  kind: EditionKind
  state: EditionState
  /** 勘误 / 补领整份所针对的原印次编号。 */
  basedOn?: string
  actor?: string
  createdAt: string
  /** 本次印次实际交付的题目快照（勘误通常只含替换题）。 */
  items: EditionItem[]
  events: EditionEvent[]
}

const EDITION_KEY = 'exam-proof-desk:proof-editions-v1'
const LAST_EDITION_KEY = 'exam-proof-desk:last-proof-edition'
export const EDITIONS_CHANGED_EVENT = 'exam-proof-desk:editions-changed'

export function listEditions(): Edition[] {
  const value = localStorage.getItem(EDITION_KEY)
  if (!value) return []
  try {
    const parsed = JSON.parse(value) as Edition[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function getEdition(id: string): Edition | undefined {
  const trimmed = id.trim()
  return listEditions().find((edition) => edition.id === trimmed)
}

export function lastEditionId(): string {
  return localStorage.getItem(LAST_EDITION_KEY) ?? ''
}

function emitEditionsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(EDITIONS_CHANGED_EVENT))
  }
}

function saveEditions(editions: Edition[]): void {
  localStorage.setItem(EDITION_KEY, JSON.stringify(editions))
  emitEditionsChanged()
}

export function subscribeEditions(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event: StorageEvent): void => {
    if (event.key === EDITION_KEY || event.key === null) listener()
  }
  const onLocalChange = (): void => listener()
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') listener()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(EDITIONS_CHANGED_EVENT, onLocalChange)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(EDITIONS_CHANGED_EVENT, onLocalChange)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

function ymd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}${month}${day}`
}

/** 生成可读且不重复的印次编号。 */
export function generateEditionId(editions: Edition[], now = new Date()): string {
  const dayPrefix = `YC-${ymd(now)}-`
  const sameDay = editions.filter((edition) => edition.id.startsWith(dayPrefix)).length
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const seq = String(sameDay + 1 + attempt).padStart(2, '0')
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
    const candidate = `${dayPrefix}${rand}-${seq}`
    if (!editions.some((edition) => edition.id === candidate)) return candidate
  }
  return `${dayPrefix}${Date.now().toString(36).toUpperCase()}`
}

/** 单个校样记录转为印次快照项（正文经统一清洗）。 */
export function toEditionItem(proof: Proof): EditionItem {
  return {
    proofId: proof.id,
    number: proof.number,
    audience: proof.audience,
    bodyHTML: proofHTML(proof.body),
    enteredAt: proof.enteredAt,
  }
}

/** 按当前准印决定为整份考生件制作快照（与下载文档同一选择器/清洗器）。 */
export function snapshotCandidateItems(proofs: Proof[], paper: string): EditionItem[] {
  return printableProofs(proofs, paper).map(toEditionItem)
}

export interface CreateEditionInput {
  paper: string
  kind: EditionKind
  items: EditionItem[]
  basedOn?: string
  actor?: string
  state?: EditionState
  eventText?: string
}

export function createEdition(input: CreateEditionInput): Edition {
  const editions = listEditions()
  const now = new Date().toISOString()
  const edition: Edition = {
    id: generateEditionId(editions),
    paper: input.paper.trim(),
    kind: input.kind,
    state: input.state ?? '已签发',
    basedOn: input.basedOn,
    actor: input.actor?.trim() || undefined,
    createdAt: now,
    items: input.items,
    events: [
      {
        at: now,
        type: '签发',
        text: input.eventText ?? `签发${input.kind}，共 ${input.items.length} 题`,
        actor: input.actor?.trim() || undefined,
      },
    ],
  }
  saveEditions([...editions, edition])
  localStorage.setItem(LAST_EDITION_KEY, edition.id)
  return edition
}

/** 给已有印次追加办理事件并可选更新状态（旧快照内容永不改写）。 */
export function appendEditionEvent(
  id: string,
  event: Omit<EditionEvent, 'at'> & { at?: string },
  nextState?: EditionState,
): Edition | undefined {
  const editions = listEditions()
  const edition = editions.find((entry) => entry.id === id)
  if (!edition) return undefined
  edition.events.push({ at: event.at ?? new Date().toISOString(), ...event })
  if (nextState) edition.state = nextState
  saveEditions(editions)
  return edition
}

export function findChildEditions(baseId: string, kind?: EditionKind): Edition[] {
  return listEditions()
    .filter((edition) => edition.basedOn === baseId)
    .filter((edition) => (kind ? edition.kind === kind : true))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** 回执 JSON 内容（考务持有的印次凭据，含快照与事件链）。 */
export function buildReceiptJSON(edition: Edition): string {
  return JSON.stringify(
    {
      回执名称: '考生校样印次回执',
      印次编号: edition.id,
      试卷号: edition.paper,
      签发类型: edition.kind,
      印次状态: edition.state,
      原印次编号: edition.basedOn ?? null,
      经办人: edition.actor ?? '',
      签发时间: edition.createdAt,
      题目: edition.items.map((item) => ({
        题号: item.number,
        校样记录: item.proofId,
        用途: item.audience,
        签发正文HTML: item.bodyHTML,
      })),
      办理记录: edition.events,
    },
    null,
    2,
  )
}
