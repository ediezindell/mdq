# mdq

Extract Markdown sections by heading — **AST-based, not regex**.

`grep` で Markdown を切り出すと code block 内の `#` や Setext heading で壊れる。
mdq は remark で AST に parse してから heading を引くので、その手の事故が起きない。

## Install

Node.js **24+** が必要（`.ts` を native 実行する）。

```bash
npm i -g github:ediezindell/mdq
# あるいは
npm i -g ediezindell/mdq
```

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

子見出し配下も含める:

```bash
mdq README.md install --children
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

- default: マッチした heading の直後から、次の **任意 depth** の heading の直前まで（= 子見出しの中身は出ない）
- `--children`: 次に現れる **同 depth 以下** の heading の直前まで（= sub-section ごと）

heading 自体は出力に含まれない（「中のコンテンツのみ」が仕様）。

### Multiple matches

複数マッチした場合は順に全部出力（空行 1 行区切り）。区切り heading は挿入しない。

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
npm install
npm test            # node --test test/*.test.ts
npm run typecheck   # tsc --noEmit
./src/mdq.ts fixtures/basic.md install
```

## License

MIT
