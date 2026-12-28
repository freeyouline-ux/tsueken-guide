import { createPartPicker } from "./part-picker.js?v=part-picker-1";
import { fittedHead, fittedOrnament, bodyLinkedHair } from "./costume-heads.js?v=6";

const fields = [
  ["body","衣装"], ["hair","髪型"], ["head","髪飾り"], ["face","顔飾り"],
  ["back","背飾り"], ["main","メイン武器"], ["sub","サブ武器"],
];
const weapons = {
  knight:["剣","盾"], fighter:["剣","バトルグローブ"],
  sorcerer:["杖","魔導水晶"], sage:["杖","法書"],
};

export async function createMixPreview(catalogue, partSamples) {
  const response = await fetch("layers.json?v=standard-hair-1");
  if (!response.ok) throw Error("着せ替え画像を読み込めませんでした。");
  const layers = await response.json();
  const dialog = document.querySelector("#mix");
  const form = document.querySelector("#mix-options");
  const stage = document.querySelector("#mix-stage");
  const status = document.querySelector("#mix-status");
  const sex = document.querySelector("#mix-sex");
  const job = document.querySelector("#mix-job");
  const selectors = document.querySelector("#mix-parts");
  const canvas = document.createElement("canvas");
  canvas.width = 330;
  canvas.height = 370;
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label","選んだ幻装の着用プレビュー");
  stage.replaceChildren(canvas);
  const context = canvas.getContext("2d");
  const partPicker = createPartPicker((id,key)=>{
    if (!id) {
      const base = layers.base[sex.value];
      return {body:base.bodyIcon ?? base.body,hair:base.hairIcon ?? base.hairFront}[key];
    }
    const layer = layers.items[id]?.[sex.value];
    return catalogue.items[id].image || partSamples[id]?.images?.[sex.value]
      || (typeof layer === "string" ? layer : layer?.front);
  });
  let newest = 0;
  let activeSeries;

  function populate(preferred, keepCurrent = false) {
    const current = new FormData(form);
    const fragment = document.createDocumentFragment();
    const [main,sub] = weapons[job.value];
    let body = "";
    for (const [key,label] of fields) {
      const expected = key === "main" ? main : key === "sub" ? sub : label;
      const select = document.createElement("select");
      select.name = key;
      select.append(new Option(key === "body" || key === "hair" ? "標準" : "なし",""));
      const added = new Set();
      let preset = "";
      for (const series of catalogue.series) {
        const group = document.createElement("optgroup");
        group.label = series.title;
        for (const id of series.ids) {
          const item = catalogue.items[id];
          if (item.part !== expected || !layers.items[id]?.[sex.value]) continue;
          if (preferred?.has(id) && !preset) preset = String(id);
          if (added.has(id)) continue;
          const label = item.name ?? (item.part + " " + id);
          group.append(new Option(label,id));
          added.add(id);
        }
        if (group.childElementCount) select.append(group);
      }
      const head = preferred && (key === "hair" ? fittedHead(body,sex.value)
        : key === "head" ? fittedOrnament(body,sex.value) : null);
      const defaultLinkedHair = preferred && key === "hair" && bodyLinkedHair(body,sex.value);
      const preferredValue = head ? String(head.id) : defaultLinkedHair ? "" : preset;
      if (keepCurrent || !preferred) select.value = current.get(key) ?? "";
      if (preferred && (!keepCurrent || select.selectedIndex < 0)) select.value = preferredValue;
      if (select.selectedIndex < 0) select.selectedIndex = 0;
      if (key === "body") body = select.value;
      select.disabled = added.size === 0;
      fragment.append(partPicker(select,label));
    }
    selectors.replaceChildren(fragment);
  }

  async function refresh() {
    const ticket = ++newest;
    const choices = new FormData(form);
    const base = layers.base[sex.value];
    const selected = key => layers.items[choices.get(key)]?.[sex.value];
    const body = choices.get("body");
    const head = fittedHead(body,sex.value);
    const hood = head ? layers.items[head.id]?.[sex.value] : null;
    const ornament = fittedOrnament(body,sex.value,choices.get("hair"));
    const matchingOrnament = ornament ? layers.items[ornament.id]?.[sex.value] : null;
    const hair = selected("hair") ?? hood ?? layers.bodyHair?.[body]?.[sex.value];
    const mainFile = selected("main");
    const rightHands = layers.rightHands;
    const hand = mainFile && (body ? rightHands?.items[body]?.[sex.value] : rightHands?.base[sex.value]);
    const handFile = hand && rightHands.atlas;
    const subFile = selected("sub");
    const subOverBody = catalogue.items[choices.get("sub")]?.part === "バトルグローブ";
    const files = [
      selected("back") && selected("back") + "?v=back-fitting-1", hair?.back ?? base.hairBack,
      !subOverBody && subFile,
      selected("body") ?? base.body + "?v=starter-1", mainFile, handFile,
      subOverBody && subFile,
      base.face, hair?.front ?? base.hairFront,
      selected("face") ?? hair?.face, selected("head") ?? hair?.ornament ?? matchingOrnament,
    ].filter(Boolean);
    status.textContent = "着用画像を読み込み中…";
    try {
      const images = await Promise.all(files.map(async file => {
        const image = new Image();
        image.src = file;
        await image.decode();
        return image;
      }));
      if (ticket !== newest) return;
      context.clearRect(0,0,canvas.width,canvas.height);
      for (const [index,image] of images.entries()) {
        if (files[index] === handFile) {
          const [sourceX,sourceY,width,height,x,y] = hand;
          context.drawImage(image,sourceX,sourceY,width,height,x,y,width,height);
        } else {
          context.drawImage(image,0,0);
        }
      }
      status.textContent = "パーツ画像を重ねた着用イメージです。";
    } catch {
      if (ticket === newest) status.textContent = "着用画像を読み込めませんでした。";
    }
  }

  form.addEventListener("submit",event=>event.preventDefault());
  form.addEventListener("change",event=>{
    if (event.target === sex || event.target === job) populate(activeSeries, true);
    refresh();
  });
  dialog.addEventListener("click",event=>{if (event.target === dialog) dialog.close();});
  return ({key,sex:gender,job:profession,ids})=>{
    const seriesIds = ids ?? (key ? catalogue.series.find(series => series.key === key)?.ids : null);
    if (gender !== "") {
      sex.value = String(gender);
    } else if (seriesIds) {
      const sexes = new Set(seriesIds.flatMap(id=>catalogue.items[id].part === "衣装" ? catalogue.items[id].sexes : []));
      if (sexes.size === 1) sex.value = String([...sexes][0]);
    }
    if (profession) job.value = profession;
    activeSeries = seriesIds ? new Set(seriesIds) : null;
    populate(activeSeries);
    refresh();
  };
}
