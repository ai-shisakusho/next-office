import './style.css';
// 公開版ではフォントを同梱する（ほかの版は Google Fonts から読み込む）
if (import.meta.env.VITE_SELF_FONTS === '1') import('./fonts');
import { bindAdvance, boot } from './ui/app';

bindAdvance();
// ドット絵フォントの読み込みを待ってから描画を始める（待ちすぎない）
const fontsReady = (document as Document & { fonts?: FontFaceSet }).fonts?.ready ?? Promise.resolve();
Promise.race([fontsReady, new Promise(r => setTimeout(r, 1500))]).then(boot);
