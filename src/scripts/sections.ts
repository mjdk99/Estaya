export type Section = { id: string; hidden?: boolean; title?: string; body?: string; shaded?: boolean };

export function sections(main: Element, saved: Section[] = []) {
  const nodes = new Map<string,HTMLElement>();
  for (const node of main.querySelectorAll<HTMLElement>(":scope > section")) {
    const id = node.dataset.section || node.id || node.querySelector<HTMLElement>("[data-cms]")?.dataset.cms;
    if (id) nodes.set(id,node);
  }
  const order: Section[] = [];
  const used = new Set<string>();
  for (const row of [...saved,...Array.from(nodes.keys(),id=>({id}))]) {
    if (!row || typeof row.id !== "string" || used.has(row.id)) continue;
    if (!nodes.has(row.id) && !row.id.startsWith("custom-")) continue;
    used.add(row.id);
    order.push({...row});
  }
  return {nodes,order};
}

export function displaySections(main: Element, saved: Section[]) {
  const {nodes,order} = sections(main,saved);
  for (const row of order) {
    let node = nodes.get(row.id);
    if (!node) {
      node = document.createElement("section");
      node.className = row.shaded ? "section section-stone" : "section";
      const wrap = document.createElement("div");
      wrap.className = "wrap prose";
      const heading = document.createElement("h2");
      heading.textContent = row.title || "";
      wrap.append(heading);
      for (const line of (row.body || "").split(/\n+/)) {
        const paragraph = document.createElement("p");
        paragraph.textContent = line;
        wrap.append(paragraph);
      }
      node.append(wrap);
    }
    node.hidden = !!row.hidden && !node.querySelector("h1");
    main.append(node);
  }
}
