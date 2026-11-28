import {foldPose} from "./engine.js";

export const faceColors = ["#f39e71","#d8d48a","#9cc4a6","#92bad0","#f4bf68","#c9b3d9"];
const ns = "http://www.w3.org/2000/svg";
const dot = (a,b) => a.reduce((total,value,i) => total + value*b[i],0);
const pt = p => p.slice(0,2).map(n => n.toFixed(2)).join(",");
function element(name,attrs,text) {
  const el = document.createElementNS(ns,name);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function mountPreview(svg) {
  let yaw = 0.69, pitch = -0.47, evaluation = null, angle = 58, selected = null, drag;
  const group = element("g",{});
  svg.append(group);

  function paint() {
    if (!evaluation) return;
    const pose = foldPose(evaluation,angle/90);
    const right = [Math.cos(yaw),0,-Math.sin(yaw)];
    const down = [-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch)];
    const front = [Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
    const raw = point => [dot(right,point),dot(down,point),dot(front,point)];
    const points = pose.flatMap(face => face.corners.map(raw));
    const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
    const loX = Math.min(...xs), hiX = Math.max(...xs), loY = Math.min(...ys), hiY = Math.max(...ys);
    const scale = Math.min(150,384/Math.max(.1,hiX-loX),222/Math.max(.1,hiY-loY));
    const project = point => {
      const [x,y,z] = raw(point);
      return [260+(x-(loX+hiX)/2)*scale,144+(y-(loY+hiY)/2)*scale,z];
    };
    const layers = pose.map(face => ({
      ...face, projected:face.corners.map(project), label:project(face.center),
    })).sort((a,b) => a.label[2] - b.label[2]);
    const fragment = document.createDocumentFragment();
    for (const face of layers) {
      const pair = angle === 90 && evaluation.conflicts.find(c => c.ids.includes(face.id));
      if (pair && face.id !== pair.ids[0]) continue;
      const draw = (name,attrs,content) => fragment.append(element(name,attrs,content));
      const outline = face.projected.map(pt).join(" ");
      const isSelected = selected === face.id || pair && pair.ids.includes(selected);
      const paper = faceColors[face.id];
      draw("polygon",{points:outline,fill:paper,stroke:"#243a37","stroke-width":"2.15","stroke-linejoin":"round"});
      if (pair) {
        const [a,b,c,d] = face.projected;
        draw("polygon",{points:[a,c,d].map(pt).join(" "),fill:faceColors[pair.ids[1]],stroke:"#243a37","stroke-width":"1.5"});
        if (pair.ids.length > 2) draw("polygon",{points:[a,b,c].map(pt).join(" "),fill:faceColors[pair.ids[2]],opacity:".40"});
      }
      if (isSelected) draw("polygon",{points:outline,fill:"none",stroke:"#fff9d8","stroke-width":"3","stroke-linejoin":"round"});
      const facing = Math.abs(dot(face.normal,front));
      if (facing < .17) continue;
      const [x,y] = face.label;
      let label = String(face.id+1);
      if (pair) label = pair.ids.map(id => id+1).join("·");
      const size = Math.max(13,Math.min(pair?24:31,scale*.37));
      if (pair) draw("rect",{x:x-size*.87,y:y-size*.49,width:size*1.74,height:size*1.04,rx:3,fill:"#fcf7e9",opacity:".88"});
      draw("text",{x,y:y+size*.345,"text-anchor":"middle",fill:"#263a34","font-family":"'DM Sans', system-ui, sans-serif","font-weight":"650","font-size":size,"letter-spacing":"-.7"},label);
    }
    group.replaceChildren(fragment);
  }

  svg.addEventListener("pointerdown",event => {
    if (event.button !== 0 || !event.isPrimary) return;
    svg.setPointerCapture(event.pointerId);
    drag = [event.clientX,event.clientY];
  });
  svg.addEventListener("pointermove",event => {
    if (!drag || !event.isPrimary) return;
    yaw -= (event.clientX-drag[0])*.011;
    pitch = Math.max(-1.38,Math.min(1.38,pitch-(event.clientY-drag[1])*.011));
    drag = [event.clientX,event.clientY];
    paint();
  });
  svg.addEventListener("lostpointercapture",() => { drag = null; });
  svg.addEventListener("keydown",event => {
    const step = .16;
    const keys = {ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
    if (!keys[event.key]) return;
    event.preventDefault(); const [dx,dy] = keys[event.key]; yaw += dx; pitch = Math.max(-1.38,Math.min(1.38,pitch+dy)); paint();
  });
  return {
    update(net,degrees,active) {evaluation=net;angle=degrees;selected=active;paint();},
    reset() {yaw=.69;pitch=-.47;paint();},
  };
}
