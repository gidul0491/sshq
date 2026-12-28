// 표에서 바꾼 내용만 설정에 적용한다. 화면을 연 뒤에 다른 곳(sshq set 등)에서 바뀐 값은 덮어쓰지 않고 오류로 알린다
//
// 열(column): { name, label, kind, options, defaultValue, removeWhenEmpty, checkValue }
//   kind: text · number(포트) · select(options: [{ value, label }]) · list(쉼표로 구분) · secret(비밀번호)
//   defaultValue: 저장된 값이 없을 때의 값. 설정에 따라 다르면 (aliasConfig) => 값
//   removeWhenEmpty: 비우면 빈 값을 남기지 않고 항목을 지운다
//   checkValue: (값) => 문제가 있으면 문구. list 는 값 하나씩 부른다
const ALIAS_FIELD = 'alias';
const ALIAS_NAME_PATTERN = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._-]*$/;

// changes: {
//   updated: [{ alias, fields: { <항목>: { before, value } } }],
//   added:   [{ rowKey, fields: { <항목>: value } }],
//   removed: [별칭]
// }
// 오류가 하나라도 있으면 nextAliases 를 쓰지 않는다
function applyTableChanges({ aliases, columns, changes, showSecrets, reservedNames, newAliasConfig }) {
  const context = { columns, showSecrets, reservedNames, errors: [], changeLog: [], nextAliases: {} };
  keepAndUpdateAliases(context, aliases, changes);
  addAliases(context, changes.added, newAliasConfig);
  return { errors: context.errors, changeLog: context.changeLog, nextAliases: context.nextAliases };
}

function toTableRows(aliases, columns, showSecrets) {
  const secretColumns = columns.filter((column) => column.kind === 'secret');
  return Object.entries(aliases).map(([alias, aliasConfig]) => ({
    alias,
    values: Object.fromEntries(columns.map((column) => [column.name, column.kind === 'secret' && !showSecrets ? '' : cellText(column, aliasConfig)])),
    savedSecrets: secretColumns.filter((column) => aliasConfig[column.name]).map((column) => column.name),
  }));
}

// ---------- 수정·삭제 ----------
function keepAndUpdateAliases(context, aliases, changes) {
  const removedAliases = new Set(changes.removed);
  const updateByAlias = new Map(changes.updated.map((update) => [update.alias, update]));
  for (const { alias } of changes.updated) {
    if (!Object.hasOwn(aliases, alias)) addError(context, alias, ALIAS_FIELD, '다른 곳에서 삭제된 별칭');
  }
  for (const [alias, currentConfig] of Object.entries(aliases)) {
    if (removedAliases.has(alias)) context.changeLog.push({ act: 'remove', alias, changedFields: [] });
    else if (updateByAlias.has(alias)) updateAlias(context, alias, currentConfig, updateByAlias.get(alias).fields);
    else putAlias(context, alias, alias, currentConfig);
  }
}

function updateAlias(context, alias, currentConfig, changedCells) {
  const nextConfig = structuredClone(currentConfig);
  const { [ALIAS_FIELD]: aliasCell, ...configCells } = changedCells;
  const nextAlias = aliasCell ? aliasCell.value.trim() : alias;
  if (nextAlias !== alias) checkAliasName(context, alias, nextAlias);
  const changedFields = [];
  for (const [fieldName, { before, value }] of Object.entries(configCells)) {
    const column = findColumn(context, fieldName);
    const isHiddenSecret = column.kind === 'secret' && !context.showSecrets;
    if (isHiddenSecret && value === '') continue;
    if (!isHiddenSecret && cellText(column, currentConfig) !== before) addError(context, alias, fieldName, '다른 곳에서 바뀐 값');
    else if (writeCell(context, alias, column, nextConfig, value)) changedFields.push(fieldName);
  }
  putAlias(context, alias, nextAlias, nextConfig);
  context.changeLog.push({ act: 'edit', alias: nextAlias, previousAlias: alias, changedFields });
}

