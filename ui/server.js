// 별칭을 표로 보고 고치는 화면. 이 컴퓨터에서만 열리는 웹 서버를 띄우고 브라우저를 연다
// 이 ui 폴더는 sshq·dbq 저장소에 같은 내용으로 들어 있다. 한쪽을 고치면 다른 쪽에도 복사한다
//
// 다른 웹사이트나 프로그램이 접속정보를 읽거나 바꾸지 못하게 막는다
//   - 127.0.0.1 에만 열고 Host·Origin 을 확인한다
//   - 브라우저를 열 때 한 번만 쓰는 입장권을 쿠키로 바꿔 주고, 쿠키가 없는 요청은 거부한다. 입장권은 화면에 찍지 않는다
//   - 탭을 닫거나 IDLE_LIMIT_MS 동안 쓰지 않으면 끝난다
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { applyTableChanges, toTableRows } = require('./table-changes.js');

const IDLE_LIMIT_MS = 10 * 60 * 1000;
const OPEN_LIMIT_MS = 60 * 1000;
const TAB_CLOSED_WAIT_MS = 5 * 1000; // 새로고침은 이 안에 다시 연결된다
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const PAGE_FILES = {
  '/': ['page.html', 'text/html; charset=utf-8'],
  '/page.js': ['page.js', 'text/javascript; charset=utf-8'],
  '/page.css': ['page.css', 'text/css; charset=utf-8'],
};
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

// aliasTool: {
//   toolName, itemName, columns, reservedNames, showSecrets,
//   readAliases():                 설정 파일을 다시 읽어 { 별칭: 설정 }
//   newAliasConfig():              새 별칭의 빈 설정
//   saveAliases(aliases, changeLog)  설정 파일 저장
// }
function startAliasUi(aliasTool) {
  const session = {
    aliasTool,
    ticket: crypto.randomBytes(32).toString('hex'),
    cookieValue: crypto.randomBytes(32).toString('hex'),
    openTabs: new Set(),
    lastActiveAt: Date.now(),
  };
  const server = http.createServer((request, response) => handleRequest(session, request, response).catch((requestError) => sendJson(response, 500, { message: requestError.message })));
  server.on('error', (serverError) => endSession(session, `화면을 열 수 없습니다: ${serverError.message}`, 1));
  server.listen(0, '127.0.0.1', () => {
    session.origin = `http://127.0.0.1:${server.address().port}`;
    session.cookieName = `${aliasTool.toolName}_ui_${server.address().port}`;
    openBrowser(session, `${session.origin}/open?ticket=${session.ticket}`);
    watchSession(session);
    console.log(`${aliasTool.toolName} 화면을 브라우저에 열었습니다. 탭을 닫거나 Ctrl+C 를 누르면 끝납니다.`);
  });
}

// ---------- 요청 ----------
async function handleRequest(session, request, response) {
  const { pathname, searchParams } = new URL(request.url, session.origin);
  if (`http://${request.headers.host}` !== session.origin) return sendText(response, 403, '접근할 수 없습니다.');
  if (request.method === 'GET' && pathname === '/open') return exchangeTicket(session, searchParams.get('ticket'), response);
  if (!hasSessionCookie(session, request)) return sendText(response, 403, `${session.aliasTool.toolName} ui 를 다시 실행하세요.`);
  if (request.method === 'GET' && PAGE_FILES[pathname]) return sendPageFile(response, ...PAGE_FILES[pathname]);
  if (request.method === 'GET' && pathname === '/api/connection') return keepTabConnection(session, response);
  if (request.method === 'GET' && pathname === '/api/table') return sendJson(response, 200, readTable(session));
  if (request.method === 'POST' && request.headers.origin === session.origin) {
    session.lastActiveAt = Date.now();
    if (pathname === '/api/active') return sendJson(response, 200, {});
    if (pathname === '/api/save') return saveTable(session, JSON.parse(await readBody(request)), response);
  }
  return sendText(response, 404, '없는 주소입니다.');
}

