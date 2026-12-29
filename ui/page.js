// 별칭 표 화면. 바꾼 셀만 모아 저장하고, 비밀번호를 포함한 모든 값은 이 탭의 메모리에만 둔다
const ALIAS_COLUMN = { name: 'alias', label: '별칭', kind: 'text' };
const ACTIVE_REPORT_INTERVAL_MS = 30 * 1000;
const MIN_COLUMN_LETTERS = 6;
const MAX_COLUMN_LETTERS = 38;
const LETTER_WIDTH_PX = 7.4;
const ACTION_COLUMN_WIDTH_PX = 64;
const EXPANDED_CELL_WIDTH_PX = 480;
const EXPANDED_CELL_GAP_PX = 8;

const $ = (elementId) => document.getElementById(elementId);
let table; // 서버가 준 표 설명 (columns, showSecrets 등)
let columns = [];
let tableRows = []; // { rowKey, savedValues, values, savedSecrets, errors, isAdded, isRemoved, rowElement, fieldElements }
let sorting = { columnName: null, direction: null };
let nextAddedNumber = 1;
let lastActiveAt = Date.now();
let isEnded = false;

start();

async function start() {
  bindToolbar();
  showTable(await requestJson('/api/table'));
  watchConnection();
  setInterval(reportActivity, ACTIVE_REPORT_INTERVAL_MS);
}

// ---------- 표 그리기 ----------
function showTable(newTable) {
  table = newTable;
  columns = [ALIAS_COLUMN, ...table.columns];
  tableRows = table.rows.map(toTableRow);
  document.title = table.toolName;
  drawHeadings();
  drawRows();
  refreshToolbar();
}

function toTableRow({ alias, values, savedSecrets }) {
  const savedValues = { alias, ...values };
  return createRow({ rowKey: alias, savedValues, savedSecrets, isAdded: false });
}

function createRow({ rowKey, savedValues, savedSecrets, isAdded }) {
  const row = { rowKey, savedValues, values: { ...savedValues }, savedSecrets, errors: {}, isAdded, isRemoved: false, fieldElements: {} };
  row.rowElement = document.createElement('tr');
  row.rowElement.classList.toggle('is-added', isAdded);
  row.rowElement.append(...columns.map((column) => createFieldCell(row, column)), createActionCell(row));
  return row;
}

function drawHeadings() {
  const widthElements = columns.map((column) => createWidthElement(columnWidth(column)));
  const tableArea = document.querySelector('.table-area');
  tableArea.style.setProperty('--alias-width', widthElements[0].style.width);
  tableArea.style.setProperty('--action-width', `${ACTION_COLUMN_WIDTH_PX}px`);
  $('widths').replaceChildren(...widthElements, createWidthElement(ACTION_COLUMN_WIDTH_PX));
  $('headings').replaceChildren(...columns.map(createHeading), createActionHeading());
}

function createWidthElement(widthPx) {
  const widthElement = document.createElement('col');
  widthElement.style.width = `${widthPx}px`;
  return widthElement;
}

// 가장 긴 값에 맞추되 너무 넓어지지 않게 한다. 한글은 두 글자 폭으로 본다
function columnWidth(column) {
  const shownTexts = tableRows.map((row) => shownText(column, row.values[column.name]));
  const longestLetters = Math.max(...[...shownTexts, `${column.label}  ↕`].map(letterWidth), MIN_COLUMN_LETTERS);
  return Math.round(Math.min(longestLetters, MAX_COLUMN_LETTERS) * LETTER_WIDTH_PX) + (column.kind === 'select' ? 40 : 20);
}

const letterWidth = (text) => [...text].reduce((width, letter) => width + (letter > '\u1100' ? 1.7 : 1), 0);
const shownText = (column, value) => (column.kind === 'select' ? column.options.find((option) => option.value === value)?.label ?? value : value);

