# 부품 목록 · My parts · Build this 규칙 (09-01 · 02 · 04 · 05 · 06)

코드: `apps/api/src/lib/parts/*`, `lib/queries/{project,parts,part-colors}.ts`, `actions/{parts,part-colors}.ts`. 테스트: `apps/api/test/parts-*.test.ts`, `parts-*.int.test.ts`, E2E `32-choose-colour`.

## BOM (09-01)
- `bom()`의 합계는 `parts.json`의 인스턴스 수와 같다. 줄(같은 부품 · 같은 색)의 개수를 더해도, 줄마다 `ids`를 모아도 같다.
- parts.json에 색 정의가 없는 코드도 줄로 남는다(이름 `Colour N`) — 다른 색에 합치거나 버리지 않는다.
- **일부러 빼는 것**: ① 단계(`steps`)는 단계 번호가 있는 인스턴스만 센다 — 번호 없는 것은 어느 단계에도 들지 않는다. ② 부품 목록을 볼 수 없는 사람(`viewParts` 정책, 공개 전 초안)은 BOM 전체를 못 받는다. 일부만 보여 주지 않는다.

## 색을 정해야 하는 줄 (09-04 · 09-06) — `colour-choice.ts`
| 이유 | 어떤 줄 | Build this |
|---|---|---|
| `unknown` | 본색 16 · 외곽선색 24 · 카탈로그와 파일 모두 모르는 코드 | 늘 `check`. 가진 것으로 세지 않고(have 0), 같은 부품을 어떤 색으로든 가졌으면 "비슷한 것"으로만 알린다 |
| `nomatch` | 진짜 색이지만 BrickLink 색이 없다 | 더 가져야 할 때만 `check`, 다 가졌으면 `have` |

- 사용자가 고른 색은 `bom_color_choices`(사용자 + 버전 + 줄)에 따로 저장한다. 모델 · BOM은 건드리지 않는다. 고른 줄은 일반 색 줄처럼 견주고(`colour: null`), 지우면 처음 상태로 돌아간다.
- 고른 색이 쓰이는 곳: Build this(`buildThis`), 모자란 부품 CSV · BrickLink XML(`/api/projects/:id/missing`), 모자란 부품으로 만드는 Wanted List, 전체 BOM CSV의 "Your colour" 두 칸(로그인 + 고른 것이 있을 때만).
- 고른 색이 BOM에 이미 있는 색과 같으면 한 묶음으로 견준다. 가진 것은 원래 그 색이던 줄이 먼저 가져간다.

## 가져오기 (09-02 · 09-05) — `io.ts` · `import-rows.ts`
- 수량은 1 ~ 100,000의 정수만. 0 · 음수 · 0.5(내림하면 0) · 숫자 아님 · 너무 큼은 그 줄을 건너뛰고 "n skipped"로 센다(깎거나 0으로 두지 않는다). 부품 번호는 영문 · 숫자 · `._-` 40자까지. Rebrickable 색은 정수만.
- 같은 부품 · 색 · 상태가 한 파일에 여러 줄이면 한 줄로 합쳐 넣는다.
- **애매하면 고르지 않고 `needsCheck`**: BrickLink 번호가 LDraw 부품 둘 이상 · LDraw에 없음 · 색 없음 · 색 짝 없음 · 색 칸이 정수 아님 · Rebrickable 색 짝 없음 → 색은 16으로 두고 이유를 남긴다. 확인이 필요한 줄은 갖고 있는 것으로 세지 않는다.
- **BrickLink 상태**: `N` 새것 · `U` 중고. 상태 칸이 없는 목록(세트 · 부품 목록 내보내기)은 상태를 말하지 않는 것이라 기본인 새것으로 넣는다(Rebrickable CSV와 같다). 칸이 `X`(any)이거나 모르는 글자면 새것으로 넣되 "condition is “any” … confirm it"로 확인 필요를 남긴다.
- LDraw → BrickLink: 본색(16)은 "choose a colour", 이름이 바뀐 부품(`~Moved`)은 "renamed in LDraw", BrickLink 색이 없으면 "has no BrickLink match"를 내보내기 REMARKS에 `Check: …`로 남긴다. 숫자 번호인데 카탈로그에 BrickLink 번호가 없는 부품은 LDraw 번호를 그대로 쓴다(대부분 같다 — 카탈로그의 약 5천 개) — 이것은 일부러 확인 표시를 달지 않는다.
