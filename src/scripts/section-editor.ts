import { sections, type Section } from "./sections";

export function editor(root: HTMLElement, html: string, saved: Section[], change: () => void) {
  const main = new DOMParser().parseFromString(html,"text/html").querySelector("main")!;
  const {nodes,order} = sections(main,saved);
  const original = JSON.stringify(order);
  function draw() {
    root.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = "Page sections";
    root.append(heading);
    function control(parent: HTMLElement, label: string, action: () => void, disabled = false) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.disabled = disabled;
      button.onclick = () => { action(); change(); draw(); };
      parent.append(button);
    }
    order.forEach((row,i) => {
      const node = nodes.get(row.id);
      const card = document.createElement("div");
      card.className = "section-row";
      root.append(card);
      const name = document.createElement("strong");
      name.textContent = (i+1)+". "+(node?.querySelector("h1,h2")?.textContent || row.title || "New section")+(row.hidden ? " (hidden)" : "");
      card.append(name);
      const move = (index:number) => {order.splice(i,1);order.splice(index,0,row);};
      control(card,"Move up",()=>move(i-1),i===0);
      control(card,"Move down",()=>move(i+1),i===order.length-1);
      if (!node?.querySelector("h1")) control(card,row.hidden?"Show":"Hide",()=>{row.hidden=!row.hidden;});
      if (!node) {
        control(card,row.shaded?"White background":"Tint background",()=>{row.shaded=!row.shaded;});
        control(card,"Duplicate",()=>{order.splice(i+1,0,{...row,id:"custom-"+crypto.randomUUID()});},order.length>=40);
        control(card,"Remove",()=>{if(confirm("Remove this section from the draft?")) order.splice(i,1);});
        for (const key of ["title","body"] as const) {
          const label = document.createElement("label");
          label.textContent = key==="title"?"Heading":"Paragraphs";
          const input = document.createElement(key==="title"?"input":"textarea");
          input.value = row[key] || "";
          input.maxLength = key==="title"?160:4000;
          input.required = key==="title";
          input.oninput = ()=>{row[key]=input.value;change();};
          label.append(input);
          card.append(label);
        }
      }
    });
    control(root,"Add section",()=>{order.push({id:"custom-"+crypto.randomUUID()});},order.length>=40);
    control(root,"Undo layout changes",()=>{order.splice(0,order.length,...JSON.parse(original));});
  }
  draw();
  return () => JSON.stringify(order)===original ? null : order;
}