function createHeading(column) {
  const heading = document.createElement('th');
  heading.scope = 'col';
  heading.classList.toggle('alias-cell', column === ALIAS_COLUMN);
  const isSorted = sorting.columnName === column.name;
  if (isSorted) heading.ariaSort = sorting.direction;
  const sortButton = document.createElement('button');
  sortButton.type = 'button';
  const sortMark = document.createElement('span');
  sortMark.className = 'sort-mark';
  sortMark.textContent = isSorted ? { descending: '↓', ascending: '↑' }[sorting.direction] : '↕';
  sortButton.append(column.label, sortMark);
  sortButton.addEventListener('click', () => changeSorting(column.name));
  heading.append(sortButton);
  return heading;
}

function createActionHeading() {
  const heading = document.createElement('th');
  heading.className = 'row-action';
  return heading;
}

function drawRows() {
  const visibleRows = visibleRowsInOrder();
  $('rows').replaceChildren(...visibleRows.map((row) => row.rowElement));
  $('empty').hidden = visibleRows.length > 0;
}

// 추가한 줄은 검색·정렬과 상관없이 맨 위에 둔다
function visibleRowsInOrder() {
  const searchWords = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const savedRows = tableRows.filter((row) => !row.isAdded && matchesSearch(row, searchWords));
  return [...tableRows.filter((row) => row.isAdded), ...sortRows(savedRows)];
}

function matchesSearch(row, searchWords) {
  const searchedText = columns.filter((column) => column.kind !== 'secret').map((column) => shownText(column, row.values[column.name])).join('\n').toLowerCase();
  return searchWords.every((searchWord) => searchedText.includes(searchWord));
}

function sortRows(rows) {
  if (!sorting.columnName) return rows;
  const column = columns.find((candidate) => candidate.name === sorting.columnName);
  const sortedText = (row) => (column.kind === 'secret' && !table.showSecrets ? String(row.savedSecrets.includes(column.name)) : shownText(column, row.values[column.name]));
  const directionSign = sorting.direction === 'ascending' ? 1 : -1;
  return [...rows].sort((rowA, rowB) => directionSign * sortedText(rowA).localeCompare(sortedText(rowB), 'ko', { numeric: true }));
}

// 내림차순 → 오름차순 → 미적용
function changeSorting(columnName) {
  const nextDirection = sorting.columnName !== columnName ? 'descending' : { descending: 'ascending', ascending: null }[sorting.direction];
  sorting = nextDirection ? { columnName, direction: nextDirection } : { columnName: null, direction: null };
  drawHeadings();
  drawRows();
}

// ---------- 셀 ----------
function createFieldCell(row, column) {
  const cell = document.createElement('td');
  cell.className = 'field';
  cell.classList.toggle('alias-cell', column === ALIAS_COLUMN);
  const fieldElement = column.kind === 'select' ? createSelect(column) : createTextInput(row, column);
  fieldElement.setAttribute('aria-label', column.label);
  fieldElement.value = row.values[column.name];
  fieldElement.title = column.kind === 'secret' ? '' : row.values[column.name];
  fieldElement.addEventListener(column.kind === 'select' ? 'change' : 'input', () => changeCell(row, column, fieldElement.value));
  fieldElement.addEventListener('keydown', (event) => handleCellKey(event, row, column));
  row.fieldElements[column.name] = fieldElement;
  cell.append(fieldElement);
  return cell;
}

function createSelect(column) {
  const select = document.createElement('select');
  select.append(...column.options.map((option) => new Option(option.label, option.value)));
  return select;
}

