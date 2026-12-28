# sshq

Claude Code가 SSH로 서버를 직접 조회하고, 필요하면 백업한 뒤 수정하게 해 주는 명령어와 스킬.

- 조회 명령(`ls`, `cat`, `grep`, `tail`, `find` 등)은 묻지 않고 실행한다.
- 파일 수정은 `get`(내려받기) → 로컬에서 편집 → `diff`(비교) → `put`(서버 홈의 `_sshq_backup/`에 백업 후 업로드) → 확인 → `clean`(로컬 사본 지우기) 순서로 한다.
- 업로드·되돌리기는 백업 후 바로 실행하고, 옮기기·제한 없는 명령은 Claude Code가 실행 전에 사용자 승인을 받는다.

## 설치

Node 22 이상이 필요하다. 설치할 때의 node로 고정되므로 프로젝트의 `.nvmrc`나 `nvm use`와 상관없이 동작한다. 그 node 버전을 지우면 설치를 다시 실행한다.

```
git clone https://github.com/gidul0491/sshq.git ~/git/sshq
~/git/sshq/install.sh
```

`~/.local/bin`이 PATH에 없으면 셸 설정 파일(zsh는 `~/.zshrc`, bash는 `~/.bashrc`)에 추가한다. 새 터미널부터 `sshq`로 실행된다.

### Windows

PowerShell 또는 Git Bash에서 실행한다. bash가 없어도 된다.

```
git clone https://github.com/gidul0491/sshq.git $HOME\git\sshq
node $HOME\git\sshq\install.js
```

- `~/.local/bin`에 Git Bash용 `sshq`와 PowerShell·cmd용 `sshq.cmd`를 만든다. PATH에 없으면 사용자 PATH에 넣는 PowerShell 명령을 알려 준다(Git Bash와 Claude Code에서도 함께 보인다).
- 스킬은 junction으로 링크한다(관리자 권한 불필요).
- nvm-windows는 `C:\nvm4w\nodejs` 링크가 아니라 실제 버전 폴더의 node로 고정한다.
- `sshq.json`과 `work/`·`backup/`·`log/`·`mirror/`는 상속 권한을 끊고 본인만 접근하게 한다. `C:\` 바로 아래 폴더는 기본으로 다른 사용자도 읽을 수 있다.
- Git Bash에서 `/`로 시작하는 원격경로가 `C:/Program Files/Git/...`로 바뀌지 않게 실행기가 막는다.
- 로컬 사본의 줄바꿈이 CRLF로 바뀌면 `diff`가 알려 준다. LF로 되돌린 뒤 올린다.
- 키 없이 ssh-agent를 쓰면 Windows OpenSSH의 agent(`ssh-agent` 서비스)를 쓴다.

1. `~/git/sshq/sshq.json`에 본인 접속정보를 입력한다. 별칭마다 하나씩, 형식은 `sshq.example.json` 참고.
   - 인증은 `password` 또는 `key`(개인키 파일 경로, 예: `~/.ssh/id_ed25519`) 중 하나를 채운다. 둘 다 비우면 ssh-agent를 쓴다.
   - `root`는 상대경로의 기준 폴더다(카페24 웹호스팅은 보통 `www`). 비우면 홈 폴더 기준이다.
   - `hostkey`는 처음 접속할 때 자동으로 저장된다. 이후 서버 지문이 바뀌면 접속을 중단한다.
2. `~/.claude/settings.json`의 `permissions`에 추가한다.

```
"allow": [ "Bash(sshq *)", "Edit(~/git/sshq/work/**)" ],
"ask":   [ "Bash(sshq del *)", "Bash(sshq exec *)", "Bash(sshq sudo-allow *)", "Bash(sshq secret-allow *)", "Bash(sshq remove *)" ],
"deny":  [ "Read(~/git/sshq/sshq.json)", "Edit(~/git/sshq/sshq.json)", "Bash(sshq set-auth *)", "Bash(sshq show-secret *)", "Bash(sshq ui *)" ]
```

`allow`는 Claude가 묻지 않고 조회하고 내려받은 사본을 편집하게 하고, `ask`는 옮기기, 제한 없는 명령, sudo 명령 승인, 키 허용, 별칭 지우기만 사용자 승인을 받게 하고, `deny`는 Claude가 접속정보 파일을 열거나 접속정보를 바꾸거나 비밀번호를 보지 못하게 한다. `set-auth`·`show-secret`은 사람이나 Slack `/sshq`가 직접 실행하는 명령이라 `deny`에 둔다. `~/git/sshq`가 아닌 곳에 받았다면 경로를 바꾼다.

Windows에서는 Claude Code가 PowerShell로 실행할 때를 위해 같은 규칙을 `PowerShell(...)`로도 넣는다. 경로는 `C:\git\sshq`라면 `//c/git/sshq/...` 형식으로 쓴다.

