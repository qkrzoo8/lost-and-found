# 대동분실지도 (전북대 캠퍼스 분실물 지도)

학생이 습득한 분실물을 등록하고, 주인이라고 생각하는 학생이 소유 신청을 하면, 관리자가 그중 한 명을 확인해 인계하는 웹서비스입니다. (웹서비스설계 Term Project)

## 핵심 흐름

1. 학생 A가 주운 물건을 등록합니다. 공개 설명과 함께, 주인만 알 만한 **숨긴 특징**을 적습니다.
2. 주인이라고 생각하는 학생 B가 상세 화면에서 물건의 특징을 적어 **소유 신청**을 합니다.
3. 관리자가 신청 내용과 숨긴 특징을 비교해 한 명을 **승인**합니다. 나머지 신청은 자동으로 거절되고, 물건은 **인계 대기**가 됩니다.
4. 승인되면 신청자의 '내 신청'에 6자리 **인계 확인 코드**가 나옵니다. 관리자는 물건을 건네면서 코드를 받아 입력해야 **인계 완료**로 처리할 수 있습니다(5번 틀리면 잠김). 주인이 나타나지 않는 물건은 **폐기**로 처리합니다.

그 밖의 기능

- **사진**: 등록할 때 사진 1장을 올릴 수 있습니다(JPG·PNG·WEBP, 2MB 이하, 화면에서 자동으로 줄여서 전송).
- **지도**: 등록할 때 전북대학교 지도에서 주운 곳에 핀을 꽂고(캠퍼스 중심 3km 안쪽만), 핀 근처 건물 이름(캠퍼스 안내도 기준)을 제안받아 장소 칸에 넣을 수 있습니다(장소 이름과 핀이 어긋나지 않게). 첫 화면(홈) 가운데 지도에서 모든 분실물 위치가 빛나는 점으로 보입니다. 지도 위 카드에서 보관 현황, 상태 비율, 최근 등록, 내 신청 진행 단계를 바로 볼 수 있고, 분류를 누르면 지도 점이 걸러집니다. 지도 아래쪽 버튼으로 카드를 크게·작게 보거나 숨길 수 있고, 고른 값은 새로고침해도 유지됩니다. 전체 목록은 `#/list` 메뉴에 있습니다. 지도는 Leaflet 위에 OpenFreeMap 벡터 지도(MapLibre)를 얹어 쓰며 API 키가 필요 없습니다. 색은 학교 캠퍼스 안내도처럼 녹지는 초록, 도로는 회색, 건물은 흰색으로 바꿨고, 산책로 점선·행정 경계선은 숨기고 이름은 한국어로 보여 줍니다. 건물 이름은 학교 공식 캠퍼스 안내도에 있는 이름만(`public/places.json`) 진하게 보여 주고, 도로 이름은 옅게 보여 줍니다. WebGL 을 못 쓰는 브라우저에서는 OpenStreetMap 기본 타일로 대신 보여 줍니다.
- **메시지**: 소유 신청마다 대화방이 생기고, 신청자·습득자·관리자만 읽고 쓸 수 있습니다. 취소·거절된 신청이나 인계·폐기된 물건의 대화는 읽기만 할 수 있습니다. 메뉴에 안 읽은 메시지 수가 표시되고, 홈 화면 오른쪽에도 최근 대화방이 보입니다.
- **분실 신고**: 물건을 잃어버린 학생이 "찾고 있어요" 글을 남깁니다. 종류가 같고, 잃어버린 날 이후에 주웠고, 제목 낱말이 겹치거나 잃어버린 곳에서 500m 안쪽에서 주운 물건이 등록되면 신고자에게 알림이 갑니다. 내 신고 아래에 비슷한 물건이 모여 보이고, 찾으면 "찾았어요"로 닫습니다.
- **알림**: 오른쪽 위 종 아이콘. 새 소유 신청(습득자), 승인·거절(신청자), 새 메시지(상대), 분실 신고와 비슷한 물건 등록(신고자) 때 알림이 쌓입니다. 같은 대화방의 메시지 알림은 하나로 합쳐집니다.
- **보관 기한**: 주운 날부터 `STORAGE_DAYS`일(기본 60일)이 지나도 보관 중이면 서버가 `dispose_soon: true`로 알려 주고, 화면에 **폐기 예정** 배지가 붙습니다. 관리자 화면에 폐기 예정 목록이 따로 보입니다.
- **관리자 통계**: 최근 6개월 월별 등록·인계 수, 반환율(처리가 끝난 물건 가운데 인계 완료 비율), 종류별 개수, 찾고 있는 분실 신고 수.
- **등록일 달력**: 목록의 '등록일' 버튼을 누르면 달력이 열리고, 게시글이 올라온 날에 건수가 표시됩니다. 날짜를 누르면 그날 올라온 물건만 보이고(`?posted=YYYY-MM-DD`), 상세 화면에도 등록 시각이 나옵니다. 날짜는 한국 시간(KST) 기준입니다.
- **허위 신청 신고**: 습득자는 자기 물건에 들어온 신청이 수상하면 이유를 적어 신고할 수 있습니다. 관리자가 '허위 맞음'으로 확인하면 그 신청은 거절되고(이미 승인된 신청이면 물건이 다시 보관 중이 됨), 허위로 두 번 확인된 학생은 더 신청할 수 없습니다. 한 학생은 24시간 안에 3건까지만 신청할 수 있습니다.
- **분실물 히트맵**: 홈 지도 아래 '히트맵' 버튼을 누르면 물건이 많이 나온 곳이 색 농도로 보이고, 많이 주운 곳 1~3위(가장 가까운 캠퍼스 건물 기준)가 뜹니다.
- **나의 물품 사전 등록**: QR 스티커를 만들 때 종류와 나만 아는 특징을 함께 적어 둘 수 있습니다. 같은 종류이고 이름 낱말이 겹치는 분실물이 등록되면 주인에게 알림이 갑니다.
- **목격자 제보**: 분실 신고 카드의 "이 물건을 봤어요"로 본 곳·날짜·내용을 남기면 신고자에게 알림이 가고, 제보는 신고자 본인만 봅니다(같은 사람은 1시간에 한 번).
- **유사도 점수**: 내 분실 신고의 비슷한 물건과 매칭 알림에 유사도(종류 30 + 이름 낱말 35 + 위치 25 + 날짜 10, 최대 100%)가 표시되고 높은 순으로 보입니다.
- **스마트 보관소**: 관리자가 상세 화면에서 보관 장소와 보관함 번호를 기록합니다. 보관 장소는 누구나 보고, 보관함 번호는 관리자와 승인된 신청자('내 신청')만 봅니다.
- **공유 이미지**: 상세 화면의 '공유 이미지 만들기'로 사진·이름·장소·날짜와 상세 화면 QR이 들어간 세로 카드(PNG)를 받습니다. 숨긴 특징은 들어가지 않습니다.
- **이동 경로로 찾기**: 목록 화면의 '이동 경로로 찾기'에서 지나온 길을 지도에 차례로 찍으면, 그 길 50~300m 안에서 주운 물건이 가까운 순으로 나옵니다.
- **QR 분실 예방 스티커**: '내 신청' 화면의 'QR 분실 예방 스티커'에서 물건 이름을 적으면 QR이 만들어지고 인쇄할 수 있습니다. 누가 주워서 QR을 찍으면(`#/t/코드`) 물건 이름만 보이고, 로그인해서 "주웠어요"를 남기면 주인에게 알림이 갑니다. 주인의 이름·연락처는 주운 사람에게 보이지 않습니다. 켜진 스티커는 10개까지, 같은 사람이 같은 스티커에 알리는 건 1시간에 한 번입니다.
- **반환 진행 기록**: 상세 화면에 주움 → 등록 → 소유 신청 → 주인 확인 → 주인에게 돌아감(또는 폐기) 단계와 날짜가 보입니다.
- **다크 모드**: 오른쪽 위 달·해 버튼. 배경은 완전한 검정이고 지도도 어둡게 바뀝니다. 고른 테마는 브라우저(localStorage)에 저장되고, 처음에는 기기 설정을 따릅니다.

