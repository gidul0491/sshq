---
name: sshq
description: 서버의 파일·로그·설정·PHP 버전 등을 확인하거나 서버 파일을 고쳐야 할 때 사용자에게 SSH 접속을 부탁하지 말고 sshq로 직접 조회하고, 수정은 백업 후 업로드한다. 사용자가 "이 프로젝트는 ○○ 서버를 쓴다", "새 서버 추가해줘"라고 하면 sshq 설정도 직접 고친다. 모든 프로젝트 공통.
---

# sshq: SSH 조회와 백업 후 수정

서버 확인이 필요하면 사용자에게 접속해서 봐 달라고 하지 말고 직접 실행한다.

```bash
sshq                                     # 별칭 목록 (현재 프로젝트를 쓰는 별칭에 *)
sshq <별칭> "<명령>"                      # 조회 명령 실행 (root 폴더에서)
sshq get <별칭> <원격경로>                # work/<별칭>/ 아래로 내려받기 (폴더도 가능)
sshq diff <별칭> <원격경로> [로컬경로]     # 원격과 로컬 사본 비교 (폴더면 바뀐 파일·새 파일 목록)
sshq put <별칭> <원격경로> [로컬경로]      # 원격을 ~/_sshq_backup/에 백업한 뒤 업로드 (폴더면 바뀐 파일만 묶음으로)
sshq restore <별칭> <원격경로> [백업]      # 백업으로 되돌리기 (생략 시 가장 최근 백업)
sshq restore <별칭> --batch [묶음]         # 폴더 put 묶음 전체 되돌리기 (생략 시 묶음 목록)
sshq log <별칭> [줄수]                    # 서버를 바꾼 작업 기록 (put·restore·del·exec·sudo)
sshq del <별칭> <원격경로>                # 지우지 않고 ~/_sshq_to_delete/ 아래로 옮기기
sshq clean <별칭> [원격경로]              # work/<별칭>/의 로컬 사본 지우기 (생략 시 전부)
sshq backup <별칭> [원격폴더]             # backup/<별칭>/에 tar.gz로 받기 (생략 시 홈 전체)
sshq mirror <별칭|--all>                 # root 폴더의 코드만 mirror/<별칭>/에 받기 (숨김·라이브러리·데이터 파일 제외)
sshq exec <별칭> "<명령>"                 # 제한 없는 명령
sshq sudo <별칭> "<명령>"                 # 승인된 명령을 sudo로 실행
sshq sudo-allow <별칭|--all> "<명령>"     # sudo로 쓸 명령 승인 요청, --all은 모든 서버
sshq sudo-remove <별칭|--all> "<명령>"    # 승인된 sudo 명령 빼기
sshq secret-allow <별칭> <파일>:<변수>    # decrypt·encrypt가 읽을 서버 설정 파일의 키 허용 (승인)
sshq secret-remove <별칭> <파일>:<변수>   # 허용한 키 빼기
sshq decrypt --table <표.tsv> [--out <파일>] [옵션]   # <열>_encrypted·<열>_iv 등을 풀어 <열>로 (명령의 옵션은 모든 행의 기본값)
sshq decrypt --items <목록.json> [--out <파일>] [옵션]  # [{id, encrypted, iv, ...}] 풀기 (명령의 옵션은 모든 항목의 기본값)
sshq decrypt --encrypted <암호문> --cipher <방식> --key-from <별칭>:<파일>:<변수> [옵션]   # 한 건 풀기
sshq encrypt --plain <값> --cipher <방식> --key-from <별칭>:<파일>:<변수> [옵션]           # 검색용 암호화 (ECB·고정 IV)
sshq set <별칭> projects +<프로젝트>      # 이 별칭을 쓰는 프로젝트 추가 (-<프로젝트>는 제거)
sshq set <별칭> <root|desc> <값>          # 수정, 빈 값("")이면 비우기
sshq set <별칭> mode readonly             # 읽기 전용 서버로 (put·restore·del·exec·sudo 거부, ""면 해제)
sshq set <별칭> mirror off                # mirror --all에서 빼기 (""면 다시 포함)
sshq new <별칭> [root] [설명]             # 새 서버 양식 추가 (접속정보는 빈칸)
sshq show [별칭]                         # 별칭 정보를 JSON으로 (비밀번호는 있는지만)
sshq show-secret <별칭>                   # 비밀번호·passphrase까지 보기 (승인, Slack /sshq 보기용)
sshq set-auth <별칭> < 접속정보.json      # host·port·user·password·key·passphrase를 표준 입력으로 바꾸기 (승인)
sshq remove <별칭>                        # 별칭 지우기, 지우기 전 sshq.json은 backup/_sshq_json/에 (승인)
sshq version                             # 설치된 버전과 새 버전 확인
sshq update                              # 새 버전으로 업데이트
```