```
"allow": [ "Bash(sshq *)", "PowerShell(sshq *)", "Edit(//c/git/sshq/work/**)" ],
"ask":   [ "Bash(sshq del *)", "Bash(sshq exec *)", "Bash(sshq sudo-allow *)", "Bash(sshq secret-allow *)", "Bash(sshq remove *)", "PowerShell(sshq del *)", "PowerShell(sshq exec *)", "PowerShell(sshq sudo-allow *)", "PowerShell(sshq secret-allow *)", "PowerShell(sshq remove *)" ],
"deny":  [ "Read(//c/git/sshq/sshq.json)", "Edit(//c/git/sshq/sshq.json)", "Bash(sshq set-auth *)", "Bash(sshq show-secret *)", "Bash(sshq ui *)", "PowerShell(sshq set-auth *)", "PowerShell(sshq show-secret *)", "PowerShell(sshq ui *)" ]
```

## 사용

```
sshq                                     # 별칭 목록 (현재 프로젝트를 쓰는 별칭에 *)
sshq <별칭> "<명령>"                      # 조회 명령 실행 (root 폴더에서)
sshq get <별칭> <원격경로>                # work/<별칭>/ 아래로 내려받기 (폴더도 가능)
sshq diff <별칭> <원격경로> [로컬경로]     # 원격과 로컬 사본 비교 (폴더면 바뀐 파일·새 파일 목록)
sshq put <별칭> <원격경로> [로컬경로]      # 원격을 ~/_sshq_backup/에 백업한 뒤 업로드 (폴더면 바뀐 파일만 묶음으로)
sshq restore <별칭> <원격경로> [백업]      # 백업으로 되돌리기, 생략 시 가장 최근 백업
sshq restore <별칭> --batch [묶음]         # 폴더 put 묶음 전체 되돌리기, 생략 시 묶음 목록
sshq log <별칭> [줄수]                    # 서버를 바꾼 작업 기록 (기본 50줄)
sshq del <별칭> <원격경로>                # 지우지 않고 ~/_sshq_to_delete/ 아래로 옮기기 (승인)
sshq clean <별칭> [원격경로]              # work/<별칭>/의 로컬 사본 지우기, 생략 시 전부
sshq backup <별칭> [원격폴더]             # backup/<별칭>/에 tar.gz로 받기, 생략 시 홈 전체
sshq mirror <별칭|--all>                 # root 폴더의 코드만 mirror/<별칭>/에 받기 (숨김·라이브러리·데이터 파일 제외)
sshq exec <별칭> "<명령>"                 # 제한 없는 명령 (승인)
sshq sudo <별칭> "<명령>"                 # 승인된 명령을 sudo로 실행
sshq sudo-allow <별칭|--all> "<명령>"     # sudo로 쓸 명령 승인, --all은 모든 서버 (승인)
sshq sudo-remove <별칭|--all> "<명령>"    # 승인된 sudo 명령 빼기
sshq secret-allow <별칭> <파일>:<변수>    # decrypt·encrypt가 읽을 서버 설정 파일의 키 허용 (승인)
sshq secret-remove <별칭> <파일>:<변수>   # 허용한 키 빼기
sshq decrypt --table <표.tsv> [--out <파일>] [옵션]   # <열>_encrypted·<열>_iv 등을 풀어 <열>로 (명령의 옵션은 모든 행의 기본값)
sshq decrypt --items <목록.json> [--out <파일>] [옵션]  # [{id, encrypted, iv, ...}] 풀기 (명령의 옵션은 모든 항목의 기본값)
sshq decrypt --encrypted <암호문> --cipher <방식> --key-from <별칭>:<파일>:<변수> [옵션]   # 한 건 풀기
sshq encrypt --plain <값> --cipher <방식> --key-from <별칭>:<파일>:<변수> [옵션]           # 검색용 암호화 (ECB·고정 IV)
sshq set <별칭> projects +<프로젝트>      # 이 별칭을 쓰는 프로젝트 추가 (-<프로젝트>는 제거)
sshq set <별칭> projects <a,b>           # 프로젝트 목록 전체를 바꿈 (+ 없이 하나만 쓰면 그 하나만 남음)
sshq set <별칭> <root|desc> <값>          # 수정, 빈 값("")이면 비우기
sshq set <별칭> mode readonly             # 읽기 전용 서버로 (put·restore·del·exec·sudo 거부, ""면 해제)
sshq set <별칭> mirror off                # mirror --all에서 빼기 (""면 다시 포함)
sshq new <별칭> [root] [설명]             # 새 서버 양식 추가
sshq ui [--auth]                         # 별칭을 브라우저 표로 보고 수정, --auth는 비밀번호까지 표시
sshq show [별칭]                         # 별칭 정보를 JSON으로 (비밀번호는 있는지만)
sshq show-secret <별칭>                   # 비밀번호·passphrase까지 보기 (승인, Slack /sshq 보기용)
sshq set-auth <별칭> < 접속정보.json      # host·port·user·password·key·passphrase를 표준 입력으로 바꾸기 (승인)
sshq remove <별칭>                        # 별칭 지우기, 지우기 전 sshq.json은 backup/_sshq_json/에 (승인)
sshq version                             # 설치된 버전과 새 버전 확인
sshq update                              # 새 버전으로 업데이트
```

