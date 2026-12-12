import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import { listProofs, subscribeProofs, type Proof } from './records'
import { listEditions, subscribeEditions, type Edition } from './editions'

/** 校样列表：挂载即读，登记/办理/其他窗口撤回后自动刷新。 */
export function useProofs(): Ref<Proof[]> {
  const proofs = ref<Proof[]>(listProofs())
  let unsubscribe: (() => void) | undefined
  onMounted(() => {
    proofs.value = listProofs()
    unsubscribe = subscribeProofs(() => {
      proofs.value = listProofs()
    })
  })
  onUnmounted(() => unsubscribe?.())
  return proofs
}

/** 印次台账：同样跨窗口实时刷新。 */
export function useEditions(): Ref<Edition[]> {
  const editions = ref<Edition[]>(listEditions())
  let unsubscribe: (() => void) | undefined
  onMounted(() => {
    editions.value = listEditions()
    unsubscribe = subscribeEditions(() => {
      editions.value = listEditions()
    })
  })
  onUnmounted(() => unsubscribe?.())
  return editions
}

/** 手动刷新后仍可复用订阅；动作落盘后调用 refresh 立即同步本组件。 */
export function refreshProofs(): Proof[] {
  return listProofs()
}

export function refreshEditions(): Edition[] {
  return listEditions()
}
