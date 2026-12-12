// 考生校样公开内容的唯一清洗与渲染入口。
//
// 考生预览（candidate.html / /candidate）与实际下载的考生件（初签、勘误、
// 补领整份）都必须经过这里：只保留白名单标签，且一律重新创建元素，
// 因此源稿上的 class/style/id/data-* 等装饰属性或内部标记不会进入任何
// 公开结果；标签顺序（含 <ol>/<ul>/<li> 列表顺序）按源稿原样保留。

export const PROOF_ALLOWED_TAGS = new Set(['P', 'BR', 'EM', 'STRONG', 'OL', 'UL', 'LI'])

export function proofBody(source: string): DocumentFragment {
  const input = document.createElement('template')
  input.innerHTML = source

  function copy(parent: Node, output: Node): void {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        // 文本节点原样保留，绝不解析为标签，从根上杜绝脚本/属性注入。
        output.appendChild(document.createTextNode(node.textContent ?? ''))
        continue
      }
      if (node.nodeType === Node.COMMENT_NODE || node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) {
        // 注释、处理指令属于内部标记，公开结果中直接丢弃。
        continue
      }
      if (!(node instanceof Element)) continue
      if (PROOF_ALLOWED_TAGS.has(node.tagName)) {
        // 用白名单标签新建元素：源元素携带的任何属性都不会被复制。
        const element = document.createElement(node.tagName.toLowerCase())
        copy(node, element)
        output.appendChild(element)
      } else {
        // 非白名单标签（span/div/script/img/带属性的装饰标签等）：
        // 去掉外壳、保留其中的合法内容与顺序。
        copy(node, output)
      }
    }
  }

  const safe = document.createDocumentFragment()
  copy(input.content, safe)
  return safe
}

export function proofHTML(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.innerHTML
}

/** 语义别名：公开校样 HTML 的规范清洗函数。 */
export const sanitizeProofHTML = proofHTML
