'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const version = '348_157097';
const [clientRoot, backupRoot] = process.argv.slice(2);
if (!clientRoot) throw new Error('Usage: node scripts/update-skill-skins.cjs <client_data> [backup directory]');
const root = path.resolve(__dirname, '..');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const converted = path.join(clientRoot, 'converted');
const decoded = readJson(path.join(converted, 'skill_performance_decoded.json'));
const master = readJson(path.join(converted, 'skill_master_mapping_' + version + '.json'));
const dictionary = readJson(path.join(converted, 'language', version, 'skill_dictionary_ja.json'));
assert.equal(decoded.version_candidate, version);
assert.equal(master.version_candidate, version);
const mapped = new Map(master.skill_mapping.map(entry => [String(entry.id), entry]));
const names = new Map(dictionary.map(entry => [entry.name_key, entry.name]));
const siteFile = path.join(root, 'data', 'skills.json');
const site = readJson(siteFile);
const skills = new Map(site.skills.map(skill => [skill.id, skill]));
const aliases = [];
const changes = new Map();
for (const record of decoded.skill_skin.filter(item => item.variant_flag === 1)) {
  const id = String(record.appearance_skill_id), baseId = String(record.base_skill_id);
  assert.match(id, /^\d+$/);
  assert.match(baseId, /^\d+$/);
  assert.ok(!aliases.some(([existing]) => existing === id), 'Duplicate skin ID ' + id);
  const base = skills.get(baseId), mapping = mapped.get(id), existing = skills.get(id);
  assert.ok(base && !base.isSkin && mapping?.master_id_present, 'Unknown skill or base ' + id);
  assert.ok(!existing || existing.isSkin, 'Skin overlaps a normal skill ' + id);
  if (mapping.status === 'ORDER_PROVISIONAL') {
    assert.equal(existing?.originalName, mapping.name_ja, 'Provisional name is not already registered: ' + id);
  }
  const originalName = names.get(mapping.name_key);
  assert.ok(originalName && originalName === mapping.name_ja, 'Name mismatch ' + id);
  const parts = originalName.split(/[·・]/);
  const asset = 'assets/skills/' + id + '.png';
  const image = fs.readFileSync(path.join(clientRoot, 'exported_versions', version, 'skills', 'skill_' + id + '.png'));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const target = path.join(root, asset);
  if (!fs.existsSync(target) || !fs.readFileSync(target).equals(image)) changes.set(target, image);
  const skin = {
    ...existing, id, name: parts.join('・'), originalName, kind: base.kind,
    initialRarity: base.initialRarity, isSkin: true, baseSkillId: baseId,
    skinName: parts.slice(1).join('・') || originalName, image: asset,
    performanceSource: existing?.performanceSource || 'baseSkill',
  };
  // Unverified performance is read directly from the base entry at runtime.
  if (skin.performanceSource === 'baseSkill') {
    for (const key of ['facts', 'effect', 'cooldown', 'area', 'foreign', 'noRankValues']) delete skin[key];
  }
  skills.set(id, skin);
  aliases.push([id, baseId]);
}
assert.ok(aliases.length > 0);
const sourceData = fs.readFileSync(siteFile,'utf8');
const eol = sourceData.includes('\r\n')?'\r\n':'\n';
const serializeSkill = skill => JSON.stringify(skill,null,2).split('\n').map(line=>'    '+line).join(eol);
const originals = new Map(site.skills.map(skill=>[skill.id,skill]));
const parsedRows = new Set();
let updatedText = sourceData.replace(/^    \{\r?\n[\s\S]*?^    \}(?=,?\r?$)/gm, block=>{
  let entry;
  try {entry=JSON.parse(block);} catch {return block;}
  if (!originals.has(entry.id)) return block;
  parsedRows.add(entry.id);
  const updated=skills.get(entry.id);
  return updated.isSkin && JSON.stringify(entry)!==JSON.stringify(updated) ? serializeSkill(updated) : block;
});
assert.equal(parsedRows.size,site.skills.length,'Unexpected skill JSON formatting');
const additions=[...skills.values()].filter(skill=>!originals.has(skill.id));
if(additions.length)updatedText=updatedText.replace(/(\r?\n  \],\r?\n  "ranks")/,(_,end)=>','+eol+additions.map(serializeSkill).join(','+eol)+end);
assert.deepEqual(JSON.parse(updatedText).skills,[...skills.values()]);
const updatedData=Buffer.from(updatedText);
const sqlFile = path.join(root, 'supabase', 'skill-posts-jobs.sql');
const sql = fs.readFileSync(sqlFile, 'utf8');
const block = /(-- BEGIN SKILL SKIN ALIASES)\r?\n[\s\S]*?(-- END SKILL SKIN ALIASES)/;
assert.match(sql, block);
const values = aliases.map(([id,base]) => " ('"+id+"','"+base+"')").join(',\n');
const updatedSql = Buffer.from(sql.replace(block, (_,start,end) => [
  start, 'insert into public.community_skill_skin_aliases(skin_id,base_id) values',
  values, 'on conflict(skin_id) do update set base_id=excluded.base_id;', end,
].join('\n')));
for (const [file,contents] of [[siteFile,updatedData],[sqlFile,updatedSql]]) {
  if (!fs.readFileSync(file).equals(contents)) changes.set(file,contents);
}
console.log(aliases.length + ' skins validated; ' + changes.size + ' files to update');
if (backupRoot && changes.size) {
  fs.mkdirSync(backupRoot, {recursive:true});
  const backup = fs.mkdtempSync(path.join(path.resolve(backupRoot),'skill-skins-'));
  for (const file of changes.keys()) {
    if (!fs.existsSync(file)) continue;
    const copy = path.join(backup,path.relative(root,file));
    fs.mkdirSync(path.dirname(copy),{recursive:true});
    fs.copyFileSync(file,copy);
  }
  for (const [file,contents] of changes) fs.writeFileSync(file,contents);
  console.log('Backup: '+backup);
}
