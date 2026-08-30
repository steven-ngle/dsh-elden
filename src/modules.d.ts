// esbuild loads these imports via its loader config (see build.mjs).
declare module '*.woff2' {
  const dataUrl: string
  export default dataUrl
}
declare module '*.css' {
  const text: string
  export default text
}
