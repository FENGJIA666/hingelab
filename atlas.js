import {enumerateFreeHexominoes, evaluateNet} from "./engine.js";
import {faceColors} from "./preview.js";

const shapes = enumerateFreeHexominoes().map((points, i) => ({
  id: i + 1, points, result: evaluateNet(points),
}));
const list = document.querySelector("#shape-list");
const filters = [...document.querySelectorAll("[data-filter]")];
const status = document.querySelector("#atlas-status");
const matches = {
  all: () => true,
  nets: shape => shape.result.valid,
  other: shape => !shape.result.valid,
};
const svgNS = "http://www.w3.org/2000/svg";

function diagram(points) {
  const svg = document.createElementNS(svgNS, "svg");
  const width = 1 + Math.max(...points.map(([x]) => x));
  const height = 1 + Math.max(...points.map(([,y]) => y));
  // Uniform scale across the catalog, including the straight six-square strip.
  svg.setAttribute("viewBox", [width / 2 - 4, height / 2 - 3.7, 8, 7.4].join(" "));
  svg.setAttribute("class", "atlas-diagram");
  svg.setAttribute("aria-hidden", "true");
  for (const [id, [x, y]] of points.entries()) {
    const square = document.createElementNS(svgNS, "rect");
    for (const [name, value] of Object.entries({x, y, width: 1, height: 1, fill: faceColors[id], class: "square"})) {
      square.setAttribute(name, value);
    }
    svg.append(square);
  }
  return svg;
}

function makeCard({id, points, result}) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  const name = "Shape " + String(id).padStart(2, "0");
  const type = result.valid ? "Cube net" : result.reason === "cycle" ? "Closed loop" : "Overlap";
  link.href = "./index.html?shape=" + id;
  link.className = "atlas-card" + (result.valid ? " is-net" : "");
  link.setAttribute("aria-label", name + ", " + type + ". Open in workbench.");
  const icon = document.createElement("span");
  icon.className = "open-icon";
  icon.textContent = "↗";
  icon.setAttribute("aria-hidden", "true");
  const caption = document.createElement("span");
  caption.className = "atlas-caption";
  for (const [cls, text] of [["shape-name",name],["shape-type",type]]) {
    const label = document.createElement("span");
    label.className = cls;
    label.textContent = text;
    caption.append(label);
  }
  link.append(diagram(points), icon, caption);
  item.append(link);
  return item;
}

function display(view) {
  const visible = shapes.filter(matches[view]);
  list.replaceChildren(...visible.map(makeCard));
  for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === view));
  status.textContent = visible.length + " shapes shown.";
}

function viewFromUrl() {
  const view = new URL(location.href).searchParams.get("view");
  return Object.hasOwn(matches, view) ? view : "all";
}

for (const button of filters) {
  const view = button.dataset.filter;
  button.querySelector("[data-count]").textContent = shapes.filter(matches[view]).length;
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    const url = new URL(location.href);
    if (view === "all") url.searchParams.delete("view");
    else url.searchParams.set("view", view);
    history.pushState(null, "", url);
    display(view);
  });
}
window.addEventListener("popstate", () => display(viewFromUrl()));
display(viewFromUrl());
