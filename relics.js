'use strict';

const loadRelicCatalogue = (() => {
  const select = id => document.getElementById('relic-' + id);
  const category = select('category');
  const country = select('country');
  const display = select('display');
  const rarity = select('rarity');
  const element = select('element');
  const query = select('query');
  const status = select('count');
  const body = select('body');
  let catalogue;
  let loading = false;


  const dialog = select('detail');
  const title = select('detail-title');
  const content = select('detail-content');
  const info = select('detail-status');
  let detailsRequest;
  let currentItem;

  function detailSection(heading, lines, renderLine) {
    if (!lines?.length) return;
    const section = document.createElement('section');
    const label = document.createElement('h4');
    label.textContent = heading;
    const list = document.createElement('ul');
    for (const line of lines) {
      const item = document.createElement('li');
      if (renderLine) renderLine(item, line);
      else item.textContent = line;
      list.append(item);
    }
    section.append(label, list);
    content.append(section);
  }

  function loadDetails() {
    if (!detailsRequest) {
      detailsRequest = fetch('data/relic-details.json', { cache: 'no-store' })
        .then(response => {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .catch(error => {
          detailsRequest = undefined;
          throw error;
        });
    }
    return detailsRequest;
  }

  function relicIcon(id, lazy = true) {
    const icon = document.createElement('img');
    icon.className = 'game-icon';
    icon.alt = '';
    icon.width = 40;
    icon.height = 40;
    icon.loading = lazy ? 'lazy' : 'eager';
    icon.decoding = 'async';
    icon.src = 'assets/relics/' + encodeURIComponent(id) + '.webp';
    return icon;
  }

  async function openDetail(item) {
    currentItem = item;
    title.replaceChildren(relicIcon(item.id, false), item.name);
    content.replaceChildren();
    detailSection('基本情報', [
      item.categoryName + ' ／ ' + item.rarity + ' ／ ' + item.element,
      '主効果：' + item.effect + (item.effectProvisional ? ' ※参考訳' : ''),
      ...(item.set ? ['セット：' + item.set] : []),
      ...(item.collaboration ? ['コラボ：' + item.collaboration] : []),
    ]);
    info.textContent = '詳細を読み込んでいます…';
    if (!dialog.open) {
      dialog.showModal();
    } else {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
    try {
      const data = await loadDetails();
      if (!dialog.open || currentItem !== item) return;
      const detail = data.relics[item.id];
      if (!detail) {
        info.textContent = '詳細情報は未掲載です。';
      } else {
        const hasInitialValues = detail.levelOneUnstarred || (detail.fromSupplement && detail.effects?.length && !detail.effectsAreCandidates && item.id !== '61419');
        info.textContent = hasInitialValues ? '効果の数値はレベル1・★0です。' : '';
        detailSection('効果と数値', detail.effectUnidentified ? ['効果未特定'] : detail.effects);
        detailSection('セット効果', detail.setEffects);
        detailSection('セットの遺物', detail.memberIds, (line, id) => {
          const member = catalogue.byId.get(id);
          if (member === item) {
            line.classList.add('game-icon-label');
            line.append(relicIcon(member.id), member.name + '（表示中）');
            return;
          }
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'relic-detail-trigger';
          button.classList.add('game-icon-label');
          button.append(relicIcon(member.id), member.name);
          button.addEventListener('click', () => openDetail(member));
          line.append(button);
        });
        const sources = detail.sources || [];
        const methods = [];
        if (sources.some(source => /国別ガチャ|時空ガチャ|^イグニス[·・]/.test(source))) {
          const category = item.category === 'other' ? '' : item.categoryName.replace('の国', '');
          methods.push(category ? '国別ガチャ（' + category + '）' : '国別ガチャ');
        }
        if (sources.includes('属性ガチャ')) methods.push('属性ガチャ');
        const selectionBoxes = sources.flatMap(source => {
          const name = source.match(/^(【(?:UR|SSR)】選択式古代遺物箱.*?)から選択/)?.[1];
          return name ? [name] : [];
        });
        const boxGroups = [
          name => name.includes('（') && !name.endsWith('属性）'),
          name => !name.includes('（'),
          name => name.endsWith('属性）'),
        ];
        for (const matches of boxGroups) {
          methods.push(...new Set(selectionBoxes.filter(matches).map(name => name + 'から選択')));
        }
        if (sources.some(source => /運命探し|運命の実/.test(source))) {
          const digits = '〇一二三四五六七八九';
          const areas = item.acquisitionAreas.map(area => area.replace(/([一二三四五六七八九]?)(十?)([一二三四五六七八九]?)$/, (suffix, tens, ten, ones) => {
            if (!suffix) return suffix;
            if (ten) return String((tens ? digits.indexOf(tens) : 1) * 10 + digits.indexOf(ones || '〇'));
            return String(digits.indexOf(tens || ones));
          }));
          methods.push(...(areas.length ? new Set(areas) : ['運命の実']));
        }
        if (detail.eventSources?.length) {
          methods.push(...new Set(detail.eventSources));
        }
        if (sources.some(source => source.startsWith('秘宝大作戦'))) {
          methods.push('秘宝大作戦');
        } else if (!detail.eventSources?.length && sources.some(source => source.includes('イベント'))) {
          methods.push('イベント');
        }
        if (!methods.length && sources.includes('入手方法未確認')) methods.push('入手方法未確認');
        detailSection('入手方法', methods);
      }
      if (!detail?.setEffects?.length) detailSection('セット効果', detail?.purr?.bonuses);
    } catch (error) {
      if (dialog.open && currentItem === item) {
        info.textContent = '詳細データを読み込めませんでした。詳細を閉じてから、もう一度開いてください。';
      }
      console.error(error);
    }
  }


  const ownershipFilter = select('ownership');
  const bulkSelection = select('bulk-selection');
  let visibleIds = [];
  let bulkIds = null;
  const storageKey = 'hanataba.relic-ownership.v1';
  const owned = new Set();
  const countryNames = new Map([
    ['mori', '森の国'], ['yama', '山の国'], ['ze', '水の国'], ['long', '龍の国'],
    ['yu', '羽の国'], ['ha', 'ハーパディ'], ['ignis', 'イグニス'], ['eporsi', 'エポルシ'], ['other', 'その他'],
  ]);
  const countsFormat = new Intl.NumberFormat('ja-JP');
  const percentFormat = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 });
  let view = 'list';

  function reportStorageError(message) {
    const feedback = select('save-status');
    feedback.textContent = message;
    feedback.hidden = false;
  }

  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(stored)) throw new Error('Invalid ownership data');
    for (const id of stored) if (typeof id === 'string') owned.add(id);
  } catch (error) {
    reportStorageError('保存済みの所持記録を読み込めませんでした。');
  }

  function countryOf(item) {
    return countryNames.get(item.category.split('-')[0]) || countryNames.get('other');
  }

  function progressText(ownedCount, total) {
    return countsFormat.format(ownedCount) + ' / ' + countsFormat.format(total) + ' 件（'
      + percentFormat.format(total ? ownedCount / total : 0) + '）';
  }

  function saveOwnership() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...owned]));
      select('save-status').hidden = true;
    } catch (error) {
      reportStorageError('このブラウザーに記録を保存できませんでした。再読み込みすると失われる場合があります。');
    }
  }

  function renderFiltered() {
    bulkIds = null;
    render();
  }

  bulkSelection.addEventListener('click', () => {
    if (bulkIds) {
      for (const id of bulkIds) owned.delete(id);
      bulkIds = null;
    } else {
      if (!visibleIds.length) return;
      bulkIds = visibleIds;
      for (const id of bulkIds) owned.add(id);
    }
    saveOwnership();
    render();
  });

  function applyCountryFilter() {
    if (country.value && category.value && countryOf({ category: category.value }) !== country.value) {
      category.value = '';
    }
    renderFiltered();
  }

  const setProgress = select('set-progress');
  let setGroups;
  let loadingSetGroups=false;
  async function renderSetProgress() {
    if (!catalogue || !setProgress.open || loadingSetGroups) return;
    const results=select('set-progress-results');
    if (!setGroups) {
      loadingSetGroups=true;
      results.textContent='セット構成を読み込んでいます…';
      try {
        const {relics}=await loadDetails();
        const groups=new Map();
        for (const item of catalogue.entries) {
          const ids=[...new Set(relics[item.id]?.memberIds||[])].sort();
          if (ids.length<2 || !ids.includes(item.id) || !ids.every(id=>catalogue.byId.has(id))) continue;
          const key=ids.join(',');
          if (!groups.has(key)) groups.set(key,{name:item.set||item.name,members:ids.map(id=>catalogue.byId.get(id))});
        }
        setGroups=[...groups.values()];
      } catch {
        const retry=document.createElement('button');
        retry.type='button';
        retry.textContent='セット構成を再読み込み';
        retry.addEventListener('click',renderSetProgress);
        results.replaceChildren(retry);
        return;
      } finally {
        loadingSetGroups=false;
      }
    }
    const groups=setGroups.map(group=>({...group,missing:group.members.filter(item=>!owned.has(item.id))}))
      .filter(group=>group.missing.length>0 && group.missing.length<group.members.length)
      .sort((a,b)=>a.missing.length-b.missing.length || a.name.localeCompare(b.name,'ja'));
    if (!groups.length) {
      results.textContent='所持済みの遺物を含む未完成セットはありません。';
      return;
    }
    const rows=document.createDocumentFragment();
    for (const group of groups) {
      const entry=document.createElement('section');
      const title=document.createElement('h4');
      title.textContent=group.name+' · あと'+group.missing.length+'個（'+(group.members.length-group.missing.length)+' / '+group.members.length+'）';
      const list=document.createElement('ul');
      for (const item of group.missing) {
        const line=document.createElement('li');
        const button=document.createElement('button');
        button.type='button';
        button.className='game-icon-label relic-detail-trigger';
        button.setAttribute('aria-haspopup','dialog');
        button.append(relicIcon(item.id),item.name);
        button.addEventListener('click',()=>openDetail(item));
        line.append(button);
        list.append(line);
      }
      entry.append(title,list);
      rows.append(entry);
    }
    results.replaceChildren(rows);
  }
  setProgress.addEventListener('toggle',renderSetProgress);

  function renderProgress() {
    if (!catalogue || view !== 'checker') return;
    const counts = new Map([...catalogue.categories].map(([key, name]) => [key, { name, total: 0, owned: 0 }]));
    let ownedCount = 0;
    for (const item of catalogue.entries) {
      const group = counts.get(item.category);
      group.total++;
      if (owned.has(item.id)) {
        group.owned++;
        ownedCount++;
      }
    }

    const total = catalogue.entries.length;
    select('overall').textContent = '全体 ' + progressText(ownedCount, total);
    const categoryList = select('category-progress');
    const focusedCategory = categoryList.contains(document.activeElement) ? document.activeElement.dataset.category : '';
    let restoreFocus;
    const rows = document.createDocumentFragment();
    for (const [key, { name, total, owned }] of counts) {
      if (!total) continue;
      const row = document.createElement('li');
      const heading = document.createElement('button');
      heading.type = 'button';
      heading.className = 'relic-category-filter';
      heading.dataset.category = key;
      heading.textContent = name;
      heading.setAttribute('aria-pressed', String(category.value === key));
      if (focusedCategory === key) restoreFocus = heading;
      heading.addEventListener('click', () => {
        category.value = category.value === key ? '' : key;
        if (category.value && country.value && countryOf({ category: key }) !== country.value) country.value = '';
        renderFiltered();
      });
      const progress = document.createElement('progress');
      progress.max = total;
      progress.value = owned;
      progress.setAttribute('aria-label', name + 'の獲得率');
      row.append(heading, progressText(owned, total), progress);
      rows.append(row);
    }
    categoryList.replaceChildren(rows);
    restoreFocus?.focus({ preventScroll: true });
    renderSetProgress();
  }

  function updateOwnershipCard(card, id) {
    const checked = owned.has(id);
    card.setAttribute('aria-pressed', String(checked));
    card.querySelector('.relic-card-state').textContent = checked ? '✓ 所持' : '未所持';
  }

  function createRelicCard(item) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'relic-check-card';
    card.dataset.rarity = item.rarity;
    const name = document.createElement('strong');
    name.textContent = item.name;
    const detail = document.createElement('small');
    detail.textContent = item.categoryName + ' · ' + item.rarity;
    card.setAttribute('aria-label', item.name);
    card.append(relicIcon(item.id), name, detail);

    if (view === 'list') {
      card.setAttribute('aria-haspopup', 'dialog');
      card.addEventListener('click', () => openDetail(item));
      return card;
    }

    card.dataset.ownershipId = item.id;
    const state = document.createElement('small');
    state.className = 'relic-card-state';
    state.setAttribute('aria-hidden', 'true');
    card.append(state);
    updateOwnershipCard(card, item.id);
    card.addEventListener('click', () => {
      if (owned.has(item.id)) owned.delete(item.id);
      else owned.add(item.id);
      saveOwnership();
      if (ownershipFilter.value) {
        render();
        ownershipFilter.focus({ preventScroll: true });
      } else {
        const linked = select('check-grid').querySelectorAll('[data-ownership-id="' + CSS.escape(item.id) + '"]');
        for (const related of linked) updateOwnershipCard(related, item.id);
        renderProgress();
      }
    });
    return card;
  }

  const rarityOrder = ['UR', 'SSR', 'SR', 'R'];

  function rarityRank(value) {
    const index = rarityOrder.indexOf(value);
    return index < 0 ? rarityOrder.length : index;
  }

  const areaOrder = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];

  function areaRank(name) {
    const countries = [...countryNames.values()];
    const index = countries.findIndex(country => name.startsWith(country));
    if (index < 0) return Infinity;
    const number = areaOrder.indexOf(name.slice(countries[index].length));
    return index * areaOrder.length + (number < 0 ? areaOrder.length - 1 : number);
  }

  function renderCards(matches) {
    const groupedBy = display.value;
    const container = select('check-grid');
    const groups = new Map();
    for (const item of matches) {
      let labels = [item.rarity];
      if (groupedBy === 'set') labels = [item.set || ''];
      if (groupedBy === 'area') labels = item.acquisitionAreas.length ? item.acquisitionAreas : [''];
      for (const label of labels) {
        const key = groupedBy === 'set' ? (item.setId || label) : label;
        if (!groups.has(key)) groups.set(key, { label, items: [] });
        groups.get(key).items.push(item);
      }
    }
    const sorted = [...groups.values()].sort(({ label: a }, { label: b }) => {
      if (!groupedBy) return rarityRank(a) - rarityRank(b);
      if (!a || !b) return Number(!a) - Number(!b);
      if (groupedBy === 'area') {
        const order = areaRank(a) - areaRank(b);
        if (order) return order;
      }
      return a.localeCompare(b, 'ja');
    });
    const result = document.createDocumentFragment();
    for (const { label, items } of sorted) {
      const section = document.createElement('section');
      section.className = 'relic-card-group';
      const title = document.createElement('h3');
      title.className = 'relic-group-title';
      title.textContent = label || (groupedBy === 'set' ? 'セットなし' : 'エリアの記載なし');
      const grid = document.createElement('div');
      grid.className = 'relic-check-grid';
      if (groupedBy === 'area' && label) {
        items.sort((a, b) => rarityRank(a.rarity) - rarityRank(b.rarity));
      }
      for (const item of items) grid.append(createRelicCard(item));
      section.append(title, grid);
      result.append(section);
    }
    container.replaceChildren(result);
  }

  document.querySelectorAll('[data-relic-view]').forEach(button => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.relicView;
      if (view !== nextView) bulkIds = null;
      view = nextView;
      const checking = view === 'checker';
      select('progress-panel').hidden = !checking;
      select('ownership-label').hidden = !checking;
      bulkSelection.hidden = !checking;
      select('materials').hidden = checking;
      document.querySelectorAll('[data-relic-view]').forEach(tab => {
        const active = tab === button;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', String(active));
      });
      render();
    });
  });
  ownershipFilter.addEventListener('change', renderFiltered);

  function addOptions(control, options) {
    for (const [key, name] of options) control.add(new Option(name, key));
  }

  function normalize(value) {
    return String(value).normalize('NFKC').toLowerCase();
  }

  function render() {
    if (!catalogue) return;
    const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
    const matches = catalogue.entries.filter(item =>
      (!country.value || country.value === countryOf(item)) &&
      (!category.value || category.value === item.category) &&
      (!rarity.value || rarity.value === item.rarity) &&
      (!element.value || element.value === item.element) &&
      (view !== 'checker' || !ownershipFilter.value || owned.has(item.id) === (ownershipFilter.value === 'owned')) &&
      terms.every(term => item.search.includes(term))
    );
    status.textContent = matches.length
      ? matches.length.toLocaleString('ja-JP') + ' / ' + catalogue.entries.length.toLocaleString('ja-JP') + ' 件'
      : '条件に一致する古代遺物はありません。';
    if (view === 'checker') {
      visibleIds = matches.map(item => item.id);
      bulkSelection.disabled = !bulkIds && !visibleIds.length;
      bulkSelection.textContent = bulkIds ? '一括選択を解除' : '表示中をすべて選択';
    }
    const showCards = view === 'checker' || Boolean(display.value);
    const cardGrid = select('check-grid');
    cardGrid.hidden = !showCards;
    select('table-wrap').hidden = showCards;
    cardGrid.classList.toggle('relic-grouped-cards', showCards);
    renderProgress();
    if (showCards) {
      if (body.childElementCount) body.replaceChildren();
      renderCards(matches);
      return;
    }
    if (cardGrid.childElementCount) cardGrid.replaceChildren();
    const rows = document.createDocumentFragment();
    let currentRarity;
    const columns = select('table-wrap').querySelector('thead tr').cells.length;
    const ordered = matches.sort((a, b) => rarityRank(a.rarity) - rarityRank(b.rarity));
    for (const item of ordered) {
      if (item.rarity !== currentRarity) {
        currentRarity = item.rarity;
        const divider = document.createElement('tr');
        divider.className = 'relic-rarity-divider';
        const heading = document.createElement('th');
        heading.colSpan = columns;
        heading.textContent = currentRarity;
        divider.append(heading);
        rows.append(divider);
      }
      const row = document.createElement('tr');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'relic-detail-trigger';
      button.setAttribute('aria-haspopup', 'dialog');
      button.classList.add('game-icon-label');
      button.append(relicIcon(item.id), item.name);
      button.addEventListener('click', () => openDetail(item));
      row.insertCell().append(button);
      for (const value of [item.categoryName, item.rarity, item.element, item.effect + (item.effectProvisional ? ' ※' : ''), item.set || '—']) {
        row.insertCell().textContent = value;
      }
      rows.append(row);
    }
    body.replaceChildren(rows);
  }

  country.addEventListener('change', applyCountryFilter);
  for (const control of [category, rarity, element]) control.addEventListener('change', renderFiltered);
  display.addEventListener('change', render);
  query.addEventListener('input', renderFiltered);

  async function loadCosts() {
    const status = select('cost-status');
    status.textContent = '必要素材を読み込んでいます…';
    try {
      const response = await fetch('data/relic-costs.json');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const { rows } = await response.json();
      const fragment = document.createDocumentFragment();
      for (const { stage, materials } of rows) {
        const row = document.createElement('tr');
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = stage;
        row.append(heading);
        for (const material of materials) row.insertCell().textContent = material;
        fragment.append(row);
      }
      select('cost-body').replaceChildren(fragment);
      status.textContent = '';
    } catch (error) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '再読み込み';
      retry.addEventListener('click', loadCosts);
      status.replaceChildren('必要素材の読み込みに失敗しました。 ', retry);
      console.error(error);
    }
  }

  return async function load() {
    if (catalogue || loading) return;
    loading = true;
    if (!select('cost-body').rows.length && !select('cost-status').hasChildNodes()) loadCosts();
    status.textContent = '古代遺物を読み込んでいます…';
    try {
      const response = await fetch('data/relic-catalogue.json');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      const categories = new Map(data.categories.map(item => [item.key, item.name]));
      const entries = data.entries.map(item => ({
        ...item,
        categoryName: categories.get(item.category),
        acquisitionAreas: item.acquisitionAreas || [],
        search: normalize([item.id, item.name, item.sourceName, item.effect, item.set, item.collaboration].join(' ')),
      }));
      addOptions(category, categories);
      addOptions(country, [...countryNames.values()].map(name => [name, name]));
      for (const [control, values] of [[rarity, entries.map(item => item.rarity)], [element, entries.map(item => item.element)]]) {
        addOptions(control, [...new Set(values)].sort().map(value => [value, value]));
      }
      catalogue = { categories, entries, byId: new Map(entries.map(item => [item.id, item])) };
      render();
    } catch (error) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '再読み込み';
      retry.addEventListener('click', load);
      status.replaceChildren('古代遺物一覧の読み込みに失敗しました。 ', retry);
      console.error(error);
    } finally {
      loading = false;
    }
  };
})();