// ---------- 추가 ----------
function addAliases(context, addedRows, newAliasConfig) {
  for (const { rowKey, fields } of addedRows) {
    const { [ALIAS_FIELD]: aliasText = '', ...configCells } = fields;
    const alias = aliasText.trim();
    const aliasConfig = newAliasConfig();
    checkAliasName(context, rowKey, alias);
    for (const [fieldName, value] of Object.entries(configCells)) writeCell(context, rowKey, findColumn(context, fieldName), aliasConfig, value);
    putAlias(context, rowKey, alias, aliasConfig);
    context.changeLog.push({ act: 'new', alias, changedFields: Object.keys(configCells).filter((fieldName) => fields[fieldName] !== '') });
  }
}

// ---------- 셀 값 ----------
function cellText(column, aliasConfig) {
  const savedValue = aliasConfig[column.name];
  if (column.kind === 'list') return (savedValue || []).join(', ');
  return String(savedValue || defaultValueOf(column, aliasConfig));
}

function defaultValueOf(column, aliasConfig) {
  return (typeof column.defaultValue === 'function' ? column.defaultValue(aliasConfig) : column.defaultValue) ?? '';
}

// 값이 맞으면 aliasConfig 에 넣고 true, 아니면 오류를 남기고 false
function writeCell(context, rowKey, column, aliasConfig, cellValue) {
  const { value, problem } = parseCell(column, aliasConfig, cellValue);
  if (problem) {
    addError(context, rowKey, column.name, problem);
    return false;
  }
  const isEmpty = value === '' || (Array.isArray(value) && value.length === 0);
  if (isEmpty && column.removeWhenEmpty) delete aliasConfig[column.name];
  else aliasConfig[column.name] = value;
  return true;
}

function parseCell(column, aliasConfig, cellValue) {
  if (/[\r\n\t\0]/.test(cellValue)) return { problem: '줄바꿈·탭은 넣을 수 없음' };
  if (column.kind === 'secret') return { value: cellValue };
  const trimmedValue = cellValue.trim();
  if (column.kind === 'number') return parsePort(trimmedValue || defaultValueOf(column, aliasConfig));
  if (column.kind === 'list') return parseList(column, trimmedValue);
  if (column.kind === 'select' && !column.options.some((option) => option.value === trimmedValue)) return { problem: '목록에 없는 값' };
  return { value: trimmedValue, problem: trimmedValue && column.checkValue?.(trimmedValue) };
}

function parsePort(portText) {
  const port = Number(portText);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? { value: port } : { problem: '1~65535 숫자' };
}

function parseList(column, listText) {
  const listItems = [...new Set(listText.split(',').map((listItem) => listItem.trim()).filter(Boolean))];
  return { value: listItems, problem: column.checkValue && listItems.map(column.checkValue).find(Boolean) };
}

// ---------- 별칭 이름 ----------
function checkAliasName(context, rowKey, alias) {
  if (!alias) addError(context, rowKey, ALIAS_FIELD, '별칭 입력');
  else if (!ALIAS_NAME_PATTERN.test(alias)) addError(context, rowKey, ALIAS_FIELD, '한글·영문·숫자와 . _ - 만 사용 가능');
  else if (context.reservedNames.includes(alias)) addError(context, rowKey, ALIAS_FIELD, '명령 이름은 별칭으로 사용 불가');
}

function putAlias(context, rowKey, alias, aliasConfig) {
  if (Object.hasOwn(context.nextAliases, alias)) addError(context, rowKey, ALIAS_FIELD, '이미 있는 별칭');
  else context.nextAliases[alias] = aliasConfig;
}

function findColumn(context, fieldName) {
  const column = context.columns.find((candidate) => candidate.name === fieldName);
  if (!column) throw new Error(`수정할 수 없는 항목: ${fieldName}`);
  return column;
}

const addError = (context, rowKey, fieldName, message) => context.errors.push({ rowKey, fieldName, message });

module.exports = { applyTableChanges, toTableRows };