function createTextInput(row, column) {
  const input = document.createElement('textarea');
  const isHiddenSecret = column.kind === 'secret' && !table.showSecrets;
  Object.assign(input, { rows: 1, autocomplete: 'off', spellcheck: false });
  if (column.kind === 'number') input.inputMode = 'numeric';
  // 비밀번호 관리 프로그램이 저장하겠다고 묻지 않게 한다
  input.setAttribute('data-1p-ignore', '');
  input.setAttribute('data-lpignore', 'true');
  input.classList.toggle('is-hidden-secret', isHiddenSecret);
  if (isHiddenSecret && row.savedSecrets.includes(column.name)) input.placeholder = '있음';
  input.addEventListener('focus', () => expandInput(input));
  input.addEventListener('input', () => { removeLineBreaks(input); expandInput(input); });
  input.addEventListener('blur', () => { collapseInput(input); input.scrollTo(0, 0); });
  input.addEventListener('paste', (event) => pasteCells(event, row, column));
  return input;
}

// 셀보다 긴 값은 고치는 동안 여러 줄로 펼친다. 고정된 별칭·삭제 열에 가리지 않게 그 사이에 두고, 별칭은 제 셀에서 펼친다
function expandInput(input) {
  const scrolledTopPx = input.scrollTop;
  collapseInput(input);
  if (input.scrollWidth <= input.clientWidth) return;
  const cell = input.parentElement;
  const cellBox = cell.getBoundingClientRect();
  const visibleArea = visibleFieldArea();
  const leftLimitPx = cell.classList.contains('alias-cell') ? cellBox.left : visibleArea.left;
  const widthPx = Math.min(Math.max(EXPANDED_CELL_WIDTH_PX, cellBox.width), visibleArea.right - leftLimitPx);
  const leftPx = Math.max(Math.min(cellBox.left, visibleArea.right - widthPx), leftLimitPx);
  input.classList.add('is-expanded');
  Object.assign(input.style, { width: `${widthPx}px`, left: `${leftPx - cellBox.left}px`, height: '0' });
  const contentHeightPx = input.scrollHeight + input.offsetHeight - input.clientHeight;
  const heightBelowPx = visibleArea.bottom - cellBox.top;
  const heightAbovePx = cellBox.bottom - visibleArea.top;
  const opensUpward = contentHeightPx > heightBelowPx && heightAbovePx > heightBelowPx;
  input.classList.toggle('is-upward', opensUpward);
  input.style.height = `${Math.min(contentHeightPx, opensUpward ? heightAbovePx : heightBelowPx)}px`;
  input.scrollTop = scrolledTopPx;
}

function collapseInput(input) {
  input.classList.remove('is-expanded', 'is-upward');
  Object.assign(input.style, { width: '', left: '', height: '' });
}

// 머리글과 고정된 별칭·삭제 열을 뺀, 값이 보이는 영역
function visibleFieldArea() {
  const tableArea = document.querySelector('.table-area').getBoundingClientRect();
  const aliasHeading = $('headings').firstElementChild.getBoundingClientRect();
  const actionHeading = $('headings').lastElementChild.getBoundingClientRect();
  return {
    left: aliasHeading.right + EXPANDED_CELL_GAP_PX,
    right: actionHeading.left - EXPANDED_CELL_GAP_PX,
    top: aliasHeading.bottom + EXPANDED_CELL_GAP_PX,
    bottom: tableArea.bottom - EXPANDED_CELL_GAP_PX,
  };
}

// 값은 모두 한 줄이다. 붙여넣은 글의 줄바꿈은 뺀다
function removeLineBreaks(input) {
  if (!/[\r\n]/.test(input.value)) return;
  const caretIndex = input.value.slice(0, input.selectionStart).replace(/[\r\n]+/g, '').length;
  input.value = input.value.replace(/[\r\n]+/g, '');
  input.setSelectionRange(caretIndex, caretIndex);
}

function changeCell(row, column, newValue) {
  row.values[column.name] = newValue;
  delete row.errors[column.name];
  refreshCell(row, column);
  refreshToolbar();
}

function setCellValue(row, column, newValue) {
  const fieldElement = row.fieldElements[column.name];
  fieldElement.value = newValue;
  changeCell(row, column, newValue);
  if (fieldElement === document.activeElement && column.kind !== 'select') expandInput(fieldElement);
}

