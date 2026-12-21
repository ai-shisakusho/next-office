# NEXT OFFICE

**AI試作所 PROTOTYPE 007**

小さなIT企業の社長になって、社員と一緒に会社を育てるブラウザゲームです。
SES（客先常駐）と受託開発で稼ぎながら、新人を研修やメンターで育て、採用やAIへの投資を決めていきます。
経営管理のシミュレーターではなく、**社員や会社に愛着が湧くこと**をいちばん大切にしています。

▶ 遊ぶ：`https://ai-shisakusho.github.io/next-office/`

## どんなゲーム？
- 1か月ずつ進むターン制。毎月「決裁カードを選ぶ → 社員の担当を決める → 翌月へ」の3ステップ
- 社員には個性・伸び方・個人目標・相性があり、ドット絵のオフィスで働く
- ふとしたきっかけで起きる「隠し覚醒」、長い年月の先にある「最終形」
- 最長5年（おまけの「リアル成長モード」は10年）続けられる。シナリオ5種と金・銀・銅のメダル、図鑑・実績、殿堂入りした社員の「転生」
- PC・スマートフォンどちらでも遊べる

## データとプライバシー
- ログイン・サーバー・外部APIはありません。
- 遊んだ記録は、遊んでいる**ブラウザの中（localStorage）にだけ**保存されます。
- ゲームが自動で外部へ送ることはありません。「Xで自慢する」で投稿画面を開いたときだけ、その投稿文がURLでXに渡ります（投稿するかは本人が決めます）。
- 公開版は CSP で、自分のサイト以外からは何も読み込めないようにしています。フォントも同梱しています。
- 公開版の「Xで自慢する」の文章には、このページのURLが入ります（投稿にカードが表示されます）。

## 開発
```
npm install
npm run dev          # 開発サーバー
npm test             # 回帰テスト
npm run sim -- 150   # バランス確認（ボット6種 × 150回）
npm run build        # 通常ビルド（フォントは Google Fonts から読み込む）
npm run build:pages  # 公開版ビルド（フォント同梱・CSPあり）→ dist/
```
- 技術：TypeScript ＋ Vite。フレームワークなし。画面は DOM ＋ Canvas 2D
- 構成と開発ルールは [`AGENTS.md`](AGENTS.md)、仕様は [`SPEC.md`](SPEC.md)、調整の記録は [`docs/balance-log.md`](docs/balance-log.md)

## 公開
`main` に push すると、GitHub Actions がテスト → 公開版ビルド → GitHub Pages への公開まで行います（`.github/workflows/pages.yml`）。
リポジトリの Settings → Pages で、Source を「GitHub Actions」にしておいてください。

## クレジット
フォントのライセンスなどは [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照してください。登場する会社・人物・取引先はすべて架空です。
