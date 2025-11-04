# Cloudtype 배포 가이드

> 참고: Cloudtype에서 디스코드 봇을 24/7로 운영하는 흐름은 [이 블로그 포스트](https://u-bvm.tistory.com/12)를 기반으로 정리했습니다. 아래 절차를 따라 `loldabang-discord-bot`을 손쉽게 올릴 수 있습니다.

## 1. 사전 준비

- GitHub 저장소에 최신 코드가 올라가 있어야 합니다. (Cloudtype은 Git 기반 배포를 권장합니다.)
- `.env`에 사용하는 값과 동일한 환경 변수를 메모해 둡니다.
  - `DISCORD_BOT_TOKEN`
  - `WEBHOOK_SECRET` (`web-gateway`와 동일한 값)
  - `WEB_GATEWAY_URL` (예: `https://web-gateway-xxxxx.a.run.app`)
  - 선택: `DISCORD_GUILD_IDS` (쉼표로 다수 길드 지정 가능)

## 2. Cloudtype 프로젝트 생성

1. [Cloudtype 대시보드](https://app.cloudtype.io/)에 로그인합니다.
2. `+ Deploy` → `New App`을 누르고 **Docker** 유형을 선택합니다.
3. GitHub 저장소를 연결하고 `discord-bot` 디렉터리를 빌드 컨텍스트로 지정합니다.
   - Build Command: 비워두거나 `npm ci --omit=dev`
   - Start Command: `npm start`
4. 빌드가 완료되면 앱이 자동으로 기동합니다.

### 참고: cloudtype.yaml 예시

Cloudtype CLI를 사용할 경우, 프로젝트 루트가 아닌 `discord-bot/` 경로에서 다음 예시 파일을 참고해 `cloudtype.yaml`을 생성할 수 있습니다.

```yaml
app:
  name: loldabang-discord-bot
  platform: docker
  docker:
    build:
      context: .
      dockerfile: Dockerfile
    run:
      command: ["npm", "start"]
  env:
    - key: DISCORD_BOT_TOKEN
      value: ${DISCORD_BOT_TOKEN}
    - key: WEBHOOK_SECRET
      value: ${WEBHOOK_SECRET}
    - key: WEB_GATEWAY_URL
      value: https://web-gateway-xxxxx.a.run.app
    - key: DISCORD_GUILD_IDS
      value: 123456789012345678
  resources:
    cpu: 0.5
    memory: 512Mi
```

> ⚠️ `value` 항목은 Cloudtype 대시보드에서 **Environment Variables** 메뉴로 이동해 직접 입력하는 것을 권장합니다. 위 예시는 구조 참고용입니다.

## 3. 환경 변수 설정

Cloudtype 앱 설정 화면에서 다음 값을 입력합니다.

| Key | 필수 | 설명 |
| --- | --- | --- |
| `DISCORD_BOT_TOKEN` | ✅ | 디스코드 봇 토큰 |
| `WEBHOOK_SECRET` | ✅ | `web-gateway`와 동일한 시크릿 (웹훅/관리 API에서 사용) |
| `WEB_GATEWAY_URL` | ✅ | Cloud Run에 배포된 게이트웨이 URL (슬래시 없이) |
| `DISCORD_GUILD_IDS` | 옵션 | 슬래시 명령을 즉시 등록할 길드 ID (쉼표로 다수 입력) |

### web-gateway 측 환경 변수도 업데이트

- `ADMIN_API_SECRET` (선택): 대량 데이터 import API(`/api/admin/matches/import`)와 공유할 시크릿입니다. 설정 시 Cloudtype 봇에서도 동일 값으로 `WEBHOOK_SECRET`을 맞추면 됩니다.

## 4. 배포 후 점검

1. Cloudtype 콘솔의 **Logs**에서 봇이 `Logged in as ...` 메시지를 출력하는지 확인합니다.
2. 디스코드 서버에서 `!balance`, `/history`와 같은 명령을 호출해 응답이 오는지 점검합니다.
3. (선택) `scripts/import-matches.cjs`로 과거 데이터를 Cloud Run 게이트웨이에 적재한 뒤 `/history` 결과가 업데이트되는지 확인합니다.

## 5. 재배포 & 업데이트

- 코드가 변경되면 GitHub에 push → Cloudtype 대시보드에서 **Redeploy** 버튼을 눌러 최신 버전을 반영합니다.
- 환경 변수를 수정한 경우, **Redeploy** 또는 **Restart**를 실행해 새로운 설정을 반영합니다.

## 6. 장애 대응 팁

- 봇이 응답하지 않으면 Cloudtype 로그를 먼저 확인합니다.
- `Too Many Requests` 오류가 잦다면, 명령 호출 빈도를 조절하거나 Discord 측 rate limit을 확인합니다.
- `WEB_GATEWAY_URL`이 올바른지 (슬래시 중복 여부 등) 다시 검증합니다.

이제 Cloudtype에 올려 둔 디스코드 봇이 24/7으로 팀 밸런싱과 경기 기록 기능을 제공할 수 있습니다. 🚀