function refreshCell(row, column) {
  const fieldElement = row.fieldElements[column.name];
  const errorMessage = row.errors[column.name];
  fieldElement.parentElement.classList.toggle('is-changed', !row.isAdded && isChanged(row, column));
  fieldElement.parentElement.classList.toggle('has-error', Boolean(errorMessage));
  fieldElement.title = errorMessage || (column.kind === 'secret' ? '' : row.values[column.name]);
}

const isChanged = (row, column) => row.values[column.name] !== row.savedValues[column.name];

// Enter·↓ 아래 줄, Shift+Enter·↑ 위 줄, Esc 저장된 값으로. 여러 줄로 펼친 셀에서 ↑·↓ 는 셀 안에서 움직인다. 한글을 조합하는 중의 Enter 는 글자를 확정하는 키라 넘어간다
function handleCellKey(event, row, column) {
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey) return;
  const usesArrowKeys = column.kind === 'select' || event.target.classList.contains('is-expanded');
  if (event.key === 'Escape') setCellValue(row, column, row.savedValues[column.name]);
  else if (event.key === 'Enter') moveToRow(event, row, column, event.shiftKey ? -1 : 1);
  else if (event.key === 'ArrowDown' && !usesArrowKeys) moveToRow(event, row, column, 1);
  else if (event.key === 'ArrowUp' && !usesArrowKeys) moveToRow(event, row, column, -1);
}

function moveToRow(event, row, column, step) {
  event.preventDefault();
  const shownRows = shownEditableRows();
  const nextField = shownRows[shownRows.indexOf(row) + step]?.fieldElements[column.name];
  if (!nextField) return;
  nextField.focus();
  if (nextField.select) nextField.select();
}

// 지금 화면에 보이는 순서대로. 고치는 중에는 다시 정렬하지 않는다
function shownEditableRows() {
  return [...$('rows').children].map((rowElement) => tableRows.find((row) => row.rowElement === rowElement)).filter((row) => !row.isRemoved);
}

// ---------- 붙여넣기 ----------
// 엑셀에서 복사한 여러 셀은 고른 셀부터 오른쪽·아래로 채운다
function pasteCells(event, firstRow, firstColumn) {
  const pastedCells = parseCopiedCells(event.clipboardData.getData('text/plain'));
  if (pastedCells.length === 1 && pastedCells[0].length === 1) return;
  event.preventDefault();
  const targetRows = pasteTargetRows(firstRow, pastedCells.length);
  const targetColumns = columns.slice(columns.indexOf(firstColumn));
  let skippedCount = 0;
  pastedCells.forEach((rowCells, rowIndex) => rowCells.forEach((cellValue, columnIndex) => {
    const [row, column] = [targetRows[rowIndex], targetColumns[columnIndex]];
    const acceptedValue = row && column ? acceptedCellValue(column, cellValue) : undefined;
    if (acceptedValue === undefined) skippedCount += 1;
    else setCellValue(row, column, acceptedValue);
  }));
  showMessage(skippedCount ? `넣지 못한 셀 ${skippedCount}개` : '', skippedCount > 0);
}

// 추가한 줄에서 시작하면 기존 줄을 덮지 않고 모자란 만큼 줄을 더 추가한다
function pasteTargetRows(firstRow, neededCount) {
  const shownRows = shownEditableRows();
  const followingRows = shownRows.slice(shownRows.indexOf(firstRow));
  if (!firstRow.isAdded) return followingRows;
  const addedRows = followingRows.filter((row) => row.isAdded);
  while (addedRows.length < neededCount) addedRows.push(insertAddedRow());
  return addedRows;
}

function acceptedCellValue(column, cellValue) {
  if (column.kind === 'secret') return cellValue;
  if (column.kind !== 'select') return cellValue.replace(/[\t\n]+/g, ' ');
  return column.options.find((option) => option.value === cellValue.trim() || option.label === cellValue.trim())?.value;
}

