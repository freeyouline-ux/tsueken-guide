'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const [auditFile, version, backupRoot] = process.argv.slice(2);
if (!auditFile || !version || !backupRoot) {
  throw new Error('Usage: node scripts/update-equipment-options.cjs <audit JSON> <client version> <backup directory>');
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const audit = readJson(auditFile)[version];
assert.ok(audit, 'Client version missing in audit');
const catalogueFile = path.join(__dirname, '..', 'data', 'equipment-options.json');
const catalogue = readJson(catalogueFile);
const countries = ['森の国', '山の国', '水の国', '龍の国', '羽の国', 'ハーパディ', 'イグニス', 'エポルシ', 'ノヴァ'];
const seasonFor = country => 'S' + Math.max(0, countries.indexOf(country) - 1);
const countriesByEquipmentLevel = new Map(
  [null, 70, 100, 130, 160, 190, 220, 250, 280].map((level, index) => [level, countries[index]])
);
const equipmentTypes = {200:'剣', 201:'杖', 202:'盾', 203:'バトルグローブ', 204:'法書', 205:'魔導水晶', 210:'兜', 211:'鎧', 212:'靴'};

const countryByPool = new Map();
for (const [index, options] of audit.equipmentOptionPools.entries()) {
  const country = options.flat().map(id => audit.suboptions[id]?.description)
    .flatMap(description => countries.filter(name => description?.startsWith(name + 'のダンジョン')));
  const uniqueCountries = [...new Set(country)];
  assert.ok(uniqueCountries.length < 2, 'Conflicting country-specific equipment options');
  if (uniqueCountries.length) countryByPool.set(index + 1, uniqueCountries[0]);
}

const countriesByOption = new Map();
for (const equipment of audit.equipment) {
  const levelCountry = countriesByEquipmentLevel.get(equipment.levelSettings[0]);
  const poolCountry = countryByPool.get(equipment.optionPool);
  if (levelCountry && poolCountry) assert.equal(levelCountry, poolCountry);
  const country = poolCountry || levelCountry;
  const weights = audit.optionTypeWeights[equipment.typeWeightGroup - 1];
  const pool = audit.equipmentOptionPools[equipment.optionPool - 1];
  if (!country || !weights || !pool) continue;
  for (const [id] of pool) {
    const option = audit.suboptions[id];
    if (!option?.weight || !weights[option.type]) continue;
    if (!countriesByOption.has(id)) countriesByOption.set(id, new Set());
    countriesByOption.get(id).add(country);
  }
}

const comparisonById = Map.groupBy(audit.siteComparisons, row => String(row.id));
const asPercent = raw => String(raw / 100) + '%';
const updatePercents = (text, values) => {
  let index = 0;
  const replacement = text.replace(/\d+(?:\.\d+)?%/g, () => String(Number(values[index++])) + '%');
  assert.equal(index, values.length, 'Effect text does not match the audited parameters');
  return replacement;
};

const qualities = ['SR', 'SSR', 'UR'];
function newCountryBonus(id, row) {
  const name = row.description.replace('{SignedPropValue1}', '');
  const value = name + ' +' + asPercent(row.properties.groups[0][0][1]);
  const values = Object.fromEntries(qualities.map(quality => [quality, value]));
  return {id, type:'MultipleProp', typeLabel:'複合ステータス', name, values, maxValues:{...values},
    effect:'', slots:'全て', seasons:[], probabilities:{}, source:'クライアントデータ'};
}

function newPassive(id, row) {
  const name = row.name.match(/【([^】]+)】/)?.[1];
  assert.ok(name, 'Missing skill display name: ' + id);
  const values = {};
  for (const [index, rarity] of row.passive.qualities.entries()) {
    const quality = qualities[rarity - 3];
    if (!quality) continue;
    const parameters = row.passive.parameters;
    values[quality] = row.description
      .replace('{Skill}', '【' + name + '】')
      .replace(/\{PropValue(\d+)\}/g, (_, slot) => {
        const parameter = parameters[Number(slot) - 1];
        const raw = parameter.values[Math.min(index, parameter.values.length - 1)];
        return parameter.percent ? asPercent(raw) : String(raw);
      });
  }
  assert.ok(Object.keys(values).length, 'Unresolved passive: ' + id);
  const detail = row.name.match(/【([^【】]+)】$/)?.[1] || '';
  const confirmedEffect = /[xy]/.test(detail) ? '' : detail;
  return {id, type:'PassiveSkill', typeLabel:'パッシブ', name, values, maxValues:{...values},
    effect:confirmedEffect, slots:'—', seasons:[], probabilities:{}, source:'クライアントデータ'};
}

const currentIds = new Set(catalogue.options.map(option => option.id));
for (const [id, row] of Object.entries(audit.suboptions)) {
  if (currentIds.has(id) || !countriesByOption.has(Number(id))) continue;
  if (row.type === 3 && row.description?.includes('のダンジョン') && row.properties?.groups.length === 3) {
    catalogue.options.push(newCountryBonus(id, row));
  } else if (['40050','40061','40062','40084','40085'].includes(id)) {
    catalogue.options.push(newPassive(id, row));
  }
}

let confirmed = 0;
for (const option of catalogue.options) {
  const client = audit.suboptions[option.id];
  if (!client) continue;
  if (client.weight === 0) option.clientWeightZero = true;
  else delete option.clientWeightZero;
  const available = countriesByOption.get(Number(option.id));
  if (available?.size) {
    const verifiedCountries = countries.filter(country => available.has(country));
    option.unlockCountries = verifiedCountries;
    option.seasons = [...new Set(verifiedCountries.map(seasonFor))];
    option.probabilities = Object.fromEntries(Object.entries(option.probabilities)
      .filter(([season]) => option.seasons.includes(season)));
    confirmed++;
  }
  if (client.itemTypes === null) {
    option.slots = '全て';
  } else if (Array.isArray(client.itemTypes)) {
    assert.ok(client.itemTypes.every(id => audit.equipmentTypes[id] && equipmentTypes[id]),
      'Unknown equipment type for option ' + option.id);
    option.slots = client.itemTypes.map(id => equipmentTypes[id]).join('・') || '全て';
  }
  for (const row of comparisonById.get(option.id) || []) {
    const {quality} = row;
    const current = option.values[quality];
    if (!current) continue;
    option.values[quality] = updatePercents(current, row.clientInitial);
    option.maxValues[quality] = updatePercents(row.siteMax.length ? option.maxValues[quality] : current, row.clientAtScaleCap);
  }
}
catalogue.clientVersion = version;

const backupFile = path.join(backupRoot, 'equipment-options.json');
if (!fs.existsSync(backupFile)) {
  fs.mkdirSync(backupRoot, {recursive:true});
  fs.copyFileSync(catalogueFile, backupFile, fs.constants.COPYFILE_EXCL);
}
const existing = fs.readFileSync(catalogueFile, 'utf8');
const newline = existing.includes('\r\n') ? '\r\n' : '\n';
const updated = (JSON.stringify(catalogue, null, 2) + '\n').replaceAll('\n', newline);
if (existing !== updated) fs.writeFileSync(catalogueFile, updated, 'utf8');
console.log(`equipment-options: ${catalogue.options.length} rows, ${confirmed} with client country, backup ${backupFile}`);
