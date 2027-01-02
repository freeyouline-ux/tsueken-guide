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
  const scheduleLabel = event => event.provisional && (event.clientScheduled || Number(event.season.slice(1)) < 6) ? '仮' : '';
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
    return {starts, phaseStarts, phaseAt};
  }

  function buildEvents(timeline, recurring, {starts, phaseStarts, phaseAt}) {
    const scheduled = timeline.filter(event => !event.limited && (!event.fixedDate || event.fixedDate >= starts.S0)).map(event => {
      const season = event.fixedDate ? phaseAt(event.fixedDate) : event.season;
      const seasonDate = event.day ? add(starts[season], event.day - 1) : null;
      const date = event.fixedDate || (event.availableFrom && (!seasonDate || event.availableFrom > seasonDate) ? event.availableFrom : seasonDate);
      const day = date && (event.fixedDate || date !== seasonDate)
        ? Math.floor((stamp(date) - stamp(starts[season])) / MS) + 1 : event.day;
      return {...event, season, day, date};
    });
    const recurringEvents = [];
    for (const series of recurring.schedule.series) {
      for (const [period] of series.slots) {
        if (period === 3000) continue; // No server-opening offset for the one-off activity.
        const date = add(starts.S0, series.openingOffset + (period - 1) * series.intervalDays);
        const season = phaseAt(date);
        if (!seasonIsVisible(season)) continue;
        const day = Math.round((stamp(date) - stamp(starts[season])) / MS) + 1;
        const reward = series.type === '秘宝'
          ? treasureReward(recurring.definitions.treasureExchangeRules, series.rewardGroupByPeriod[period], season,
            (stamp(date) - stamp(phaseStarts[season])) / MS)
          : series.rewardByPeriod?.[period] || series.reward;
        recurringEvents.push({
          id: 2000000 + series.group * 10000 + period,
          name: series.name, type: series.type, period, season, day, date, reward,
          clientScheduled: true, provisional: true,
        });
      }
    }
    return [...scheduled, ...recurringEvents].filter(event => seasonIsVisible(event.season));
  }

  function treasureReward(rules, group, season, elapsedDays) {
    const seasonIndex = Number(season.slice(1));
    const seasonKey = seasonIndex === 0 ? 0 : seasonIndex + 3;
    return rules[group]?.find(rule => seasonKey > rule.seasonKey
      || (seasonKey === rule.seasonKey && elapsedDays >= rule.elapsedDays))?.reward;
  }

  const weeklyNames = {
    '虹彩の星霊': '幻獣-虹彩の星霊', '跋淵の砦': '羽の国-アビスフォート', '天穹の聖約': '羽の国II古代遺物ガチャ-天穹の聖約',
    '浄化の庭': '羽の国-浄化の庭', '秩序の神殿': '羽の国-秩序の神殿', '陽炎の尖塔': '羽の国-炎陽の尖塔', '君臨の巣窟': '羽の国-君臨の巣窟',
  };
  function weeklyName(event) {
    const {type, name, period} = event;
    if (type === '秘宝') return '秘宝大作戦-第' + period + '期';
    if (event.clientScheduled) return name + '-第' + period + '期';
    if (type === 'イベント' && period <= 32) {
      const rotation = name === 'フィネックの謎かけ' ? period - 1 : name === 'ビンゴ抽選会' ? period + 1 : period;
      return name + '-第' + Math.round(rotation / 3) + '期';
    }
    return weeklyNames[name] || name;
  }

  function eventReward(event, rewards) {
    return event.reward || (event.period && event.type === 'イベント' ? rewards[event.name] : '');
  }

  function weeklyInfo(event, rewards) {
    if (event.type === '秘宝') return '秘宝交換：' + (eventReward(event, rewards) || '未記載');
    if (event.type === 'イベント') {
      const reward = eventReward(event, rewards);
      return reward ? '報酬：' + reward : '';
    }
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
    serverSchedule, buildEvents, weeklyName, weeklySchedule, eventReward};
})();

if (typeof module === 'object' && module.exports) module.exports = guideTimeline;