// 탭으로 열, 줄바꿈으로 행을 나눈다. 줄바꿈·따옴표가 든 셀은 엑셀이 큰따옴표로 감싸 준다
function parseCopiedCells(copiedText) {
  const normalizedText = copiedText.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  if (!/[\t\n]/.test(normalizedText)) return [[normalizedText]];
  const parsedRows = [[]];
  const cellPattern = /(?:"((?:[^"]|"")*)"(?=[\t\n]|$)|([^\t\n]*))(\t|\n|$)/gy;
  for (let match = cellPattern.exec(normalizedText); match; match = cellPattern.exec(normalizedText)) {
    parsedRows.at(-1).push(match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
    if (match[3] === '') break;
    if (match[3] === '\n') parsedRows.push([]);
  }
  return parsedRows;
}

// ---------- 줄 추가·삭제 ----------
function createActionCell(row) {
  const cell = document.createElement('td');
  cell.className = 'row-action';
  const actionButton = document.createElement('button');
  actionButton.type = 'button';
  actionButton.textContent = '삭제';
  actionButton.addEventListener('click', () => toggleRemoved(row, actionButton));
  cell.append(actionButton);
  return cell;
}

function toggleRemoved(row, actionButton) {
  if (row.isAdded) {
    tableRows = tableRows.filter((candidate) => candidate !== row);
    drawRows();
  } else {
    row.isRemoved = !row.isRemoved;
    row.rowElement.classList.toggle('is-removed', row.isRemoved);
    actionButton.textContent = row.isRemoved ? '취소' : '삭제';
    for (const fieldElement of Object.values(row.fieldElements)) fieldElement.disabled = row.isRemoved;
  }
  refreshToolbar();
}

function insertAddedRow() {
  const savedValues = Object.fromEntries(columns.map((column) => [column.name, column.initialValue ?? '']));
  const row = createRow({ rowKey: `added:${nextAddedNumber}`, savedValues, savedSecrets: [], isAdded: true });
  nextAddedNumber += 1;
  tableRows.push(row);
  drawRows();
  refreshToolbar();
  return row;
}

// ---------- 저장 ----------
async function saveChanges() {
  const changes = collectChanges();
  if (isEnded || !changeCount(changes) || !confirmRiskyChanges(changes)) return;
  $('save').disabled = true;
  try {
    const savedTable = await requestJson('/api/save', changes);
    if (savedTable.errors) return showErrors(savedTable.errors);
    showTable(savedTable);
    showMessage('저장 완료');
  } catch (saveError) {
    showMessage(`저장 실패: ${saveError.message}`, true);
  } finally {
    refreshToolbar();
  }
}

function collectChanges() {
  const savedRows = tableRows.filter((row) => !row.isAdded);
  return {
    updated: savedRows.filter((row) => !row.isRemoved && changedColumns(row).length).map((row) => ({
      alias: row.rowKey,
      fields: Object.fromEntries(changedColumns(row).map((column) => [column.name, { before: row.savedValues[column.name], value: row.values[column.name] }])),
    })),
    added: tableRows.filter((row) => row.isAdded).map((row) => ({ rowKey: row.rowKey, fields: row.values })),
    removed: savedRows.filter((row) => row.isRemoved).map((row) => row.rowKey),
  };
}

const changedColumns = (row) => columns.filter((column) => isChanged(row, column));
const changeCount = ({ updated, added, removed }) => updated.length + added.length + removed.length;

function confirmRiskyChanges({ updated, removed }) {
  const renamedRows = updated.filter(({ fields }) => fields.alias);
  const confirmLines = [
    ...removed.map((alias) => `삭제: ${alias}`),
    ...renamedRows.map(({ alias, fields }) => `별칭 변경: ${alias} → ${fields.alias.value}`),
  ];
  return !confirmLines.length || window.confirm(`${confirmLines.join('\n')}\n\n저장할까요?`);
}

