# mdq

Extract Markdown sections by heading — **AST-based, not regex**.

`grep` で Markdown を切り出すと code block 内の `#` や Setext heading で壊れる。
mdq は remark で AST に parse してから heading を引くので、その手の事故が起きない。

## Install

Node.js **24+** が必要。

```bash
npm i -g github:ediezindell/mdq
# あるいは
npm i -g ediezindell/mdq
```

install 時に [`tsgo`](https://github.com/microsoft/typescript-go)（TypeScript の Go 製ネイティブ実装、v7.x preview）で `dist/` を生成する。`prepare` script 経由なので追加の手作業は不要。

## Usage

```bash
mdq <file> <pattern> [options]
mdq <pattern> [options]            # reads stdin
cat README.md | mdq <pattern>
```

### Examples

部分一致（case-insensitive）:

```bash
mdq README.md install
```

正規表現:

```bash
mdq README.md "/^install$/i"
```

子見出し配下は既定で含まれる。マッチ見出し直下の本文だけ欲しい場合は:

```bash
mdq README.md install --no-children
```

親見出しも前に出す:

```bash
mdq README.md install --parents
```

AST メタ付き JSON:

```bash
mdq README.md install --json
```

stdin:

```bash
cat README.md | mdq install
```

ファイル `-` も stdin として扱う。

### Pattern syntax

| 形式 | 意味 |
|---|---|
| `foo` | heading text に対する部分一致（case-insensitive） |
| `/foo/i` | JS RegExp（flags は `gimsuy`） |

### Scope

- default: マッチした heading 自身 + 直後から、次の **同 depth 以下** の heading の直前まで（= sub-section ごと抽出）
- `--no-children`: 次に現れる **任意 depth** の heading の直前まで（= マッチ見出し直下の本文だけ）
- `--children` / `-c`: 既定と同じ（後方互換のため残置、no-op）
- `--parents`: 祖先見出し（H1 → ... → マッチ）も前に出す。`--no-children` と組み合わせ可

`--json` 出力では `--parents` 指定時のみ各セクションに `parents` 配列が含まれる。

### Multiple matches

複数マッチした場合、Markdown 出力は **AST 上の出現順にマージ + dedup** された 1 つの文書になる。
共通の祖先（`--parents` 時）や重複する範囲（`--children` で内側のマッチを覆う場合等）は 1 回だけ出力される。

`--json` は per-section の構造を維持する（dedup なし）。

### Exit codes

| code | 意味 |
|---|---|
| 0 | 1 件以上マッチ |
| 1 | マッチなし / 読み込みエラー |
| 2 | usage / regex syntax error |

## なぜ AST?

- fenced code block 内の `# foo` を heading にしない
- Setext heading (`---` / `===` underline) を正しく拾う
- GFM 拡張（table 等）を取りこぼさない（`remark-gfm` 経由）

これらは regex 派生ツールで毎回壊れる箇所。

## Development

```bash
npm install                       # tsgo で dist/ も自動 build される（prepare script）
npm test                          # node --test test/*.test.ts
npm run typecheck                 # tsgo --noEmit
npm run build                     # tsgo -p tsconfig.build.json
./src/mdq.ts fixtures/basic.md install  # Node 24+ の native TS strip で src 直接実行も可
```

## License

MIT