## 상태

| 대상 | 상태 흐름 |
|---|---|
| 분실물 | `STORED`(보관 중) → `PENDING_HANDOVER`(인계 대기) → `HANDED_OVER`(인계 완료) / `STORED` → `DISPOSED`(폐기) |
| 소유 신청 | `REQUESTED`(신청 중) → `APPROVED` / `REJECTED` / `CANCELED` (승인 후 허위 확인되면 `APPROVED` → `REJECTED`) |
| 허위 신청 신고 | `OPEN`(확인 전) → `CONFIRMED`(허위 확인) / `DISMISSED`(문제없음) |
| 분실 신고 | `OPEN`(찾는 중) → `CLOSED`(닫힘) |
| QR 스티커 | `ACTIVE`(켜짐) → `INACTIVE`(꺼짐) |

분실물은 지우지 않고 상태로만 관리합니다(기록 보존).

## 사용 기술

- 서버: Node.js, Express 5
- DB: SQLite (better-sqlite3)
- 인증: JWT (jsonwebtoken), 비밀번호는 bcryptjs 해시
- 화면: Express가 제공하는 정적 HTML/CSS/바닐라 JS (`public/`), 지도는 Leaflet
- 테스트: Jest + supertest (메모리 SQLite)

## 폴더 구조

```
src/        서버 코드
  app.js      라우트와 입력 검사
  auth.js     회원가입·로그인·JWT 검사
  items.js    분실물 업무 규칙
  claims.js   소유 신청 업무 규칙 (승인 트랜잭션)
  db.js       SQLite 연결과 테이블 정의
  photos.js   사진 검사·저장
  messages.js 메시지(대화방) 규칙
public/     화면
  index.html  뼈대 (메뉴 영역)
  style.css   디자인
  img/        입체 캠퍼스 그림
  js/         공통 도우미, 지도, 메뉴, 화면별 파일(pages/), 라우터
scripts/    DB 초기화, 시드
tests/      자동화 테스트
deploy/     systemd 서비스 파일, 업데이트 스크립트
docs/       보고서(report.pdf), AI 활용 기록
```