function showErrors(saveErrors) {
  for (const { rowKey, fieldName, message } of saveErrors) {
    const row = tableRows.find((candidate) => candidate.rowKey === rowKey);
    if (!row) continue;
    row.errors[fieldName] = message;
    refreshCell(row, columns.find((column) => column.name === fieldName));
  }
  const [{ rowKey, fieldName, message }] = saveErrors;
  const firstErrorRow = tableRows.find((row) => row.rowKey === rowKey);
  if (firstErrorRow && !firstErrorRow.rowElement.isConnected) {
    $('search').value = '';
    drawRows();
  }
  firstErrorRow?.fieldElements[fieldName].focus();
  const otherCount = saveErrors.length - 1;
  showMessage(`저장 안 됨: ${firstErrorRow?.values.alias || '새 줄'} ${columns.find((column) => column.name === fieldName).label} - ${message}${otherCount ? ` 외 ${otherCount}개` : ''}`, true);
}

// ---------- 위쪽 단추 ----------
function bindToolbar() {
  $('search').addEventListener('input', drawRows);
  $('add').addEventListener('click', () => {
    const addedRow = insertAddedRow();
    document.querySelector('.table-area').scrollTo(0, 0);
    addedRow.fieldElements.alias.focus();
  });
  $('reset').addEventListener('click', () => { showTable(table); showMessage(''); });
  $('save').addEventListener('click', saveChanges);
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveChanges();
    }
  });
  for (const activityEvent of ['pointerdown', 'pointermove', 'keydown', 'wheel']) document.addEventListener(activityEvent, () => { lastActiveAt = Date.now(); }, { passive: true });
  window.addEventListener('beforeunload', (event) => { if (hasUnsavedChanges()) event.preventDefault(); });
}

const hasUnsavedChanges = () => changeCount(collectChanges()) > 0;

function refreshToolbar() {
  const unsavedCount = changeCount(collectChanges());
  $('title').textContent = `${table.itemName} ${tableRows.filter((row) => !row.isAdded).length}개`;
  $('save').textContent = unsavedCount ? `저장 (${unsavedCount})` : '저장';
  $('save').disabled = isEnded || !unsavedCount;
  $('reset').disabled = !unsavedCount;
  $('add').disabled = isEnded;
}

function showMessage(message, isError = false) {
  $('message').textContent = message;
  $('message').title = message;
  $('message').classList.toggle('is-error', isError);
}

// ---------- 서버 연결 ----------
function watchConnection() {
  const connection = new EventSource('/api/connection');
  connection.onerror = () => {
    connection.close();
    endPage();
  };
}

// 저장하지 않은 내용이 있으면 서버가 끝나지 않게 계속 알린다
function reportActivity() {
  if (isEnded) return;
  const wasActive = Date.now() - lastActiveAt < ACTIVE_REPORT_INTERVAL_MS;
  if (wasActive || hasUnsavedChanges()) requestJson('/api/active', {}).catch(endPage);
}

// 서버가 끝나면 값을 화면에서 지운다. 저장하지 않은 내용이 있으면 옮겨 적을 수 있게 남긴다
function endPage() {
  if (isEnded) return;
  isEnded = true;
  const hasUnsaved = hasUnsavedChanges();
  if (!hasUnsaved) {
    tableRows = [];
    table.rows = [];
    $('rows').replaceChildren();
    $('search').disabled = true;
  }
  refreshToolbar();
  $('title').textContent = table.itemName;
  showMessage(`연결 종료. ${table.toolName} ui 다시 실행${hasUnsaved ? ' (저장 안 된 변경 있음)' : ''}`, true);
}

async function requestJson(requestPath, requestBody) {
  const response = await fetch(requestPath, requestBody && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody) });
  const content = await response.json();
  if (!response.ok && !content.errors) throw new Error(content.message);
  return content;
}
