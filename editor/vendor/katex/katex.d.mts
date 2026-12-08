declare const katex: {
  renderToString(tex: string, options?: { displayMode?: boolean; throwOnError?: boolean; output?: string }): string
}
export default katex