## 설치와 실행

Node.js 20 이상이 필요합니다.

```bash
npm ci                 # 의존성 설치
cp .env.example .env   # 환경변수 파일 만들기 → 값 채우기
npm run seed           # DB 초기화 + 예시 데이터
npm start              # http://127.0.0.1:8000
```

## 환경변수 (.env)

| 이름 | 설명 | 예시 |
|---|---|---|
| `PORT` | 서버 포트 | `8000` |
| `HOST` | 받을 주소. 외부 접속을 받으려면 `0.0.0.0` | `127.0.0.1` |
| `JWT_SECRET` | JWT 서명 비밀키, 32자 이상 | `openssl rand -hex 32` 결과 |
| `TOKEN_EXPIRES_IN` | 로그인 유지 시간 | `2h` |
| `DB_FILE` | SQLite 파일 경로 (비우면 `data/lost-and-found.db`) | |
| `SEED_PASSWORD` | 시드 계정 공통 비밀번호, 8자 이상 | |
| `STORAGE_DAYS` | 보관 기한(일). 지나면 '폐기 예정' 표시 | `60` |

`.env`는 저장소에 올리지 않습니다.

## DB 초기화와 시드

```bash
npm run db:init   # 빈 DB로 초기화
npm run seed      # 초기화 + 예시 데이터
```

시드 계정 (비밀번호는 `.env`의 `SEED_PASSWORD`)

| 이메일 | 역할 |
|---|---|
| admin@campus.ac.kr | 관리자 |
| kim@campus.ac.kr, lee@campus.ac.kr, park@campus.ac.kr | 학생 |

관리자는 회원가입으로 만들 수 없고 시드로만 만들어집니다.

DB에 실제로 어떻게 저장됐는지 확인할 때(시연용, 읽기만 함):

```bash
npm run db:show -- 3   # 3번 물건의 상태와 신청(상태·인계 코드·틀린 횟수)
```

### 삭제 대신 상태 변경

기록이 남아야 하는 데이터는 지우지 않고 상태로 끝냅니다.

| 데이터 | 삭제 대신 | 이유 |
|---|---|---|
| 분실물 | 폐기(DISPOSED), 인계 완료(HANDED_OVER) | 누가 언제 돌려받았는지가 분쟁 때 근거가 됩니다. |
| 소유 신청 | 본인 취소(CANCELED), 거절(REJECTED) | 허위 신청 횟수를 세야 해서 기록이 필요합니다. |
| 분실 신고 | 닫기(CLOSED) | 목격 제보가 신고에 연결되어 있습니다. |
| QR 스티커 | 끄기(INACTIVE) | 이미 붙인 스티커를 찍었을 때 "꺼진 스티커"라고 안내합니다. |

