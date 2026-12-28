const statuses = document.querySelector("#status");
const seriesList = document.querySelector("#series");
const filter = document.querySelector("#filters");
const gender = { 0: "男性", 1: "女性" };
const professions = {knight:"騎士",fighter:"剣闘士",sorcerer:"ソーサラー",sage:"賢者"};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const viewer = document.querySelector("#viewer");
const viewerImg = document.querySelector("#viewer-img");
const viewerTitle = document.querySelector("#viewer-title");
const viewerCaption = document.querySelector("#viewer-caption");
viewer.addEventListener("click", event => {
  if (event.target === viewer) viewer.close();
});
viewer.addEventListener("close", () => { viewerImg.removeAttribute("src"); });
function openViewer(image, name, info) {
  viewerImg.src = image;
  viewerImg.alt = name;
  viewerTitle.textContent = name;
  viewerCaption.textContent = info ?? "";
  if (!viewer.open) viewer.showModal();
}

function imageCard(image, name, info) {
  const figure = element("figure");
  if (image) {
    const link = element("a");
    link.href = image;
    const picture = element("img");
    picture.src = image;
    picture.alt = name;
    picture.loading = "lazy";
    link.append(picture);
    link.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      openViewer(image, name, info);
    });
    figure.append(link);
  } else {
    figure.append(element("div", "画像未取得", "missing"));
  }
  const caption = element("figcaption", name);
  if (info) caption.append(element("small", info));
  figure.append(caption);
  return figure;
}

