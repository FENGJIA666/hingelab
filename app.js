import {evaluateNet, findOneCellRepairs, legalMoves, enumerateFreeHexominoes, PRESETS} from "./engine.js";
import {mountPreview, faceColors} from "./preview.js";

const cases = [
  PRESETS.overlap,
  [[0,0],[1,0],[2,0],[3,0],[4,0],[2,1]],
  [[0,0],[1,0],[1,1],[2,1],[3,1],[3,0]],
];
const $ = id => document.getElementById(id);
const preview = mountPreview($("fold"));
const shapeParam = new URLSearchParams(location.search).get("shape");
const shapeNumber = /^([1-9]|[12]\d|3[0-5])$/.test(shapeParam ?? "") ? Number(shapeParam) : null;
const headline = $("main-title"), subhead = headline.nextElementSibling;
const standardTitle = headline.innerHTML, standardSubhead = subhead.textContent;
const state = {caseIndex:0,atlas:null,cells:[],net:null,selected:null,hint:null,moves:[],angle:58,animation:0,targets:[],revealed:false,prediction:null};
const same = (a,b) => a && b && a[0] === b[0] && a[1] === b[1];

function announce(message) { $("announcement").textContent = message; }
function stopAnimation() {cancelAnimationFrame(state.animation);state.animation=0;playLabel();}
function playLabel() {
  const pause = Boolean(state.animation);
  $("play").setAttribute("aria-label",pause ? "Pause fold" : "Play fold");
  $("play").title = pause ? "Pause fold" : "Play fold";
  $("play-glyph").setAttribute("d",pause ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M8 4l12 8-12 8z");
}
function setAngle(value) {
  state.angle = value;
  const input = $("angle");
  input.value = value; input.style.setProperty("--fill",(value/90*100)+"%");
  input.setAttribute("aria-valuetext",value+" degrees");
  $("angle-value").value = value+"°";
  preview.update(state.net,value,state.selected);
}
function animateFold(restart=false) {
  stopAnimation();
  if (state.net.reason === "cycle") return;
  if (restart || state.angle === 90) setAngle(0);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setAngle(90); reveal(); return; }
  const initial = state.angle, start = performance.now(), duration = Math.max(360,(90-initial)*22);
  const tick = now => {
    const progress = Math.min(1,(now-start)/duration);
    setAngle(Math.round(initial+(90-initial)*progress));
    if (progress >= 1) reveal();
    if (progress < 1) state.animation = requestAnimationFrame(tick);
    else {state.animation=0;playLabel();}
  };
  state.animation=requestAnimationFrame(tick);playLabel();
}

function loadCase(index,atlas=null) {
  stopAnimation();state.caseIndex=index;state.atlas=atlas;state.selected=null;state.hint=null;state.moves=[];
  const source = atlas ? enumerateFreeHexominoes()[atlas-1] : cases[index];
  state.cells = source.map(cell => [...cell]);state.net=evaluateNet(state.cells);
  state.revealed=Boolean(atlas);state.prediction=null;
  const list = $("case");list.querySelector("[data-atlas]")?.remove();
  if (atlas) {
    const option = new Option("Atlas · Shape "+String(atlas).padStart(2,"0"),"atlas");
    option.dataset.atlas="true";list.prepend(option);list.value="atlas";
    headline.innerHTML = 'Explore this <em>paper net.</em>';
    subhead.textContent = "Fold, rotate and rearrange a six-square shape from the atlas.";
  } else {
    list.value = String(index);headline.innerHTML=standardTitle;subhead.textContent=standardSubhead;
    if (location.search) {const url=new URL(location.href);url.searchParams.delete("shape");history.replaceState(null,"",url);}
  }
  preview.reset();state.angle=state.net.reason==="cycle"?0:58;update();
}
function update() {
  state.net = evaluateNet(state.cells);
  $("undo").hidden = !state.moves.length;
  const cycle = state.net.reason === "cycle";
  $("play").disabled = cycle;$("angle").disabled = cycle;
  if (cycle) state.angle=0;
  $("fold").setAttribute("aria-label","Fold preview. "+(!state.revealed?"A partially folded paper net. ":cycle?"A flat net with a closed loop. ":state.net.valid?"All six squares occupy different sides at a full fold. ":"Two or more squares share a side at a full fold. ")+"Drag to rotate or use arrow keys.");
  renderBoard();renderReport();setAngle(state.angle);
}