function exchangeTicket(session, ticket, response) {
  if (!session.ticket || !isSameSecret(ticket, session.ticket)) return sendText(response, 403, `${session.aliasTool.toolName} ui 를 다시 실행하세요.`);
  session.ticket = null;
  response.writeHead(303, {
    ...SECURITY_HEADERS,
    'Set-Cookie': `${session.cookieName}=${session.cookieValue}; HttpOnly; SameSite=Strict; Path=/`,
    Location: '/',
  });
  response.end();
}

function hasSessionCookie(session, request) {
  const cookies = (request.headers.cookie || '').split(';').map((cookie) => cookie.trim());
  const sessionCookie = cookies.find((cookie) => cookie.startsWith(`${session.cookieName}=`));
  return Boolean(sessionCookie) && isSameSecret(sessionCookie.slice(session.cookieName.length + 1), session.cookieValue);
}

function isSameSecret(receivedText, expectedText) {
  const received = Buffer.from(receivedText || '');
  const expected = Buffer.from(expectedText);
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

// ---------- 표 ----------
function readTable({ aliasTool }) {
  return {
    toolName: aliasTool.toolName,
    itemName: aliasTool.itemName,
    showSecrets: aliasTool.showSecrets,
    idleLimitMs: IDLE_LIMIT_MS,
    columns: aliasTool.columns.map(({ name, label, kind, options, defaultValue }) => ({ name, label, kind, options, initialValue: kind === 'select' ? defaultValue ?? '' : '' })),
    rows: toTableRows(aliasTool.readAliases(), aliasTool.columns, aliasTool.showSecrets),
  };
}

function saveTable(session, changes, response) {
  const { aliasTool } = session;
  const { errors, changeLog, nextAliases } = applyTableChanges({ ...aliasTool, aliases: aliasTool.readAliases(), changes });
  if (errors.length) return sendJson(response, 409, { errors });
  if (changeLog.length) aliasTool.saveAliases(nextAliases, changeLog);
  return sendJson(response, 200, readTable(session));
}

// ---------- 끝내기 ----------
// 열린 탭마다 연결을 하나 유지해 탭이 닫힌 것을 안다
function keepTabConnection(session, response) {
  response.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream' });
  response.write(':\n\n');
  session.openTabs.add(response);
  response.on('close', () => {
    session.openTabs.delete(response);
    setTimeout(() => { if (!session.openTabs.size) endSession(session, '화면을 닫아 끝냅니다.'); }, TAB_CLOSED_WAIT_MS);
  });
}

function watchSession(session) {
  setTimeout(() => { if (session.ticket) endSession(session, '브라우저가 열리지 않아 끝냅니다.', 1); }, OPEN_LIMIT_MS);
  setInterval(() => {
    if (Date.now() - session.lastActiveAt > IDLE_LIMIT_MS) endSession(session, `${IDLE_LIMIT_MS / 60000}분 동안 쓰지 않아 끝냅니다.`);
  }, 5 * 1000);
}

function endSession(session, message, exitCode = 0) {
  console.log(message);
  process.exit(exitCode);
}

// ---------- 브라우저·응답 ----------
function openBrowser(session, url) {
  const [command, commandArgs] = {
    darwin: ['open', [url]],
    win32: ['rundll32', ['url.dll,FileProtocolHandler', url]],
  }[process.platform] || ['xdg-open', [url]];
  const browserProcess = spawn(command, commandArgs, { stdio: 'ignore', detached: true });
  browserProcess.on('error', () => endSession(session, `브라우저를 열 수 없습니다: ${command}`, 1));
  browserProcess.unref();
}

async function readBody(request) {
  const chunks = [];
  let bodyBytes = 0;
  for await (const chunk of request) {
    bodyBytes += chunk.length;
    if (bodyBytes > MAX_BODY_BYTES) throw new Error('한 번에 저장할 수 있는 크기를 넘었습니다.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendPageFile(response, fileName, contentType) {
  response.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': contentType });
  response.end(fs.readFileSync(path.join(__dirname, fileName)));
}

function sendJson(response, statusCode, content) {
  response.writeHead(statusCode, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(content));
}

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

module.exports = { startAliasUi };
