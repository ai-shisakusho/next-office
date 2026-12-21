import { defineConfig, type Plugin } from 'vite';

// `vite build --mode pages`：AI試作所（GitHub Pages）向けの公開版
//  - フォントを同梱し、外部（Google Fonts）へ通信しない
//  - CSP で、自分のサイト以外からは何も読み込めないようにする
// 公開先（SNSでURLを共有したときのカード表示に使う）
const SITE = 'https://ai-shisakusho.github.io/next-office/';
const OGP = [
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="NEXT OFFICE">',
  '<meta property="og:description" content="小さなIT企業の社長になって、社員と一緒に会社を育てるブラウザゲーム（AI試作所 PROTOTYPE 007）">',
  `<meta property="og:url" content="${SITE}">`,
  `<meta property="og:image" content="${SITE}og.png">`,
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta name="twitter:card" content="summary_large_image">',
].join('\n');

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // 能力バーの幅（style属性）に使う
  "img-src 'self' data: blob:", // 社員の顔はブラウザ内で描いて data: で表示する
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "manifest-src 'none'",
].join('; ');

function pagesHtml(): Plugin {
  return {
    name: 'pages-html',
    transformIndexHtml(html) {
      return html
        .replace(/\s*<link rel="preconnect"[^>]*>/g, '')
        .replace(/\s*<link href="https:\/\/fonts\.googleapis\.com[^>]*>/g, '')
        .replace(/\s*<meta name="claude:search"[^>]*>/, '')
        .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="referrer" content="no-referrer">`)
        .replace('</title>', `</title>\n${OGP}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  return {
    base: './',
    build: { outDir: 'dist', assetsInlineLimit: 0 },
    define: { 'import.meta.env.VITE_SELF_FONTS': JSON.stringify(pages ? '1' : '0'), 'import.meta.env.VITE_SITE_URL': JSON.stringify(pages ? SITE : '') },
    plugins: pages ? [pagesHtml()] : [],
  };
});
