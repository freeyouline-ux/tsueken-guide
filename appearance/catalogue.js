const statuses = document.querySelector("#status");
const seriesList = document.querySelector("#series");
const filter = document.querySelector("#filters");
const gender = { 0: "男性", 1: "女性" };
const professions = {knight:"騎士",fighter:"剣闘士",sorcerer:"ソーサラー",sage:"賢者"};
const weaponParts = new Set(["剣","杖","盾","バトルグローブ","法書","魔導水晶"]);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function imageCard(image, name, info) {
  const figure = element("figure");
  if (image) {
    if (image.startsWith("part-samples/") || image.startsWith("looks/")) {
      const url = new URL(image,document.baseURI);
      url.searchParams.set("v","series-headwear-1");
      image = url.href;
    }
    const link = element("a");
    link.href = image;
    const picture = element("img");
    picture.src = image;
    picture.alt = name;
    picture.loading = "lazy";
    link.append(picture);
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
  const files = ["catalogue.json?v=duck-headwear-1", "looks.json?v=duck-headwear-1",
    "equipped-looks.json?v=duck-headwear-1", "part-samples.json?v=duck-headwear-1"];
  const responses = await Promise.all(files.map(file => fetch(file)));
  if (responses.some(response=>!response.ok)) throw new Error("一覧を読み込めませんでした。");
  const [catalogue,looks,equipped,partSamples] = await Promise.all(responses.map(response=>response.json()));
  const seriesX = await fetch("series-x.json?v=x-links-1")
    .then(response => response.ok ? response.json() : {}).catch(() => ({}));
  const visibleItems = Object.values(catalogue.items).filter(item=>!item.hideFromCatalogue);
  const bySource = catalogue.sourceGroups.filter(section=>!['【ダンジョン】','【闘技】'].includes(section.title));
  const classified = new Set(catalogue.sourceGroups.flatMap(section=>section.groups.flatMap(group=>group.ids)));
  const other = {
    title:"ガチャ",
    groups:[{
      title:"",
      ids:visibleItems.map(item=>item.id).filter(id=>!classified.has(id)),
    }],
  };
  const sectionOrder = ["ガチャ","イベント","界域ショップ","コラボ","配布"];
  const sectionRank = section => {
    const index = sectionOrder.indexOf(section.title.replace(/[【】]/g, ""));
    return index < 0 ? sectionOrder.length : index;
  };
  const sections = [...bySource, other].sort((a, b) => sectionRank(a) - sectionRank(b));
  const sourceFilter = document.querySelector("#source");
  for (const section of sections) sourceFilter.append(new Option(section.title,section.title));
  const allImages = visibleItems.filter(item =>
    item.image || Object.keys(partSamples[item.id]?.images ?? {}).length).length;
  const sampleDialog = document.querySelector("#part-sample");
  const sampleGallery = document.querySelector("#part-sample-gallery");
  sampleDialog.addEventListener("click", event => {
    if (event.target === sampleDialog) sampleDialog.close();
  });
  sampleDialog.addEventListener("close", () => sampleGallery.replaceChildren());
  const mixer = document.querySelector("#mix");
  const mixStatus = document.querySelector("#mix-status");
  let initializeMix;
  let opening = 0;
  async function openMix(ids = null) {
    const request = ++opening;
    if (!mixer.open) mixer.showModal();
    mixStatus.textContent = "着せ替え用の素材を読み込み中…";
    try {
      initializeMix ??= import("./mix-preview.js?v=duck-headwear-1").then(module=>module.createMixPreview(catalogue,partSamples));
      const select = await initializeMix;
      if (mixer.open && request===opening) select({
        ids,
        sex:document.querySelector("#sex").value,
        job:document.querySelector("#job").value,
      });
    } catch (error) {
      initializeMix = null;
      mixStatus.textContent = error.message;
    }
  }
  const outfitCard = (look, job) => {
    const clothing = catalogue.items[look.body]?.name;
    if (!look.job) {
      const fitted = partSamples[look.body]?.fittedHeads?.[look.sex];
      const note = fitted ? "頭装備付き"
        : look.singleItem || (job && look.items?.length === 1) ? "衣装のみ"
        : look.missing.length ? "一部のパーツはアイコンで掲載" : "";
      return imageCard(look.file, `${gender[look.sex]}の着用例`, [clothing,note].filter(Boolean).join(" · "));
    }
    const labels = [clothing,...[look.main,look.sub].filter(Boolean)
      .map(id=>catalogue.items[id]).map(item=>item.name ?? item.part)].filter(Boolean);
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
      const seriesMatches = [series.title,groupName]
        .some(name=>name.normalize("NFKC").toLowerCase().includes(term));
      const containsOutfit = series.ids.some(id=>catalogue.items[id].part==="衣装");
      const parts = series.ids.map(id => catalogue.items[id]).filter(item =>
        (!sex || item.sexes.includes(Number(sex)))
        && (!job || (item.jobs.length ? item.jobs.includes(job) : item.part !== "部位未照合"))
        && (seriesMatches || [item.name, item.part, item.sourceName, item.dropMonster, String(item.id), ...(item.distribution ?? []), ...(item.acquisition ?? [])].some(value =>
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
      if (lookItems.length && (series.title !== "シリーズ未照合" || term)) {
        const gallery = element("div", null, "images");
        for (const look of lookItems) gallery.append(outfitCard(look,job));
        card.append(gallery);
      }
      const detail = element("details");
      detail.append(element("summary", "幻装パーツ"));
      const addParts = () => {
        if (detail.childElementCount > 1) return;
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
            const {pack,currency,price,vip} = part.exchange;
            const points = price.toLocaleString("ja-JP");
            const amount = pack ? `${pack} ${points}${currency}` : `${currency} ${points}`;
            figure.querySelector("figcaption").append(element("small",amount));
            if (vip) figure.querySelector("figcaption").append(element("small","VIP冒険者限定"));
          }
          const acquisition = part.acquisition ?? [];
          const distribution = (part.distribution ?? []).filter(label=>!acquisition.some(route=>route.includes(label)));
          for (const label of [...acquisition,...distribution]) {
            figure.querySelector("figcaption").append(element("small",label));
          }
          figure.dataset.partId = part.id;
          const samples = Object.entries(record?.samples ?? {}).filter(([sampleSex]) => !sex || sampleSex === sex);
          if (samples.length) {
            const preview = element("button", "着用見本", "part-sample-button");
            preview.type = "button";
            preview.setAttribute("aria-label", `${name}の着用見本`);
            preview.addEventListener("click", () => {
              document.querySelector("#part-sample-title").textContent = name;
              sampleGallery.replaceChildren(...samples.map(([sampleSex, file]) =>
                imageCard(part.part === "背飾り" ? file + "?v=back-fitting-1" : file,
                  gender[sampleSex], part.part === "背飾り" && part.image ? "パーツ画像を使った着用イメージ" : "")));
              sampleDialog.showModal();
            });
            figure.append(preview);
          } else if (part.referenceImage) {
            const preview = element("button","公式画像","part-sample-button");
            preview.type = "button";
            preview.addEventListener("click",()=>{
              document.querySelector("#part-sample-title").textContent = name;
              sampleGallery.replaceChildren(imageCard(part.referenceImage,name,"公式告知画像 · 着せ替え用の素材は未取得"));
              sampleDialog.showModal();
            });
            figure.append(preview);
          }
          gallery.append(figure);
        }
        detail.append(gallery);
      };
      if (term || ((selectedSource || job || !lookItems.length) && series.title !== "シリーズ未照合" && parts.length <= 40)) {
        detail.open = true;
        addParts();
      } else {
        detail.addEventListener("toggle", () => { if (detail.open) addParts(); });
      }
      card.append(detail);
      if (series.title !== "シリーズ未照合") {
        const button = element("button","このシリーズで着せ替え");
        button.type = "button";
        button.addEventListener("click",()=>openMix(series.ids));
        card.append(button);
      }
      cards.append(card);
    }
    for (const section of sections) {
      if (selectedSource && section.title!==selectedSource) continue;
      const sectionNode = element("section", null, "source-section");
      sectionNode.append(element("h2",section.title,"source-heading"));
      for (const group of section.groups) {
        const cards = element("div",null,"source-cards");
        const remaining = new Set(group.ids);
        const members = [];
        for (const series of catalogue.series) {
          if (series.title === "シリーズ未照合" && section!==other) continue;
          const ids = series.ids.filter(id=>remaining.has(id));
          if (!ids.length) continue;
          ids.forEach(id=>remaining.delete(id));
          members.push({...series,ids});
        }
        if (section!==other && remaining.size) {
          members.push({title:group.title,ids:[...remaining]});
        }
        if (section.title==="【イベント】" && members.length===2) {
          const outfit = members.find(member=>member.ids.some(id=>catalogue.items[id].part==="衣装"));
          const weapons = members.find(member=>member.ids.every(id=>weaponParts.has(catalogue.items[id].part)));
          if (outfit && weapons) {
            members.splice(0, members.length, {
              ...outfit,
              title:`${outfit.title} / ${weapons.title}`,
              ids:[...outfit.ids,...weapons.ids],
            });
          }
        }
        for (const member of members) renderSeries(member,cards,group.title);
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
      result.append(sectionNode);
    }
    statuses.textContent = `幻装${visibleItems.length.toLocaleString()}点中 ${allImages.toLocaleString()}点の画像を収録`;
    if (!seriesCount && !result.childElementCount) result.append(element("p", "条件に一致する幻装はありません。"));
    seriesList.replaceChildren(result);
  }
  filter.addEventListener("submit", event => event.preventDefault());
  filter.addEventListener("input", render);
  document.querySelector("#open-mix").addEventListener("click",()=>openMix());
  render();
}

main().catch(error => { statuses.textContent = error.message; });
