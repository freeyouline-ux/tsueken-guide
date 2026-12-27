function picture(file) {
  const image = document.createElement(file ? "img" : "span");
  image.className = "picker-thumbnail";
  if (file) {
    image.src = file;
    image.alt = "";
    image.loading = "lazy";
  } else {
    image.setAttribute("aria-hidden", "true");
  }
  return image;
}

export function createPartPicker(thumbnail) {
  const dialog = document.createElement("dialog");
  dialog.id = "mix-part-picker";
  dialog.setAttribute("aria-labelledby", "mix-part-title");
  dialog.innerHTML = `
    <div class="dialog-heading">
      <h2 id="mix-part-title"></h2>
      <form method="dialog"><button>閉じる</button></form>
    </div>
    <input id="mix-part-search" type="search" aria-label="幻装名・シリーズで検索" placeholder="幻装名・シリーズで検索">
    <div class="picker-grid"></div>
  `;
  document.body.append(dialog);
  const title = dialog.querySelector("#mix-part-title");
  const search = dialog.querySelector("input");
  const grid = dialog.querySelector(".picker-grid");
  let active;

  function filter() {
    const term = search.value.trim().normalize("NFKC").toLowerCase();
    let matching = false;
    for (const option of grid.querySelectorAll("button")) {
      option.hidden = !option.dataset.search.includes(term);
      matching ||= !option.hidden;
    }
    grid.querySelector("p").hidden = matching;
  }
  search.addEventListener("input",filter);
  dialog.addEventListener("click",event=>{ if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close",()=>{
    grid.replaceChildren();
    active?.focus();
    active = null;
  });

  return (select,label) => {
    const field = document.createElement("div");
    field.className = "picker-field";
    const caption = document.createElement("span");
    caption.textContent = label;
    caption.id = `mix-part-label-${select.name}`;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "picker-trigger";
    trigger.disabled = select.disabled;
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-labelledby", `${caption.id} mix-part-value-${select.name}`);
    select.hidden = true;
    function update() {
      const value = document.createElement("span");
      value.id = `mix-part-value-${select.name}`;
      value.textContent = select.selectedOptions[0].text;
      trigger.replaceChildren(picture(thumbnail(select.value,select.name)),value);
    }
    select.addEventListener("change",update);
    update();
    trigger.addEventListener("click",()=>{
      active = trigger;
      title.textContent = `${label}を選ぶ`;
      search.value = "";
      const options = [...select.options].map(option=>{
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.id = option.value;
        const group = option.closest("optgroup")?.label ?? "";
        button.dataset.search = `${option.text} ${group}`.normalize("NFKC").toLowerCase();
        button.setAttribute("aria-pressed",String(option.selected));
        const name = document.createElement("span");
        name.textContent = option.text;
        button.append(picture(thumbnail(option.value,select.name)),name);
        button.addEventListener("click",()=>{
          select.value = option.value;
          select.dispatchEvent(new Event("change",{bubbles:true}));
          dialog.close();
        });
        return button;
      });
      const empty = document.createElement("p");
      empty.textContent = "条件に一致する幻装はありません。";
      empty.hidden = true;
      grid.replaceChildren(...options,empty);
      dialog.showModal();
      dialog.querySelector(".dialog-heading button").focus();
    });
    field.append(caption,trigger,select);
    return field;
  };
}