## 버전 확인
- 세션에서 sshq를 처음 쓸 때 `sshq version`을 먼저 실행한다.
- 새 버전이 있으면 사용자에게 바뀐 내용(출력의 커밋 목록)을 한 줄로 알리고 `sshq update`로 업데이트한 뒤 작업을 계속한다.
- update가 로컬 수정이나 올리지 않은 커밋 때문에 멈추면 그 내용을 사용자에게 알리고, 직접 정리하지 않는다.

## 별칭 고르기
- 작업 중인 프로젝트 폴더에서 `sshq`를 실행해 `*` 붙은 별칭을 쓴다. 프로젝트 이름은 첫 줄 `현재 프로젝트:`에 나온다(git `origin` 저장소 이름 → git 최상위 폴더 이름 → 현재 폴더 이름 순).
- `*`가 없으면 그 프로젝트가 실제로 돌고 있는 서버를 찾아 등록한다.
  - 이유: 이름·설명이 비슷한 서버나 그 프로젝트가 부르는 API 서버는 그 프로젝트가 도는 곳이 아니다. 찾은 결과를 남기지 않으면 다음에 또 처음부터 찾는다.
  - 원칙: 프로젝트 폴더를 실행 중인 프로세스로 서버를 정하고, 찾으면 바로 `sshq set <별칭> projects +<현재 프로젝트>`로 등록한다.
  - 찾는 법: 모든 별칭에 `sshq <별칭> "ps -eo pid,args --forest"`를 보내 `next start`·`node` 등 그 프로젝트를 띄우는 프로세스를 찾고, `sshq <별칭> "ls -la /proc/<pid>/cwd"`로 실행 폴더가 그 프로젝트인지 확인한다. 몇 대만 보고 멈추지 않는다. 다 봐도 없을 때만 사용자에게 묻는다.
  - 쓰이는 때: 프로젝트의 서버 로그·배포 상태·설정을 봐야 하는데 `*` 붙은 별칭이 없을 때.
  - 예: Fe_next_time-insurance-page는 API 도메인(time-insurance.simginsu.net) 서버를 먼저 봤지만 그곳에 없었다. 실제로는 `simg-center-api`의 `/home/simg/01_Fe_next_time-insurance-page`(포트 4002)에서 돌고 있었다.
- `*`가 여러 개면 추측하지 말고 사용자에게 묻는다. 사용자가 도메인이나 계정 ID로 말하면 목록의 `설명`·`root`와 맞춰 보고, 애매하면 묻는다.

