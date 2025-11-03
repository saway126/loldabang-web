# Discord Bot Commands

이 문서는 Cloud Run 게이트웨이와 연동된 롤다방 Discord 봇의 주요 명령어를 정리한 것입니다. 모든 명령은 `.env`에서 `WEB_GATEWAY_URL`과 `WEBHOOK_SECRET`이 정확히 설정되어 있다는 가정하에 동작합니다.

## !balance (텍스트 명령)
- **형식**: `!balance 닉네임#태그, 닉네임#태그, ...`
- **설명**: 입력된 플레이어 목록을 Cloud Run `/api/balance` 엔드포인트에 전달해 팀 A/B를 균형 있게 배정합니다.
- **응답**: 평균 MMR, MMR 차이(diff), 팀 구성 정보를 포함한 embed가 채널에 표시됩니다.
- **유의사항**: 최소 2명의 플레이어가 필요하며, 콤마(`,`) 또는 줄바꿈으로 구분할 수 있습니다.

## /balance (슬래시 명령)
- **옵션**: `players` – “닉네임#태그” 목록 (줄바꿈 또는 콤마로 구분)
- **설명**: `!balance`와 동일한 작업을 슬래시 명령으로 수행합니다. 응답은 *ephemeral* 메시지로 반환됩니다.
- **등록**: 봇이 실행될 때 `client.application.commands.set()`을 통해 글로벌 커맨드가 자동 등록됩니다. 반영까지 최대 1시간 정도가 걸릴 수 있습니다.

## /record (슬래시 명령)
- **옵션**
  - `winner` (필수): `A` 또는 `B`
  - `team_a` (필수): 승패와 관계 없이 팀 A 플레이어 목록
  - `team_b` (필수): 팀 B 플레이어 목록
  - `match_id` (선택): 직접 match_id를 지정하고 싶을 때 사용 (미입력 시 `match-${timestamp}` 사용)
  - `notes` (선택): 비고
- **설명**: 경기 결과를 Cloud Run `/api/matches`에 기록하고, 각 플레이어의 MMR 변경 사항을 에페멀 메시지로 보여줍니다.
- **오류 처리**: 이미 존재하는 match_id로 기록하려면 409 응답을 받게 되며, 봇은 “다른 match_id를 지정해 주세요.” 메시지를 표시합니다.

## 개발/운영 참고
- 로컬 테스트 시 `.env`에 실제 Cloud Run URL을 입력하고 `npm start`로 봇을 실행하세요.
- 슬래시 명령이 1시간 내에 나타나지 않으면
  - 봇이 올바른 서버에 참여했는지,
  - `client.application.commands.set()`에서 에러가 발생하지 않았는지,
  - 캐시된 커맨드가 있는지 (디스코드 앱 재시작) 확인해 주세요.
- `/record` 명령을 사용하면 `/api/matches`를 통해 후속 통계(예: `/api/players`, `/api/last-balance-result`)에 즉시 반영됩니다.