function neighborDescription(position,moving) {
  const dirs = [[0,1,"above"],[0,-1,"below"],[1,0,"left of"],[-1,0,"right of"]];
  for (const [dx,dy,word] of dirs) {
    const neighbor=state.cells.findIndex((p,i) => i!==moving && same(p,[position[0]+dx,position[1]+dy]));
    if (neighbor>=0) return word+" square "+(neighbor+1);
  }
  return "to the marked spot";
}
function renderBoard() {
  const net=$("net");net.replaceChildren();
  const xs=state.cells.map(p=>p[0]),ys=state.cells.map(p=>p[1]);
  const x0=Math.min(...xs)-1,y0=Math.min(...ys)-1,cols=Math.max(...xs)-x0+2,rows=Math.max(...ys)-y0+2;
  const stage=net.parentElement, size=Math.max(12,Math.min(70,Math.floor((stage.clientWidth-24)/cols),Math.floor((stage.clientHeight-12)/rows)));
  net.style.setProperty("--cols",cols);net.style.setProperty("--rows",rows);net.style.setProperty("--cell",size+"px");
  const locate=(button,[x,y]) => {button.style.setProperty("--c",x-x0+1);button.style.setProperty("--r",y-y0+1);net.append(button);};
  state.cells.forEach((pos,id) => {
    const button=document.createElement("button");button.type="button";button.className="tile";
    button.dataset.face=id;button.textContent=id+1;button.style.setProperty("--face",faceColors[id]);
    const conflict=state.revealed && state.net.conflictIds.includes(id),selected=state.selected===id;
    button.classList.toggle("conflict",conflict);button.classList.toggle("selected",selected);
    button.setAttribute("aria-pressed",selected);button.setAttribute("aria-label","Square "+(id+1)+(conflict?", shares a cube side":"")+(selected?", selected":""));
    button.addEventListener("click",event=>selectFace(id,event.detail===0));locate(button,pos);
  });
  state.targets=state.selected===null ? [] : legalMoves(state.cells,state.selected);
  state.targets.forEach(pos => {
    const button=document.createElement("button");button.type="button";button.className="target";button.textContent="+";
    button.dataset.x=pos[0];button.dataset.y=pos[1];const description="Move square "+(state.selected+1)+" "+neighborDescription(pos,state.selected);
    button.setAttribute("aria-label",description);button.title=description;
    if (same(pos,state.hint?.to)) button.classList.add("hinted");
    button.addEventListener("click",event=>moveSquare(pos,event.detail===0));locate(button,pos);
  });
  const current=state.selected;
  $("edit-title").textContent=current===null?"Choose a square":"Square "+(current+1)+" selected";
  $("edit-help").textContent=current===null?"Then pick a marked spot to move it.":state.targets.length?"Pick a + to place this square.":"This square holds the net together. Try another.";
}
function selectFace(id,keyboard) {
  state.selected=state.selected===id?null:id;state.hint=null;
  renderBoard();renderReport();setAngle(state.angle);
  if (keyboard) {
    const next=state.targets.length?$("net").querySelector(".target"):$("net").querySelector('[data-face="'+id+'"]');next?.focus();
  }
  announce($("edit-title").textContent+". "+$("edit-help").textContent);
}
function moveSquare(pos,keyboard) {
  if (state.selected===null || !state.targets.some(candidate=>same(candidate,pos))) return;
  stopAnimation();
  const id=state.selected;
  state.moves.push(state.cells);state.cells=state.cells.map((p,i)=>i===id?pos:p);
  state.hint=null;state.selected=null;state.revealed=true;state.prediction=null;update();
  if (state.net.reason!=="cycle") animateFold(true);
  announce("Square "+(id+1)+" moved. "+$("report-title").textContent);
  if (keyboard) $("net").querySelector('[data-face="'+id+'"]').focus();
}
function undoMove() {
  if (!state.moves.length) return;
  stopAnimation();state.cells=state.moves.pop();state.hint=null;state.selected=null;state.angle=58;update();announce("Move undone.");
}
function reveal(prediction=null) {
  if (state.revealed) return;
  state.revealed=true;state.prediction=prediction;update();
  announce($("report-title").textContent+" "+$("report-text").textContent);
}
function renderReport() {
  const net=state.net, group=net.conflicts[0];
  const solved=net.valid;
  $("prediction-actions").hidden=state.revealed;$("hint").hidden=!state.revealed;
  if (!state.revealed) {
    $("report").classList.remove("success");$("report-symbol").textContent="?";
    $("report-title").textContent="Will this net close?";
    $("report-text").textContent="Predict what happens when all the hinges reach 90°.";
    return;
  }
  $("report").classList.toggle("success",solved);
  $("report-symbol").textContent=solved?"✓":net.reason==="cycle"?"⤻":"◎";
  let title,body,action;
  if (solved) {
    title="Every face has its own side.";
    body=state.moves.length===1?"One move closed the cube. Rotate it to see where each square landed.":state.moves.length?"Cube complete in "+state.moves.length+" moves. Rotate it to trace the six squares.":"This shape folds into a cube. Play the fold and follow the six numbered squares.";
    action=state.atlas?"Back to atlas":"Next challenge";
  } else if (state.hint) {
    const {id,to}=state.hint;title="Try square "+(id+1)+".";
    body="Place it "+neighborDescription(to,id)+". The outlined + marks that spot.";action="Hide hint";
  } else if (net.reason==="cycle") {
    title="A loop holds these squares flat.";
    body="The shared edges form a closed loop. Move a square to open the loop and enable the fold.";action="Show a hint";
  } else {
    const labels=group?.ids.map(id=>id+1)??[];
    title=labels.length?"Squares "+new Intl.ListFormat("en").format(labels.map(String))+" meet.":"Inspect the hinges.";
    body=labels.length?"They land on the same side at 90°. Move a square to give every face its own side.":"Move one square and see how its hinges change.";action="Show a hint";
  }
  if (state.prediction && !state.hint && !state.moves.length && !solved) {
    body=state.prediction==="overlap" ? "You called it. At 90°, these squares share one side. Can you move one to complete the cube?" : "At 90°, these two squares reach the same side. Move one to give each square its own side.";
  }
  if (!solved && !state.hint && state.moves.length && !findOneCellRepairs(state.cells).length) {
    action="Undo move";
  } else if (!solved && !state.hint && state.atlas && !findOneCellRepairs(state.cells).length) {
    action="Try a challenge";if(net.reason!=="cycle") body+=" Explore a few placements, or open a one-move challenge.";
  }
  $("report-title").textContent=title;$("report-text").textContent=body;
  $("hint").replaceChildren(document.createTextNode(action+" "),Object.assign(document.createElement("span"),{textContent:"↗"}));
  $("hint").lastElementChild.setAttribute("aria-hidden","true");$("hint").dataset.action=action;
}
function reportAction(event) {
  switch ($("hint").dataset.action) {
    case "Back to atlas": location.href="atlas.html"; return;
    case "Next challenge": loadCase((state.caseIndex+1)%cases.length); announce("Next challenge. "+$("report-title").textContent); return;
    case "Try a challenge": loadCase(0); return;
    case "Undo move": undoMove();return;
    case "Hide hint":state.hint=null;state.selected=null;update();return;
  }
  const possibilities=findOneCellRepairs(state.cells);
  const preferred=possibilities.find(r=>r.id===5 && same(r.to,[1,2]));
  state.hint=preferred??possibilities[0];
  if (!state.hint) return;
  state.selected=state.hint.id;update();announce($("report-title").textContent+" "+$("report-text").textContent);
  if (event.detail===0) $("net").querySelector(".target.hinted")?.focus();
}
function predict(choice,event) {
  reveal(choice);
  if (event.detail===0) $("report-title").focus();
}
$("predict-close").addEventListener("click",event=>predict("closes",event));
$("predict-overlap").addEventListener("click",event=>predict("overlap",event));
$("angle").addEventListener("input",event=>{stopAnimation();setAngle(Number(event.target.value));if(state.angle===90)reveal();});
$("play").addEventListener("click",()=>state.animation?stopAnimation():animateFold());
$("view-reset").addEventListener("click",()=>{preview.reset();announce("Preview camera reset.");});
$("reset").addEventListener("click",()=>{loadCase(state.caseIndex,state.atlas);announce("Paper net reset.");});
$("undo").addEventListener("click",undoMove);$("hint").addEventListener("click",reportAction);
$("case").addEventListener("change",event=>{loadCase(Number(event.target.value));announce("Challenge changed. "+$("report-title").textContent);});
$("guide-open").addEventListener("click",()=>$("guide").showModal());
$("guide").addEventListener("click",event=>{if(event.target===$("guide")){const rect=$("guide").getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)$("guide").close();}});
new ResizeObserver(()=>{if(state.net)renderBoard();}).observe($("net").parentElement);
loadCase(0,shapeNumber);