async function main() {
  const files = ["catalogue.json?v=series-review-1", "looks.json?v=series-review-1",
    "equipped-looks.json?v=series-review-1", "part-samples.json?v=catalogue-20261228"];
  const responses = await Promise.all(files.map(file => fetch(file)));
  if (responses.some(response=>!response.ok)) throw new Error("一覧を読み込めませんでした。");
  const [catalogue,looks,equipped,partSamples] = await Promise.all(responses.map(response=>response.json()));
  const seriesX = await fetch("series-x.json?v=x-links-1")
    .then(response => response.ok ? response.json() : {}).catch(() => ({}));
  const paidKeys = await fetch("paid-series.json?v=paid-1")
    .then(response => response.ok ? response.json() : []).catch(() => []);
  const paidIds = new Set(catalogue.series.filter(series => paidKeys.includes(series.key))
    .flatMap(series => series.ids));
  const gachaIds = new Set(await fetch("gacha-items.json?v=gacha-1")
    .then(response => response.ok ? response.json() : []).catch(() => []));
  const bySource = catalogue.sourceGroups.map(section => ({
    ...section,
    groups: section.groups.map(group => ({ ...group, ids: group.ids.filter(id => !paidIds.has(id) && !gachaIds.has(id)) })),
  }));
  const hiddenTitles = ["【ダンジョン】","【闘技】"];
  const displaySource = bySource.filter(section => !hiddenTitles.includes(section.title));
  const classified = new Set(displaySource.flatMap(section=>section.groups.flatMap(group=>group.ids)));
  for (const id of gachaIds) if (catalogue.items[id]) classified.add(id);
  const gachaSection = {
    title: "【幻想ガチャ】",
    groups: [{ title: "", ids: [...gachaIds].filter(id => catalogue.items[id]) }],
  };
  const other = {
    title:"【幻想パック】",
    groups:[{
      title:"",
      ids:Object.values(catalogue.items).map(item=>item.id).filter(id=>!classified.has(id)),
    }],
  };
  const mergeTitles = ["【イベント】","【配布】"];
  const mergedGroups = [];
  for (const title of mergeTitles) {
    const section = displaySource.find(entry => entry.title === title);
    if (section) for (const group of section.groups) mergedGroups.push({ ...group, origin: title.replace(/[【】]/g, "") });
  }
  const titleCounts = {};
  for (const group of mergedGroups) titleCounts[group.title] = (titleCounts[group.title] ?? 0) + 1;
  for (const group of mergedGroups) {
    if (titleCounts[group.title] > 1) group.title = `${group.title}（${group.origin}）`;
    delete group.origin;
  }
  const eventSection = { title: "【イベント交換・配布】", groups: mergedGroups };
  const keptSections = displaySource.filter(section => !mergeTitles.includes(section.title));
  const sectionOrder = ["幻想パック","幻想ガチャ","イベント交換・配布","界域ショップ","コラボ"];
  const sectionRank = section => {
    const index = sectionOrder.indexOf(section.title.replace(/[【】]/g, ""));
    return index < 0 ? sectionOrder.length : index;
  };
  const sections = [...keptSections, eventSection, gachaSection, other].sort((a, b) => sectionRank(a) - sectionRank(b));
  const sourceFilter = document.querySelector("#source");
  for (const section of sections) sourceFilter.append(new Option(section.title,section.title));
  const allImages = Object.values(catalogue.items).filter(item =>
    item.image || Object.keys(partSamples[item.id]?.images ?? {}).length).length;
  const sampleDialog = document.querySelector("#part-sample");
  const sampleGallery = document.querySelector("#part-sample-gallery");
  sampleDialog.addEventListener("click", event => {
    if (event.target === sampleDialog) sampleDialog.close();
  });
  sampleDialog.addEventListener("close", () => sampleGallery.replaceChildren());
  const partsDialog = document.querySelector("#parts-dialog");
  const partsGallery = document.querySelector("#parts-gallery");
  const partsTitle = document.querySelector("#parts-title");
  partsDialog.addEventListener("click", event => {
    if (event.target === partsDialog) partsDialog.close();
  });
  partsDialog.addEventListener("close", () => partsGallery.replaceChildren());
  const mixer = document.querySelector("#mix");
  const mixStatus = document.querySelector("#mix-status");
  let initializeMix;
  let opening = 0;
  async function openMix(key = null) {
    const request = ++opening;
    if (!mixer.open) mixer.showModal();
    mixStatus.textContent = "着せ替え用の素材を読み込み中…";
    try {
      initializeMix ??= import("./mix-preview.js?v=preview-coverage-1").then(module=>module.createMixPreview(catalogue));
      const select = await initializeMix;
      if (mixer.open && request===opening) select({
        key,
        sex:document.querySelector("#sex").value,
        job:document.querySelector("#job").value,
      });
    } catch (error) {
      initializeMix = null;
      mixStatus.textContent = error.message;
    }
  }
  const outfitCard = (look, job) => {
    if (!look.job) {
      return imageCard(look.file, `${gender[look.sex]}の着用例`,
        look.singleItem ? "衣装のみ" : look.missing.length ? "一部のパーツはアイコンで掲載" : job ? "衣装のみ" : "");
    }
    const labels = [look.main,look.sub].filter(Boolean)
      .map(id=>catalogue.items[id]).map(item=>item.name ?? item.part);
    if (look.missingMain || look.missingSub) labels.push("一部の武器は描画素材未取得");
    if (look.baseClothing) labels.push("標準衣装");
    return imageCard(look.file,`${gender[look.sex]} · ${professions[look.job]}`,labels.join(" · "));
  };
  function render() {
    const term = document.querySelector("#search").value.trim().normalize("NFKC").toLowerCase();
    const job = document.querySelector("#job").value;
    const sex = document.querySelector("#sex").value;
    const selectedSource = sourceFilter.value;
    const result = document.createDocumentFragment();
    let seriesCount = 0;
    function renderSeries(series, cards, groupName = "") {
      const seriesMatches = [series.title,groupName].some(name=>name.normalize("NFKC").toLowerCase().includes(term));
      const containsOutfit = series.ids.some(id=>catalogue.items[id].part==="衣装");
      const parts = series.ids.map(id => catalogue.items[id]).filter(item =>
        (!sex || item.sexes.includes(Number(sex)))
        && (!job || (item.jobs.length ? item.jobs.includes(job) : item.part !== "部位未照合"))
        && (seriesMatches || [item.name, item.part, item.sourceName, item.dropMonster, String(item.id)].some(value =>
          value?.normalize("NFKC").toLowerCase().includes(term))));
      if (!parts.length) return;
      seriesCount += 1;
      const card = element("section", null, "series");
      const heading = element("header");
      heading.append(element("h2", series.title), element("span", `${parts.length}点`));
      if (seriesX[series.key]) {
        const xLink = element("a", "公式X");
        xLink.href = seriesX[series.key];
        xLink.target = "_blank";
        xLink.rel = "noopener";
        heading.append(xLink);
      }
      card.append(heading);
      const matchLook = look => (!sex || String(look.sex) === sex)
        && (!look.body || series.ids.includes(look.body))
        && (!containsOutfit || series.title === "シリーズ未照合" || look.body)
        && (seriesMatches || parts.some(item => look.items.includes(item.id)));
      const regular = (looks[series.key] ?? []).filter(matchLook);
      const withWeapons = job ? (equipped[series.key] ?? []).filter(look=>look.job===job && matchLook(look)) : [];
      const replacement = new Map(withWeapons.map(look=>[`${look.sex}/${look.body}`,look]));
      const lookItems = regular.map(look => {
        const key = `${look.sex}/${look.body}`;
        const equippedLook = replacement.get(key);
        replacement.delete(key);
        return equippedLook ?? look;
      });
      lookItems.push(...replacement.values());
      if (series.title !== "シリーズ未照合" || term) {
        const represented = new Set(lookItems.map(look=>`${look.sex}/${look.body}`));
        for (const item of parts.filter(item=>item.part==="衣装")) {
          for (const [sampleSex,file] of Object.entries(partSamples[item.id]?.samples ?? {})) {
            if ((!sex || sampleSex===sex) && !represented.has(`${sampleSex}/${item.id}`)) {
              lookItems.push({file,body:item.id,sex:Number(sampleSex),missing:[],singleItem:true});
            }
          }
        }
      }
      const lookGalleryShown = lookItems.length && (series.title !== "シリーズ未照合" || term);
      if (lookGalleryShown) {
        const gallery = element("div", null, "images");
        for (const look of lookItems) gallery.append(outfitCard(look,job));
        card.append(gallery);
      }
      const buildPartsGallery = () => {
        const gallery = element("div", null, "parts");
        for (const part of parts) {
          const record = partSamples[part.id];
          const recovered = sex ? record?.images[sex] : Object.values(record?.images ?? {})[0];
          const name = part.name ?? `${part.part} ${part.id}`;
          const figure = imageCard(part.image || recovered, name,
            [part.image ? "アイコン" : recovered ? "パーツ外観" : "", part.sexes.length === 1 ? gender[part.sexes[0]] : "",
              part.dropMonster]
              .filter(Boolean).join(" · "));
          if (part.exchange) {
            figure.querySelector("figcaption").append(element("small",
              `${part.exchange.currency} ${part.exchange.price.toLocaleString("ja-JP")}`));
          }
          figure.dataset.partId = part.id;
          const samples = Object.entries(record?.samples ?? {}).filter(([sampleSex]) => !sex || sampleSex === sex);
          const openPart = () => {
            document.querySelector("#part-sample-title").textContent = name;
            const cards = [imageCard(part.image || recovered, name,
              [part.image ? "アイコン" : recovered ? "パーツ外観" : "", part.sexes.length === 1 ? gender[part.sexes[0]] : "",
                part.dropMonster, part.exchange ? `${part.exchange.currency} ${part.exchange.price.toLocaleString("ja-JP")}` : ""]
                .filter(Boolean).join(" · "))];
            for (const [sampleSex, file] of samples) {
              cards.push(imageCard(part.part === "背飾り" ? file + "?v=back-fitting-1" : file,
                `${name} · ${gender[sampleSex]}の着用見本`, part.part === "背飾り" && part.image ? "パーツ画像を使った着用イメージ" : ""));
            }
            if (part.referenceImage) {
              cards.push(imageCard(part.referenceImage, name, "公式告知画像 · 着せ替え用の素材は未取得"));
            }
            sampleGallery.replaceChildren(...cards);
            sampleDialog.showModal();
          };
          if (samples.length) {
            const preview = element("button", "着用見本", "part-sample-button");
            preview.type = "button";
            preview.setAttribute("aria-label", `${name}の着用見本`);
            preview.addEventListener("click", openPart);
            figure.append(preview);
          } else if (part.referenceImage) {
            const preview = element("button","公式画像","part-sample-button");
            preview.type = "button";
            preview.addEventListener("click", openPart);
            figure.append(preview);
          }
          figure.addEventListener("click", event => {
            if (event.target.closest("button") || event.target.closest("a")) return;
            openPart();
          });
          gallery.append(figure);
        }
        return gallery;
      };
      if (!lookGalleryShown && parts.length) card.append(buildPartsGallery());
      const openParts = () => {
        partsTitle.textContent = `${series.title}の幻装パーツ`;
        partsGallery.replaceChildren(buildPartsGallery());
        if (!partsDialog.open) partsDialog.showModal();
      };
      const partsButton = element("button", "幻装パーツ");
      partsButton.type = "button";
      partsButton.addEventListener("click", openParts);
      card.append(partsButton);
      if (series.key && !series.displayOnly && series.title !== "シリーズ未照合") {
        const button = element("button","このシリーズで着せ替え");
        button.type = "button";
        button.addEventListener("click",()=>openMix(series.key));
        card.append(button);
      }
      cards.append(card);
    }
    const renderedSections = [];
    for (const section of sections) {
      if (selectedSource && section.title!==selectedSource) continue;
      const sectionNode = element("section", null, "source-section");
      sectionNode.id = "src-" + section.title.replace(/[【】・]/g, "");
      sectionNode.append(element("h2",section.title,"source-heading"));
      for (const group of section.groups) {
        const cards = element("div",null,"source-cards");
        const remaining = new Set(group.ids);
        for (const series of catalogue.series) {
          if (series.title === "シリーズ未照合" && section!==other) continue;
          const ids = series.ids.filter(id=>remaining.has(id));
          if (!ids.length) continue;
          ids.forEach(id=>remaining.delete(id));
          renderSeries({...series,ids},cards,group.title);
        }
        if (section!==other && remaining.size) {
          renderSeries({title:group.title,ids:[...remaining]},cards);
        }
        if (!cards.childElementCount) continue;
        if (group.title && (cards.childElementCount>1 || cards.querySelector("h2")?.textContent!==group.title)) {
          sectionNode.append(element("h3",group.title,"source-subheading"));
        }
        sectionNode.append(cards);
      }
      if (sectionNode.childElementCount===1) {
        if (section.groups.some(group=>group.ids.length) || term || sex || job) continue;
        sectionNode.append(element("p","入手できる幻装は未確認です。","source-empty"));
      }
      renderedSections.push(section.title);
      result.append(sectionNode);
    }
    if (!selectedSource && renderedSections.length > 1) {
      const nav = element("nav", null, "source-nav");
      for (const title of renderedSections) {
        const a = element("a", title);
        a.href = "#src-" + title.replace(/[【】・]/g, "");
        nav.append(a);
      }
      result.prepend(nav);
    }
    statuses.textContent = `幻装${Object.keys(catalogue.items).length.toLocaleString()}点中 ${allImages.toLocaleString()}点の画像を収録`;
    if (!seriesCount && !result.childElementCount) result.append(element("p", "条件に一致する幻装はありません。"));
    seriesList.replaceChildren(result);
  }
  filter.addEventListener("submit", event => event.preventDefault());
  filter.addEventListener("input", render);
  document.querySelector("#open-mix").addEventListener("click",()=>openMix());
  render();
}

main().catch(error => { statuses.textContent = error.message; });