글 내용(이름·장소·공개 설명)은 보관 중일 때만 등록자나 관리자가 고칠 수 있습니다. 종류·습득 날짜·숨긴 특징은 소유 확인 기준이라 고칠 수 없습니다.

예시 분실물 사진은 위키미디어 공용의 자유 라이선스 사진입니다. 작성자와 라이선스는 [docs/photo-credits.md](docs/photo-credits.md)에 적어 두었습니다.

## 테스트

```bash
npm test
```

테스트는 메모리 SQLite를 쓰므로 실제 DB에 영향을 주지 않습니다. 정상 흐름, 권한, 소유권, 상태, 입력 검사, 중복 요청, 승인 트랜잭션 롤백, 숨긴 특징 노출, 사진 검사, 습득 위치 범위, 메시지 권한·읽음 처리, 글 수정 권한·상태를 확인합니다.

## API

모든 실패 응답은 `{ "code": "...", "message": "..." }` 형식이고, 화면은 `message`를 그대로 보여 줍니다.
서버 검사 순서는 **인증 → 권한 → 상태·조건 → 저장**입니다.

| 메서드 | 경로 | 권한 | 주요 실패 |
|---|---|---|---|
| POST | /api/auth/signup | 누구나 (@campus.ac.kr 이메일만, 항상 STUDENT) | 400 입력 오류·다른 도메인, 409 이메일 중복 |
| POST | /api/auth/login | 누구나 | 401 |
| GET | /api/me | 로그인 | 401 |
| GET | /api/items?status=&posted= | 누구나 | 400 잘못된 상태·날짜 |
| GET | /api/items/calendar?month=YYYY-MM | 누구나 (날짜별 등록 건수) | 400 잘못된 달 |
| GET | /api/items/heatmap?days= | 누구나 (좌표와 많이 주운 곳만) | 400 기간 1~365 아님 |
| POST | /api/items/route-search | 누구나, body `{points:[{lat,lng}…], radius_m, status}` | 400 점 2~50개·캠퍼스 밖·거리 30~300 |
| GET | /api/items/:id/share.svg | 누구나 (숨긴 특징 없음) | 404 |
| GET | /api/items/:id | 누구나 (숨긴 특징은 관리자·등록자만) | 404 |
| POST | /api/items | 로그인 | 401, 400 |
| GET | /api/my/items | 로그인 | 401 |
| POST | /api/items/:id/claims | 로그인, 등록자 아님 | 403 본인 물건·허위 2회 차단, 409 보관 중 아님·중복 신청, 429 24시간 3건 초과 |
| GET | /api/my/claims | 로그인 | 401 |
| POST | /api/claims/:id/cancel | 신청자 본인 | 403, 409 신청 중 아님 |
| POST | /api/claims/:id/report | 그 물건의 습득자 | 403, 400 이유 5~300자, 409 끝난 신청·중복 신고 |
| PATCH | /api/items/:id | 등록자·관리자 (이름·장소·공개 설명만) | 403, 409 보관 중 아님, 400 |
| GET | /api/items/:id/photo | 누구나 | 404 사진 없음 |
| PUT | /api/items/:id/photo | 등록자·관리자 | 403, 409 종료된 물건, 400 형식·크기 |
| GET | /api/items/:id/claims | 등록자·관리자 (이메일은 관리자만) | 403 |
| GET | /api/campus | 누구나 | 지도 중심과 허용 반경 |
| GET | /api/messages | 로그인 | 내가 참여한 대화방 목록 |
| GET | /api/messages/unread | 로그인 | 안 읽은 메시지 수 |
| GET | /api/claims/:id/messages | 신청자·습득자·관리자 | 403, 404 |
| POST | /api/claims/:id/messages | 신청자·습득자·관리자 | 403, 400 빈 메시지, 409 끝난 대화 |
| GET | /api/reports | 누구나 | 찾고 있는(OPEN) 분실 신고 |
| POST | /api/reports | 로그인 | 401, 400 입력·위치 오류 |
| GET | /api/my/reports | 로그인 | 내 신고 + 비슷한 보관 중 물건 |
| POST | /api/reports/:id/sightings | 로그인, 신고자 아님 | 401, 403, 400, 409 닫힌 신고, 429 1시간 안에 다시 |
| GET | /api/reports/:id/sightings | 신고자 본인·관리자 | 403 |
| POST | /api/reports/:id/close | 신고자 본인·관리자 | 403, 404, 409 이미 닫힘 |
| GET | /api/my/tags | 로그인 | 내 QR 스티커와 "주웠어요" 기록 |
| POST | /api/tags | 로그인, body `{label}` | 400, 409 켜진 스티커 10개 초과 |
| POST | /api/tags/:id/deactivate | 스티커 주인 | 403, 404, 409 이미 꺼짐 |
| GET | /api/t/:code | 누구나 (물건 이름만) | 404 |
| GET | /api/t/:code/qr.svg | 누구나 | QR 그림 |
| POST | /api/t/:code/found | 로그인, 주인 아님 | 401, 403 내 스티커, 400, 409 꺼진 스티커, 429 1시간 안에 다시 |
| GET | /api/notifications | 로그인 | 내 알림 30개 + 안 읽은 수 |
| POST | /api/notifications/read | 로그인 | 모두 읽음 |
| POST | /api/notifications/:id/read | 알림 주인 | 404 (남의 알림도 404) |
| GET | /api/admin/stats | 관리자 | 401, 403 |
| GET | /api/admin/items/:id/claims | 관리자 | 403 |
| POST | /api/admin/claims/:id/approve | 관리자 | 403, 409 상태 오류 |
| POST | /api/admin/claims/:id/reject | 관리자 | 403, 409 상태 오류 |
| POST | /api/admin/items/:id/handover | 관리자, body `{code}` | 403, 409 인계 대기 아님, 400 코드 없음·틀림, 429 5번 틀려 잠김 |
| PUT | /api/admin/items/:id/storage | 관리자, body `{place, slot}` | 403, 400, 409 끝난 물건 |
| GET | /api/admin/claim-reports | 관리자 | 403 |
| POST | /api/admin/claim-reports/:id/resolve | 관리자, body `{action: confirm\|dismiss}` | 403, 404, 409 이미 처리됨 |
| POST | /api/admin/items/:id/dispose | 관리자 | 403, 409 보관 중 아님 |

