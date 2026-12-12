export type Audience = '考生' | '内部'
export type ProofStatus = '待校' | '准印' | '退回'

export interface ProofInput {
  paper: string
  number: string
  body: string
  audience: Audience
  note: string
}

export interface Proof extends ProofInput {
  id: string
  status: ProofStatus
  enteredAt: string
}

const KEY = 'exam-proof-desk:print-proof-v1'
export const PROOFS_CHANGED_EVENT = 'exam-proof-desk:proofs-changed'

export function listProofs(): Proof[] {
  const value = localStorage.getItem(KEY)
  if (!value) return []
  try {
    const parsed = JSON.parse(value) as Proof[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function emitProofsChanged(): void {
  // 非浏览器环境（如 Node 单测）没有 window，静默跳过。
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PROOFS_CHANGED_EVENT))
  }
}

function saveProofs(proofs: Proof[]): void {
  localStorage.setItem(KEY, JSON.stringify(proofs))
  emitProofsChanged()
}

export function getProof(id: string): Proof | undefined {
  return listProofs().find((entry) => entry.id === id)
}

/** 生成记录 id；安全上下文用 randomUUID，非安全 HTTP 来源退回随机串。 */
function newProofId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function registerProof(input: ProofInput): Proof {
  const proof: Proof = {
    ...input,
    paper: input.paper.trim(),
    number: input.number.trim(),
    id: newProofId(),
    status: '待校',
    enteredAt: new Date().toISOString(),
  }
  if (!proof.paper || !proof.number || !proof.body.trim()) {
    throw new Error('请输入试卷号、题号和校样正文')
  }
  saveProofs([...listProofs(), proof])
  return proof
}

export function markProof(id: string, status: Exclude<ProofStatus, '待校'>): void {
  const proofs = listProofs()
  const proof = proofs.find((entry) => entry.id === id)
  if (!proof) throw new Error('找不到该份校样')
  proof.status = status
  saveProofs(proofs)
}

/**
 * 订阅校样变化：
 * - 同一窗口内的登记/准印/退回通过自定义事件即时刷新；
 * - 另一窗口写入 localStorage 会触发 storage 事件；
 * - 页面重新可见时再读一次，兜底漏事件。
 * 返回取消订阅函数。
 */
export function subscribeProofs(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event: StorageEvent): void => {
    if (event.key === KEY || event.key === null) listener()
  }
  const onLocalChange = (): void => listener()
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') listener()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(PROOFS_CHANGED_EVENT, onLocalChange)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(PROOFS_CHANGED_EVENT, onLocalChange)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
