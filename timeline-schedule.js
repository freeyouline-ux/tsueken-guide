'use strict';

const guideTimeline = (() => {
  const MS = 86400000;
  const defaultServerId = '9002901';
  const stamp = date => Date.parse(date + 'T00:00:00Z');
  const add = (date, days) => new Date(stamp(date) + days * MS).toISOString().slice(0, 10);
  const monthDay = date => date.slice(5).replace('-', '/');
  const jstDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
  const labels = ['ノーマル', 'ハード', 'ナイトメア', 'ヘル', 'アビス'];
  const power = value => typeof value === 'number'
    ? (value >= 1e9 ? +(value / 1e9).toFixed(3) + 'B'
      : value >= 1e6 ? +(value / 1e6).toFixed(3) + 'M'
      : value >= 1e3 ? +(value / 1e3).toFixed(3) + 'K' : String(value))
    : value === 'X' ? '対象外' : value === '－' ? '制限なし' : value ?? '未記載';
  const seasonIsVisible = season => season !== 'S7';
  const scheduleLabel = event => event.provisional && Number(event.season.slice(1)) < 6 ? '仮' : '';
  const hasPowerRequirement = value => value != null && value !== 'X';

  function serverSchedule(config, server, referenceServer) {
    const {id, openDate, seasonStarts} = server;
    const starts = id === defaultServerId
      ? {...config.starts}
      : {S0: openDate, S1: openDate, S2: seasonStarts.S2, S3: seasonStarts.S3, S4: seasonStarts.S4, S5: seasonStarts.S5};
    if (id !== defaultServerId) {
      const reference = referenceServer.seasonStarts;
      const s6Interval = starts.S5 >= reference.S5
        ? (stamp(reference.S6) - stamp(reference.S5)) / MS
        : config.forecastSeasons.S6.earlierIntervalDays;
      starts.S6 = seasonStarts.S6 || add(starts.S5, s6Interval);
      const s7Interval = config.forecastSeasons.S7?.intervalDaysByServer?.[id]
        ?? (stamp(config.starts.S7) - stamp(config.starts.S6)) / MS;
      starts.S7 = seasonStarts.S7 || add(starts.S6, s7Interval);
    }
    const phaseStarts = {...starts, S1: id === defaultServerId ? add(starts.S1, 11) : seasonStarts.S1};
    const phaseAt = date => Object.keys(phaseStarts).filter(season => phaseStarts[season] <= date).at(-1) || 'S0';
    return {starts, phaseAt};
  }

  function buildEvents(timeline, recurring, {starts, phaseAt}) {
    const scheduled = timeline.filter(event => !event.limited && (!event.fixedDate || event.fixedDate >= starts.S0)).map(event => {
      const season = event.fixedDate ? phaseAt(event.fixedDate) : event.season;
      const seasonDate = event.day ? add(starts[season], event.day - 1) : null;
      const date = event.fixedDate || (event.availableFrom && (!seasonDate || event.availableFrom > seasonDate) ? event.availableFrom : seasonDate);
      const day = date && (event.fixedDate || date !== seasonDate)
        ? Math.floor((stamp(date) - stamp(starts[season])) / MS) + 1 : event.day;
      return {...event, season, day, date};
    });
    const {schedule, definitions, events} = recurring;
    const base = schedule.anchorDate || add(starts[schedule.anchorSeason], schedule.anchorDay - 1);
    const repeated = events.filter(event => !event.weekly).map(event => ({
      ...event, date: event.day ? add(starts[event.season], event.day - 1) : null,
    }));
    const {sequence, anchorPeriod} = definitions.cycle;
    for (let period = schedule.firstPeriod; period <= schedule.lastPeriod; period++) {
      const date = add(base, (period - schedule.firstPeriod) * schedule.intervalDays);
      const season = phaseAt(date);
      const day = Math.round((stamp(date) - stamp(starts[season])) / MS) + 1;
      const known = events.filter(event => event.weekly && event.period === period);
      const position = ((period - anchorPeriod) % sequence.length + sequence.length) % sequence.length;
      const treasure = known.find(event => event.type === '秘宝') ||
        {name: definitions.treasure.name + ' 第' + period + '期', type: '秘宝', period, reward: '未設定', provisional: true};
      const cycle = known.find(event => event.type === 'イベント') ||
        {name: sequence[position], type: 'イベント', period, provisional: true};
      repeated.push({...treasure, date, season, day}, {...cycle, date, season, day});
    }
    const recurringEvents = repeated.map(event => ({...event, id: 2000000 + event.period * 2 + Number(event.type === 'イベント')}));
    return [...scheduled, ...recurringEvents].filter(event => seasonIsVisible(event.season));
  }

  const weeklyNames = {
    '虹彩の星霊': '幻獣-虹彩の星霊', '跋淵の砦': '羽の国-アビスフォート', '天穹の聖約': '羽の国II古代遺物ガチャ-天穹の聖約',
    '浄化の庭': '羽の国-浄化の庭', '秩序の神殿': '羽の国-秩序の神殿', '陽炎の尖塔': '羽の国-炎陽の尖塔', '君臨の巣窟': '羽の国-君臨の巣窟',
  };
  function weeklyName(event) {
    const {type, name, period} = event;
    if (type === '秘宝') return '秘宝大作戦-第' + period + '期';
    if (type === 'イベント' && period <= 32) {
      const rotation = name === 'フィネックの謎かけ' ? period - 1 : name === 'ビンゴ抽選会' ? period + 1 : period;
      return name + '-第' + Math.round(rotation / 3) + '期';
    }
    return weeklyNames[name] || name;
  }

  function weeklyInfo(event, rewards) {
    if (event.type === '秘宝') return '秘宝：' + (event.reward || '未記載');
    if (event.type === 'イベント') return rewards[event.name] ? '報酬：' + rewards[event.name] : '';
    if (event.type === 'ダンジョン' && event.power) {
      return '戦力条件：' + event.power.flatMap((value, index) =>
        hasPowerRequirement(value) ? [labels[index] + ' ' + power(value)] : []).join('／');
    }
    return '';
  }

  function weeklySchedule(events, date, rewards) {
    const weekday = new Date(stamp(date)).getUTCDay();
    const monday = add(date, -((weekday + 6) % 7));
    return ['今週', '来週'].map((label, index) => {
      const first = add(monday, index * 7), last = add(first, 6);
      const items = events.filter(event => event.date && event.date >= first && event.date <= last && event.type !== '転職・解放')
        .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
        .map(event => ({
          title: monthDay(event.date) + ' ' + weeklyName(event) + (scheduleLabel(event) ? '（仮）' : ''),
          info: weeklyInfo(event, rewards),
        }));
      return {title: label + '（' + monthDay(first) + '〜' + monthDay(last) + '）', items};
    });
  }

  return {MS, defaultServerId, stamp, add, jstDate, labels, power, seasonIsVisible, scheduleLabel, hasPowerRequirement,
    serverSchedule, buildEvents, weeklyName, weeklySchedule};
})();

if (typeof module === 'object' && module.exports) module.exports = guideTimeline;
