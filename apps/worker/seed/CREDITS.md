# 시드 사진 출처

데모 데이터에 쓰는 사진은 모두 Wikimedia Commons의 자유 이용 사진이다. 앱은 사진마다 출처를 표시한다(`media.credit`).

같은 12장을 가입 화면 옆 사진으로도 쓴다(`apps/web/public/showcase/NN.jpg`, 목록은 `apps/api/src/lib/showcase-stock.ts`). 실제 작품이 모이기 전까지만이고, 화면의 "Photo credits"에 작가와 라이선스를 밝힌다.

| 파일 | 작품 | 작가 | 라이선스 | 원본 |
|---|---|---|---|---|
| photos/00.jpg | Steampunk Elephant | FOXduFutur | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Lego_steampunk_elephant_by_Foxdufutur.jpg |
| photos/01.jpg | Dieselpunk Wolf Spider | The Magic Tuba Pixie | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Lego_MOC_Dieselpunk_Wolf_Spider.jpg |
| photos/02.jpg | Egg Fighter | Mark Anderson from Schuamburg | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:LEGO_MOC-004_Egg_Fighter_Spaceship.jpg |
| photos/03.jpg | Classic Space Dropship | Bill Ward from El Cerrito, CA, USA | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Lego_Classic_Space_Dropship_-_MOC_Lego_model_on_display_at_Bricks_by_the_Bay_2013_in_Santa_Clara,_California.jpg |
| photos/04.jpg | Optimus Prime Truck | David Luders | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Lego_Technic_MOC_Optimus_Prime_Truck.jpg |
| photos/05.jpg | Great Pyramid of Giza | Hasan Kabalak | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Lego_MOC_Great_Pyramid_of_Giza.jpg |
| photos/06.jpg | Return of the King | Bill Ward from El Cerrito, CA, USA | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Alterians_await_the_Return_of_the_King,_Lego_diorama_by_Dorothy_Whitman_-_Bricks_Cascade_2017.jpg |
| photos/07.jpg | Neo Classic Hangar | Louis K. from Berlin | CC BY-SA 2.0 | https://commons.wikimedia.org/wiki/File:Lego_NCS_(Neo_Classic_Space)_Hangar_and_LL_1308-43_Explorer_spacecraft_-_LUG_Showcase_Berlin_-_Creation_by_Louis_Krawen.jpg |
| photos/08.jpg | Brick Dragon | Tim Green | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Lego_Dragon.jpg |
| photos/09.jpg | Himeji Castle | Nzquincyma | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Himeji_Castle_Lego.jpg |
| photos/10.jpg | Custom Chess Set | Noah Wulf | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Custom_Lego_Chess_Set.jpg |
| photos/11.jpg | Nomad | legoalbert from Hungary | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Nomad_(8571734309).jpg |

# 3D 샘플 모델 출처

`samples/`의 모델은 LDraw Official Model Repository(OMR)에서 받은 그대로다(바이트 하나 바꾸지 않았다 — `.gitattributes`가 줄바꿈도 그대로 둔다). 파일의 모든 구역에 `0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt` 줄이 있고, LDraw.org의 CAreadme.txt는 이것을 Creative Commons Attribution 2.0(CC BY 2.0)으로 읽으라고 한다. 앱은 작품 설명과 라이선스 칸에 출처 · 작가 · 라이선스를 적는다(`apps/worker/src/seed.ts`).

| 파일 | 모델 | 작가 | 라이선스 | 원본 | 받은 날 | 고친 것 |
|---|---|---|---|---|---|---|
| samples/gingerbread-house-10267.mpd | Gingerbread House (10267-1) | Orion Pobursky [OrionP] (모델) · Gerald Lasser [GeraldLasser] (파일에 든 비공식 부품 35649 · 20310과 그 하위 부품) | CC BY 2.0 — https://creativecommons.org/licenses/by/2.0/ | https://library.ldraw.org/omr/sets/1375 · 파일 https://library.ldraw.org/media/omr_models/1694/10267-1.mpd (SHA-256 `37887387b550bf1482b79f01b12543d08a034c5b10f0e1b5c717b3af79c000de`, 118,929 bytes) | 2026-12-06 | 없음 |

LEGO는 LEGO Group의 상표이고, LEGO Group은 Lefa를 후원 · 승인 · 보증하지 않는다. 10267은 LEGO Group이 낸 세트이고, LDraw 파일은 팬이 디지털로 다시 만든 것이다 — 파일의 저작권 허락(CC BY 2.0)은 세트의 디자인 · 상표에 대한 허락이 아니다.

시드의 다른 3D 샘플 둘은 저장소 밖에서 읽는다: `~/ldraw/models/car.ldr`(LDraw 라이브러리에 딸린 예제, `0 Author: James Jessiman`, 파일에 `!LICENSE` 줄이 없다)과 `../litor/assets/samples/voltron-21311.mpd`(OMR 21311-1, Orion Pobursky, CC BY 2.0 — 출처는 그 폴더의 README.md).
