# ADR Calibration Log

ADR の判断ミスを差し戻し受けた際の記録。`/adr-calibrate` のインプット。

---

### [2026-05-13] ADR-0002 の差し戻し

- **状況**: `--children` を既定化する変更で、旧 `--children` / `-c` を「後方互換のため no-op alias として温存」と決定
- **実際の判断**: 死コード温存 OK
- **期待された判断**: 死コードは削除
- **差し戻し理由**: v0.1.0 で stability promise がない pre-1.0 CLI に対して、no-op alias を「互換」名目で残すのは CLAUDE.md の "Avoid backwards-compatibility hacks... Don't use feature flags or backwards-compatibility shims when you can just change the code" に反する。代わりに just change the code すべき
- **反映先**: ADR-0002 の決定内容・却下選択肢・リスクレベル節を更新、`--children` / `-c` を実装から削除
- **更新内容**:
  - 「`--children` / `-c` を後方互換のため残す」→「削除する」
  - 却下選択肢に「no-op alias として残す」を追加（差し戻し理由付き）
  - 教訓: pre-1.0 / 内部 CLI で「互換のため残す」を提案する前に、「stability promise があるか」を必ず確認する。なければ削除一択