## JCloud 배포 (Ubuntu)

### 실제 배포한 인스턴스

| 항목 | 값 |
|---|---|
| SSH | `ssh -i 키파일.pem -p 11047 ubuntu@s.jedutools.io` |
| 웹 서비스 | 내부 8080 → `s.jedutools.io:51047` (`.env`의 `PORT=8080`) |
| 서비스 주소 | **http://s.jedutools.io:51047/** |

같은 서버의 내부 80번 포트는 이전 프로젝트가 쓰고 있어서, 비어 있는 8080번 포트를 사용했습니다.

### 배포 절차

1. **Node.js 설치**
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs git
   ```
2. **코드 받기**
   ```bash
   cd ~ && git clone https://github.com/qkrzoo8/lost-and-found.git
   cd lost-and-found && npm ci
   ```
3. **환경변수**: `cp .env.example .env` 후 편집. `HOST=0.0.0.0`, `PORT`는 JCloud에서 열어 둔 포트(예: 80 또는 8000), `JWT_SECRET`은 `openssl rand -hex 32` 결과.
4. **DB 준비**: `npm run seed`
5. **테스트로 확인**: `npm test`
6. **서비스 등록** (`deploy/lost-and-found.service`의 `User`, `WorkingDirectory`를 계정에 맞게 고친 뒤)
   ```bash
   sudo cp deploy/lost-and-found.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now lost-and-found
   curl http://127.0.0.1:8000/api/health
   ```
7. **외부 접속 확인**: 브라우저에서 `http://<JCloud 공인 IP>:<포트>/`. 안 열리면 JCloud 보안 그룹에서 포트를 열었는지 확인하세요.
8. **코드 업데이트**: `bash deploy/update.sh`
9. **로그 보기**: `journalctl -u lost-and-found -f`

> 시드를 다시 실행하면 DB가 초기화됩니다. 시연 데이터를 지키려면 배포 후에는 `npm run seed`를 다시 실행하지 마세요.
