// Elden Ring uses Agmena Pro for its announcements, a light Garamond-style
// serif. Cormorant Garamond is the closest free face. It is embedded as a
// data URI (no network request) and subset to A–Z + space, since everything
// goes through `text-transform: uppercase` anyway — that keeps it at 4 kB.
//
// License: SIL Open Font License 1.1, see assets/OFL.txt.
import cormorant from '../../assets/cormorant-subset.woff2'

export const fontFace = `@font-face {
  font-family: 'Cormorant Subset';
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url(${cormorant}) format('woff2');
}`
