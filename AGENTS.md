# AGENTS.md — このプロジェクトで作業するAIへ

## プロジェクト
「NEXT OFFICE」：日本の小規模IT企業を経営する、ターン制のブラウザゲーム（AI試作所 PROTOTYPE 007）。仕様は `SPEC.md`。
最重要方針：**経営管理システムではなく、社員や会社に愛着が湧く経営ゲーム**にする。

まず読む：`docs/plan.md`（確定した方針）、`docs/balance-log.md`（調整の記録）。

## 構成
| 場所 | 内容 |
| --- | --- |
| `src/core/config.ts` | 調整値（金額・成長量・確率）。数値はここに集める |
| `src/core/types.ts` | 状態モデル（GameState, Employee など） |
| `src/core/init.ts` | 新規ゲーム、案件・候補者の生成 |
| `src/core/month.ts` | 月次処理（1回呼ぶと1か月進む） |
| `src/core/events.ts` | 決裁トレイ・イベント |
| `src/core/actions.ts` | プレイヤーの操作（配置・受注・採用・投資） |
| `src/core/team.ts` | リーダー・現場サポート・相性 |
| `src/core/score.ts` | 期末評価 |
| `src/core/save.ts` / `validate.ts` | 保存と、保存データの検査 |
| `src/ui/office.ts` | 2Dオフィスの描画（状態を読むだけ） |
| `src/ui/app.ts` | 画面（パネル・モーダル） |
| `sim/sim.ts` | バランス確認用シミュレーター（ボット6種） |

## 守ること
1. **ロジックと表示を分ける。** `src/core` は DOM を触らない。`src/ui` はゲーム状態を直接書き換えず、`actions.ts` / `events.ts` の関数を使う。
2. **乱数は `rng.ts` だけを使う**（`Math.random` 禁止）。同じシードで同じ結果になること。
3. **調整値は `config.ts` に置く。** 値を変えたら `docs/balance-log.md` に「何を・なぜ・結果」を追記する。
4. **不具合を直したら `sim/regression.ts` に再現テストを足す。**
5. **状態に項目を足したら**、`validate.ts` の検査と `save.ts` の旧データ移行も更新する（しないと既存のセーブが「壊れている」扱いになる）。
6. **画面に出す文字は必ず `esc()` を通す。** `innerHTML` に未加工の値を入れない。
7. **外部サービス・外部API・ログイン・サーバーを追加しない。** 新しい依存パッケージも相談なしに追加しない。
8. **プレイヤーの操作を増やしすぎない。** 新しい仕組みは、できるだけ「配置や組み合わせで自動的に効く」形にする。
9. スマートフォン（幅390px）で横スクロールが出ないこと。
10. 実在の企業・人物・既存ゲームの素材は使わない。

## 確認コマンド
```
npm install
npx tsc -p .            # 型チェック（エラー0）
npx tsx sim/regression.ts # 回帰テスト（全件成功すること）
npx tsx sim/sim.ts 150  # バランス確認（全戦略が最後まで動くこと）
npm run dev             # 画面確認
npm run build:pages     # 公開版ビルド（dist/。フォント同梱・CSPあり）
```
公開は `main` への push で GitHub Actions が行う（`.github/workflows/pages.yml`）。
公開版の CSP は `vite.config.mts` にある。外部から何かを読み込む変更はしない（必要なら相談）。
シミュレーターの目安：「なにもしない」より考えた戦略（安定経営・人材育成・AI活用）が明確に高く、初回相当（初心者ボット）はほぼ倒産しない。

## 報告のしかた
変更したファイル、変更の理由、確認したこと（型チェック・シミュレーター結果）、残った課題を日本語で短くまとめる。