- 별칭 목록은 별칭마다 항목을 한 줄에 하나씩 보여 주고 빈 항목은 뺀다. 프로그램에서 읽을 때는 `sshq show`(JSON)를 쓴다.
- `projects`에는 프로젝트 이름을 넣는다. git `origin` 저장소 이름 → git 최상위 폴더 이름 → 현재 폴더 이름 순으로 정해지고, `sshq` 첫 줄에 나온다.
- 조회 명령은 허용 목록의 명령을 `|`로 이은 것만 실행된다. 따옴표 밖의 `;` `&&` `||` `>` `<`와 `` ` `` `$(`는 거부된다. `find -exec/-delete`, `git push` 같은 쓰기 옵션도 거부된다. `pm2`는 list·status·`logs --nostream`만 되고(환경변수를 출력하는 jlist·describe는 안 됨), `.env` 파일이 들어간 명령은 거부된다. `pm2`·`node`가 들어간 조회는 로그인 셸(`bash -lc`)로 실행해 nvm 경로를 잡는다.
- `put`은 업로드 전에 원격 파일을 `cp -p`로 백업하고 크기를 확인한다. 백업이 확인되지 않으면 업로드하지 않는다. 원래 파일 권한은 유지한다.
- 백업은 웹에서 열리지 않도록 서버 홈의 `~/_sshq_backup/` 아래에 원래 경로 그대로 둔다. 예: `www/a.php` → `~/_sshq_backup/www/a.php.bak_<시각>`
- `restore`는 되돌리기 직전 상태도 `~/_sshq_backup/` 아래에 `.bak_<시각>_before_restore`로 남긴다.
- 폴더 `get`은 서버에서 tar로 묶어 한 번에 받고, tar를 못 쓰면 파일마다 받는다. 로컬에 이미 있던 파일은 덮어쓰고, 서버에 없는 로컬 파일은 지우지 않는다.
- `backup`은 서버 폴더를 tar.gz 하나로 받아 풀지 않고 보관한다(권한·수정 시각 유지). 홈 전체일 때는 `_sshq_backup`, `_sshq_to_delete`를 뺀다. 받은 뒤 파일 수를 서버와 비교하고, 다르면 서버 경고와 함께 알린다. DB는 포함되지 않는다.
- `mirror`는 별칭의 root(없으면 홈)에서 코드만 골라 `mirror/<별칭>/`에 받는다. 매번 임시 폴더에 새로 받은 뒤 기존 사본과 바꾸므로 서버에서 지운 파일은 사본에서도 사라진다. 받은 시각과 파일 수는 `mirror/<별칭>/_mirror.json`에 남는다.
  - 받는 것: 코드·설정 파일만(`MIRROR_CODE_EXTENSIONS`의 확장자와 Dockerfile·Makefile 등). 서버에 섞인 데이터 파일은 확장자가 제각각이라 받을 것을 고른다.
  - 받지 않는 것: 숨김 파일·폴더(`.env.example`, `.htaccess`, `.gitignore`만 받음), `node_modules`, `vendor`, `logs`, `_sshq_backup`, `_sshq_to_delete`, 2MB가 넘는 파일, 이름이 UTF-8이 아닌 파일(맥에서 만들 수 없음).
  - 이름에 8자리 넘는 숫자(날짜·시각)가 든 json은 프로그램이 쌓은 요청·응답 데이터로 보고 받지 않는다.
  - 서버의 `.gitignore`에 걸린 파일도 받지 않는다. 서버 배포본에는 `.git`이 없는 경우가 많아 `.gitignore`만 받아 로컬 git(`check-ignore --no-index`)으로 판정한다. `.next`는 판정에서 뺀다.
  - Next.js 빌드(`.next`)는 `.map`과 서버 JS만 받는다. `.map`에 원본 소스가 있으면 `<프로젝트>/_map_sources/`에 꺼내고 `.next`는 지운다.
  - `--all`은 접속정보가 있고 `mirror`가 `off`가 아닌 별칭을 모두 받는다. 개인 서버나 데이터만 있는 계정은 `sshq set <별칭> mirror off`로 뺀다.
  - 모든 별칭의 사본을 합해 10GB를 넘게 되면 그 별칭은 새로 받은 것을 버리고 전에 받은 사본을 둔다. 실행이 끝나면 전체 크기를 보여 준다.
  - `remove`로 별칭을 지우면 그 사본도 지운다. sshq.json에 없는 별칭의 사본은 `mirror`를 실행할 때 지운다.
- 폴더 `put`은 로컬 폴더와 원격을 비교해 바뀐 파일과 새 파일만 같은 시각(묶음)으로 백업·업로드하고, 묶음 내용을 `~/_sshq_backup/.batches/<묶음>.json`에 적어 둔다. 서버에만 있는 파일은 지우지 않는다. `restore --batch`는 바꾼 파일을 묶음 직전 백업으로 되돌리고, 새로 만든 파일은 `~/_sshq_to_delete/`로 옮긴다.
- `restore`는 이름의 시각으로 가장 최근 백업을 고른다(백업은 원본 수정 시각을 유지하므로 파일 시각으로 고르지 않는다).
- 서버를 바꾼 작업(put·restore·del·exec·sudo)과 sudo 승인 목록 변경은 `log/<별칭>.log`에 남는다(git 제외).
- `sudo`는 그 별칭의 `sudo` 목록이나 모든 서버 목록(`sshq.json`의 `_global`)에 있는 명령만 실행한다. 단어 단위로 앞부분이 같아야 한다(`pm2`는 모든 pm2 명령, `pm2 restart`는 restart만). `;` `&&` `>` 등은 거부하고, `|` 뒤에는 조회 명령만 쓸 수 있다.
- sudo 비밀번호는 별칭의 `password`를 쓰고, 서버가 물을 때만 보낸다. 틀리면 다시 시도하지 않는다. `password`가 비어 있으면 서버의 sudo 설정이 비밀번호를 묻지 않는 경우에만 실행된다.
- `--all`로 승인한 명령은 앞으로 추가할 서버에도 적용된다. `readonly` 별칭에서는 실행되지 않는다. 변경 기록은 `sshq log --all`로 본다. `_global`과 `--all`은 별칭으로 쓸 수 없다.
- `set-auth`는 접속정보를 명령줄이 아닌 표준 입력의 JSON으로 받는다(프로세스 목록·셸 기록에 남지 않게). 들어온 항목만 바꾸고, `password`·`key`·`passphrase`는 빈 문자열이면 그대로 두고 `null`이면 지운다. host·port가 바뀌면 저장된 서버 지문을 지워 다음 접속 때 새로 저장한다. 예: `echo '{"host":"1.2.3.4","user":"simg","password":"..."}' | sshq set-auth <별칭>`
- `set-auth`·`remove`는 바꾸기 전 sshq.json을 `backup/_sshq_json/sshq.json.bak_<시각>`에 백업하고, 바꾼 항목 이름(값은 빼고)을 `log/<별칭>.log`에 남긴다.
- `ui`는 모든 별칭을 브라우저 표로 보여 주고, 바꾼 셀만 모아 한 번에 저장한다. 비밀번호는 있는지만 보이고 새 값을 넣어 바꿀 수 있다(비워 두면 그대로). `--auth`를 붙이면 비밀번호까지 표시한다.
  - 127.0.0.1에서만 열리고, 탭을 닫거나 10분 동안 쓰지 않으면 끝난다. 저장하지 않은 변경이 있으면 끝나지 않는다.
  - 저장할 때 sshq.json을 다시 읽어 바꾼 셀만 적용한다. 화면을 연 뒤 다른 곳에서 바뀐 셀은 덮어쓰지 않고 오류로 알린다. 저장 전 파일은 `backup/_sshq_json/`에 백업한다.
  - AI가 실행하지 못하게 `deny`에 둔다.
  - `ui/` 폴더는 sshq와 dbq 저장소에 같은 내용으로 들어 있다. 한쪽을 고치면 다른 쪽에도 복사한다.
- `show`는 비밀번호·passphrase·서버 지문을 값 대신 있는지(`hasPassword` 등)로만 보여준다.
- `decrypt`·`encrypt`는 서버 설정 파일의 키(`--key-from <별칭>:<파일>:<변수>`)를 서버에서 읽어 sshq 안에서만 쓴다. 키 값은 화면·파일·기록 어디에도 쓰지 않고, 쓴 사실만 `log/<별칭>.log` 에 `secret-use` 로 남긴다. 별칭의 허용 목록(`secret-allow`)에 있는 키만 읽는다.
- `decrypt`의 결과(푼 값)는 사람이 직접 실행했거나 마스킹 통로(`ANTHROPIC_BASE_URL` 이 `http://127.0.0.1:<포트>`)를 지나는 Claude Code 안일 때만 화면에 찍는다. 그 밖의 Claude Code 에서는 `--out <파일>` 로만 받는다. `--out` 이면 화면에는 건수와 값 모양만 나온다.
- `sudo-allow`·`secret-allow`·`set-auth`·`remove`·`show-secret`은 Claude Code 안에서 실행할 때 설정에 그 명령의 `ask` 또는 `deny` 규칙이 없으면 거부된다. 터미널이나 다른 프로그램에서 직접 실행할 때는 검사하지 않는다. AI가 승인 없이 실행하지 못하게 하려는 것이다. 승인 목록은 `sshq set`으로 고칠 수 없다. `pm2` 전체를 승인하면 `pm2 start`로 어떤 프로그램이든 root로 띄울 수 있으니, 재시작만 필요하면 `pm2 restart`처럼 좁혀서 승인한다.
- `mode`가 `readonly`인 별칭은 put·restore·del·exec·sudo를 거부한다. 조회·get·diff·backup은 된다.
- `del`은 지우지 않고 서버 홈의 `~/_sshq_to_delete/` 아래 원래 경로로 옮긴다. 같은 이름이 있으면 뒤에 `_<시각>`을 붙인다. 옮긴 뒤 원래 자리에서 사라졌는지 확인한다.
- `~/_sshq_backup`, `~/_sshq_to_delete` 폴더 권한은 sshq가 700(본인만)으로 맞춘다.
- `~/`로 시작하는 원격경로는 로컬 셸이 바꾸지 않도록 `'~/...'`처럼 따옴표로 감싼다.
- 출력은 최대 2000줄.

## 업데이트

```
sshq version
sshq update
```

`update`는 새 커밋을 받은 뒤 지금 쓰는 node로 설치(`install.js`)를 다시 실행한다. 로컬에서 고친 파일이나 올리지 않은 커밋이 있으면 멈춘다.