## 조회
- 상대경로는 별칭의 `root` 기준, `~/`는 홈 기준, `/`로 시작하면 절대경로다. 조회 명령도 `root` 폴더에서 실행된다.
- 처음 보는 서버는 `sshq <별칭> "pwd"`, `sshq <별칭> "ls -la"`로 구조부터 본다.
- 큰 파일은 `cat` 대신 `head`, `tail -n 200`, `grep -n`으로 필요한 부분만 본다. 출력은 2000줄에서 잘린다.
- 코드를 몇 개 볼 때는 서버에서 `cat`·`grep`으로 본다. 폴더 `get`은 많은 파일을 로컬 도구로 한꺼번에 검사할 때만 쓰고, 받기 전에 `du -sh <폴더>`로 크기를 보고 크면 하위 폴더 단위로 받는다.
- 허용: 조회 명령(`ls cat head tail grep find stat wc du df ps php -v/-l/-m/-i tar -t git status/log/diff pm2 list/status/logs --nostream node -v systemctl status journalctl ss netstat jq` 등)을 `|`로 이은 것. `.env` 파일이 들어간 명령은 거부된다.
- pm2를 root로 띄운 서버는 `pm2 list`가 권한 오류를 낸다. 그때는 `sshq sudo <별칭> "pm2 list"`를 쓴다. 따옴표 밖의 `;` `&&` `||` `>` `<`와 `` ` `` `$(`는 거부되니 명령을 나눠서 여러 번 실행한다.
- 거부되면 `exec`로 우회하지 말고, 조회로 나눌 수 있는지 먼저 본다. `exec`는 전역 설정의 ask 규칙이라 권한 무시 모드에서도 실행마다 사용자 승인 창이 뜬다. 조회 목적이면 `cd 폴더 && 명령` 대신 경로를 인자로 넣은 조회 명령(`grep -rn 값 폴더`, `cat 폴더/파일`)으로 쓴다.
  - 예: 맥미니 봇 저장소의 바뀐 파일을 보려고 `sshq exec simg-macmini "cd ~/ict-assistant && git status && git diff"`를 여러 번 돌려 사용자가 매번 허용해야 했고, "권한무시 켜놨는데 매번 허용하면 난 무슨 일을 하라는 거냐"고 했다. `sshq simg-macmini "grep -rn 값 ict-assistant/knowledge"`로 승인 없이 볼 수 있었다.

## 코드 사본 (mirror)
- `mirror/<별칭>/`이 있으면 서버에 `grep`을 여러 번 보내기 전에 그 사본을 로컬 검색 도구로 먼저 찾는다. 받은 시각은 `mirror/<별칭>/_mirror.json`의 `mirroredAt`에 있고, 답에는 그 시각 기준이라고 밝힌다.
- 사용자가 최신 코드를 보라고 하면 `sshq mirror <별칭>`으로 다시 받은 뒤 본다.
- 사본 전체는 10GB를 넘지 않는다. 넘어서 받지 못했다는 출력이 나오면 그 서버 사본은 전에 받은 것이니 받은 시각을 밝힌다.
- 사본에는 코드·설정 파일(js·ts·php·java·sql·json·xml·yml·html·css·md 등)만 있다. 숨김 파일·폴더(`.env.example`, `.htaccess`, `.gitignore`만 받음), `node_modules`·`vendor`, 데이터·로그·문서·이미지 파일, 2MB가 넘는 파일, `logs` 폴더, 이름에 날짜·시각이 든 json, 서버의 `.gitignore`에 걸린 파일, 이름이 UTF-8이 아닌 파일은 없다. 이런 파일이 필요하면 서버에서 직접 본다.
- Next.js 빌드(`.next`)는 `.map`에 든 원본 소스를 `<프로젝트>/_map_sources/`에 꺼내 두고 `.next`는 지운다. `.map`이 없는 빌드는 `.next`의 서버 JS를 그대로 둔다.
- 사본의 설정 파일에 적힌 비밀번호·키는 대화나 답에 옮기지 않는다.

## 수정 절차
1. `sshq get <별칭> <파일>` → 출력된 로컬 경로(`work/<별칭>/...`)의 사본을 Edit 도구로 고친다. 서버에서 `sed -i` 등으로 직접 고치지 않는다.
2. `sshq diff <별칭> <파일>`로 바뀐 내용을 확인하고, 사용자에게 diff 요점을 보여준다.
3. `sshq put <별칭> <파일>`로 올린다. put이 원격 파일을 서버 홈의 `~/_sshq_backup/<원래 경로>.bak_<시각>`으로 백업하고 확인한 뒤 업로드한다. 백업 경로는 출력에 나온다. 백업을 웹 폴더 안에 따로 만들지 않는다.
4. 올린 뒤 검증한다: PHP는 `sshq <별칭> "php -l <파일>"`, 웹 페이지는 로컬에서 `curl -sI <URL>`로 응답 코드를 본다.
5. 문제가 생기면 바로 `sshq restore <별칭> <파일>`로 되돌리고 사용자에게 알린다.
6. 검증까지 끝나면 `sshq clean <별칭> <파일>`로 로컬 사본을 지운다. 되돌리기는 서버의 백업으로 하므로 로컬 사본은 남기지 않는다. 폴더째 받아 검사만 한 사본도 검사가 끝나면 지운다.
- 여러 파일을 고칠 때는 핵심 파일 하나를 먼저 올려 확인한 뒤 나머지를 폴더 단위로 올린다: `sshq diff <별칭> <폴더>`로 바뀐 파일 목록을 사용자에게 보여주고, `sshq put <별칭> <폴더>`로 바뀐 파일과 새 파일만 한 묶음으로 올린다. 출력의 묶음 번호를 사용자에게 알린다. 폴더 put은 서버에만 있는 파일을 지우지 않는다.
- 묶음에 문제가 있으면 `sshq restore <별칭> --batch <묶음>`으로 한 번에 되돌린다. 바꾼 파일은 그 묶음 직전 상태로 돌아가고, 묶음에서 새로 만든 파일은 `~/_sshq_to_delete/`로 옮겨진다.
- `읽기 전용 서버입니다`가 나오면 우회하지 말고 사용자에게 알린다. mode는 사용자가 요청할 때만 바꾼다.
- 폴더 단위로 크게 바꾸기 전이나 서버 작업(PHP 버전업 등) 전에는 `sshq backup <별칭> [폴더]`로 로컬에 받아 둔다. 출력의 파일 수가 서버와 다르면 경고 내용을 사용자에게 알린다. DB는 포함되지 않는다.
- `backup/`의 백업 파일은 clean 대상이 아니며, 사용자가 요청하지 않으면 지우지 않는다.

## exec를 쓰는 경우
- 조회 명령으로 안 되는 것만 쓴다: 압축 백업, 디렉터리 생성, 권한 확인용 복합 명령 등.
- 삭제(`rm`, `rmdir`), 원본을 덮어쓰는 `mv`, 서비스 재시작, 패키지 설치, `chmod -R`/`chown -R`, crontab 수정, DB 쓰기는 사용자가 명시적으로 요청한 경우에만 한다. 삭제가 필요하면 `rm`·`mv` 대신 `sshq del <별칭> <경로>`로 옮긴다. 원래 경로 그대로 `~/_sshq_to_delete/` 아래로 가고(예: `www/a.php` → `~/_sshq_to_delete/www/a.php`), 폴더 권한은 700으로 맞춰진다. `~/`로 시작하는 경로는 로컬 셸이 바꾸지 않도록 `'~/...'`처럼 따옴표로 감싼다.
- exec 명령은 Claude Code가 실행 전에 사용자 승인을 받는다. 무엇을 왜 하는지 한 줄로 먼저 말한다.

## sudo를 쓰는 경우
- 승인된 명령은 `sshq` 목록의 `sudo` 항목과 `모든 서버 sudo` 줄에 나온다. 명령에 `sudo`를 붙이지 않고 `sshq sudo <별칭> "pm2 list"`처럼 쓴다.
- 목록에 없으면 어떤 명령을 왜 sudo로 써야 하는지 한 줄로 말하고 `sshq sudo-allow <별칭> "<명령>"`을 실행한다. 사용자가 승인 창에서 허락해야 목록에 들어간다. 필요한 만큼만 좁혀서 요청한다(예: `pm2 restart`).
- `--all`은 사용자가 모든 서버에 쓰겠다고 말한 경우에만 요청한다. 그렇지 않으면 작업 중인 별칭으로 요청한다.
- 승인 규칙이 없다는 오류가 나오면 사용자에게 그대로 알린다. 승인 없이 쓰려고 `exec`로 우회하거나 sudo 명령을 다른 방법으로 실행하지 않는다.
- 비밀번호는 sshq가 넣는다. 사용자에게 묻지 않는다.
- 끝나지 않는 명령은 쓰지 않는다. `pm2 logs`는 `--nostream --lines 200`을 붙인다.
- `sudo` 항목의 명령도 서비스에 바로 영향을 준다. 재시작·삭제 등은 사용자가 요청한 경우에만 한다.

## 암호화된 값을 풀 때 (decrypt·encrypt)
- 프로그램 코드가 서버 설정 파일(.env 등)의 키로 암복호화하면, 키 값을 보지 않고 `--key-from <별칭>:<파일>:<변수>` 로 키의 위치만 넘긴다. sshq 가 그 키를 서버에서 읽어 안에서만 쓰고, 값은 화면·파일·기록 어디에도 쓰지 않는다. 코드에 키가 직접 적혀 있으면 `--key` 로 준다.
- 그 키가 허용 목록에 없으면 "허용 목록에 없는 키" 로 거부된다. 어떤 키를 왜 써야 하는지 한 줄로 말하고 `sshq secret-allow <별칭> <파일>:<변수>` 를 실행한다. 사용자가 승인 창에서 허락해야 목록에 들어간다. 허용 목록은 `sshq` 목록의 `secrets` 항목에 나온다.
- 방식은 코드에서 확인해 그대로 준다: `--cipher`(Node crypto 이름, 예: aes-256-cbc), `--key-encoding utf8|hex|base64`, `--key-derivation raw|sha256|md5|evp`(evp 는 crypto-js·openssl 의 "Salted__" 암호문), `--iv`·`--iv-encoding`, `--iv-prefix-bytes`(IV 가 암호문 앞에 붙은 경우), `--tag-suffix-bytes`(GCM 태그가 뒤에 붙은 경우), `--encoding base64|hex`(암호문).
- 여러 건은 표(`--table`, TSV 열 이름 `<열>_encrypted`·`<열>_iv`·`<열>_<옵션 snake_case>`)나 목록(`--items`, JSON `[{id, encrypted, iv, ...}]`)으로 준다. 모든 행이 같은 키·방식이면 `--key-from`·`--key`·`--cipher` 등은 명령에 한 번만 준다(행·항목에 값이 없으면 명령의 값을 쓴다). 행마다 다른 값(IV, 여러 서버의 키)만 열·항목으로 둔다. 서버 키는 서로 다른 것마다 한 번씩만 읽는다. 행마다 IV 가 다르면 DB 값에서 SQL 로 잘라 열로 만든다.
- 키가 DB 프로시저나 코드에 직접 적혀 있으면 `--key` 로 준다. 마스킹 통로를 지나는 대화에서는 본문을 읽을 때 키가 가린 값(`[암호화키-xxxxxx]`)으로 보이니 그 가린 값을 그대로 넣는다. 실행 직전에 원래 값으로 바뀐다. 표 열에 키를 넣지 않는다(행마다 파일에 키가 남는다).
- 푼 값은 개인정보다. 마스킹 통로를 지나지 않는 Claude Code 에서는 화면에 찍지 않으니 `--out <파일>` 로 받고, 파일을 직접 열어 보지 않는다. 확인은 화면에 나오는 건수·값 모양(숫자 `#`)으로만 한다.
- `encrypt` 는 같은 입력이면 같은 암호문이 나오는 방식(ECB, 고정 IV)에서 값으로 DB 를 찾을 때만 쓴다.

## 설정을 직접 고치는 경우
- 사용자가 "여기는 ○○ 서버 쓰는 거야"라고 하거나, 직접 찾아서 확인했으면(별칭 고르기 참고) `sshq` 첫 줄의 현재 프로젝트 이름으로 `sshq set <별칭> projects +<프로젝트>`를 실행한다. projects 전체를 덮어쓰는 `,` 형식은 쓰지 않는다.
- 사용자가 서버 용도를 설명하면 `desc`를 채운다. 근거 없이 추측으로 채우지 않는다.
- 사용자가 새 서버를 추가하라고 하면 `sshq new`로 양식만 만들고, 사용자에게 `sshq.json`에서 해당 별칭의 host·user·password 또는 key를 채워 달라고 한다. 별칭 이름은 기존 별칭처럼 짓되, 애매하면 묻는다.
- host·port·user·password·key·hostkey·sudo·secrets는 사용자만 수정한다(sudo는 `sudo-allow`, secrets는 `secret-allow` 승인으로). 이 값을 대화로 받아도 직접 넣지 말고 사용자가 파일에 넣게 한다.
- `set-auth`·`show-secret`은 사용자나 봇의 Slack `/sshq` 명령이 쓰는 명령이다. AI는 실행하지 않는다. `remove`는 사용자가 별칭을 지우라고 할 때만 실행한다.
- `sshq ui`는 사용자가 별칭 전체를 브라우저 표로 보고 고치는 명령이다(`--auth`는 비밀번호까지 표시). AI는 실행하지 않는다. 사용자가 여러 별칭을 한눈에 보거나 접속정보를 채워야 하면 터미널에서 `sshq ui`를 실행하라고 안내한다.
- 별칭 정보를 확인할 때는 `sshq show <별칭>`을 쓴다.

## 하지 않는 것
- 접속정보 파일 `sshq.json`을 직접 읽거나 편집하지 않는다. `~/.ssh`의 키 파일도 읽지 않는다.
- 서버의 설정 파일에서 읽은 비밀번호·키·토큰을 대화에 그대로 옮기지 않는다.
- `sshq ...`는 단독 명령으로 실행한다. 파이프·`&&`·`;`로 로컬 명령과 묶으면 허용 규칙에 걸리지 않아 막힌다.
- Windows에서는 Bash 도구(Git Bash)로 실행하는 것을 우선한다. PowerShell은 `sshq.cmd`를 거쳐 cmd가 인자를 다시 해석하므로 `"`·`%`가 든 명령은 Bash로 실행한다.
- `diff`에 `줄바꿈이 CRLF로 바뀌었습니다`가 나오면 올리기 전에 로컬 사본을 LF로 되돌린다.
- 접속 오류(Authentication failed, Timed out, 서버 지문 불일치, 접속정보 미입력 등)는 추측으로 고치지 말고 그대로 사용자에게 알린다. 서버 지문 불일치는 사용자가 확인하기 전까지 다시 시도하지 않는다.

## 파일 위치
sshq 저장소 폴더(보통 `~/git/sshq`) 하나에 전부 있다. `~/.local/bin/sshq`(Windows는 `sshq.cmd`도)는 이 폴더의 스크립트를 실행하는 런처, `~/.claude/skills/sshq`는 `skill` 폴더 링크다.
- `sshq`: 스크립트
- `sshq.json`: 접속정보 (git 제외, 각자 입력)
- `work/`: `get`으로 내려받은 사본 (git 제외)
- `backup/`: `backup`으로 받은 tar.gz (git 제외)
- `mirror/`: `mirror`로 받은 코드 사본 (git 제외)
- `skill/SKILL.md`: 이 스킬
