'use strict';
const fs=require('fs'),path=require('path');const root=__dirname,errors=[];
function read(name){try{return JSON.parse(fs.readFileSync(name==='timeline.json'&&process.argv[2]?process.argv[2]:path.join(root,'data',name),'utf8'));}catch(e){errors.push(name+': '+e.message);return null;}}
const config=read('site-config.json'),events=read('timeline.json'),skills=read('skills.json'),classes=read('classes.json'),growth=read('skill-growth.json'),shapes=read('skill-range-shapes.json'),options=read('equipment-options.json'),sets=read('equipment-sets.json'),destiny=read('destiny.json');
function unique(rows,key,file){if(!Array.isArray(rows)){errors.push(file+': 配列が必要です');return;}const ids=new Set();for(const row of rows){if(row[key]===undefined||ids.has(String(row[key])))errors.push(file+': IDが未設定または重複 '+row[key]);ids.add(String(row[key]));}}
if(config){for(const [season,date]of Object.entries(config.starts||{})){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date)))errors.push('site-config.json: 開始日を確認 '+season);if(!config.names?.[season])errors.push('site-config.json: シーズン名が未設定 '+season);}}
if(!Array.isArray(events))errors.push('timeline.json: 配列が必要です');
if(Array.isArray(events)){unique(events,'id','timeline.json');for(const e of events){if(!config?.starts?.[e.season])errors.push('timeline.json: シーズンが不明 '+e.id);if(e.day!=null&&(!Number.isInteger(e.day)||e.day<1))errors.push('timeline.json: dayは1以上の整数 '+e.id);if(!e.name||!e.type)errors.push('timeline.json: 名前・種別が未設定 '+e.id);}}
if(skills){unique(skills.skills,'id','skills.json');if(!skills.ranks||!(skills.maxLevel>0))errors.push('skills.json: ranks / maxLevelを確認');}
if(classes&&skills){const known=new Set(skills.skills?.map(s=>s.id)||[]);for(const [id,c]of Object.entries(classes)){if(!c.name||!(c.tier>=1))errors.push('classes.json: 職業名・次数を確認 '+id);for(const [group,ids]of c.groups||[]){if(!/^(Technique|Charm)\|/.test(group))errors.push('classes.json: グループ形式を確認 '+id);for(const skillId of ids)if(!known.has(skillId))errors.push('classes.json: 存在しないスキルID '+skillId);}const seen=new Set();let cursor=id;while(classes[cursor]){if(seen.has(cursor)){errors.push('classes.json: 前職に循環があります '+id);break;}seen.add(cursor);cursor=classes[cursor].pre;}}}
if(growth&&(!growth.levelMap||!growth.curves))errors.push('skill-growth.json: levelMap / curvesを確認');
if(shapes&&!Array.isArray(shapes))errors.push('skill-range-shapes.json: 配列が必要です');
if(options)unique(options.options,'id','equipment-options.json');if(sets)unique(sets,'id','equipment-sets.json');if(destiny){unique(destiny.tables,'id','destiny.json');for(const t of destiny.tables||[])if(!Array.isArray(t.headers)||!Array.isArray(t.rows))errors.push('destiny.json: 表のheaders / rowsを確認 '+t.id);}
const recurring=read('recurring-events.json');
if (recurring) {
  unique(recurring.events, 'id', 'recurring-events.json');
  if (Array.isArray(events)) unique([...events, ...recurring.events], 'id', '予定全体');
  const series = recurring.schedule?.series;
  if (!Array.isArray(series) || !series.length) errors.push('recurring-events.json: 開催設定が未記載');
  else {
    unique(series, 'group', '定期イベント分類');
    for (const group of series) {
      if (!group.name || !Array.isArray(group.slots) || !group.slots.length) {
        errors.push('recurring-events.json: 開催行が未記載 ' + group.group);
        continue;
      }
      if (!Number.isInteger(group.openingOffset) || group.openingOffset < 0
          || !Number.isInteger(group.intervalDays) || group.intervalDays < 1) {
        errors.push('recurring-events.json: 開設日起点を確認 ' + group.group);
      }
      const periods = new Set();
      for (const [period, season, offset, openAfter] of group.slots) {
        if (!Number.isInteger(period) || period < 1 || periods.has(period) || !config?.starts?.[season]
            || ![offset, openAfter].every(days => Number.isInteger(days) && days >= 0)) {
          errors.push('recurring-events.json: 開催行を確認 ' + group.group + '/' + period);
        }
        periods.add(period);
      }
    }
  }
}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('データ確認OK：予定 '+events.length+'件 / スキル '+skills.skills.length+'件 / セット '+sets.length+'件 / 運命探し '+destiny.tables.length+'表');
