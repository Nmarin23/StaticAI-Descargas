const paths={
 chat:"M4 5h16v11H9l-5 4z M8 9h8 M8 12h5",library:"M4 5h3v14H4z M10 5h3v14h-3z M15 6l3-1 4 13-3 1z",calc:"M6 3h12v18H6z M9 7h6 M9 11h1 M14 11h1 M9 15h1 M14 15h1",shield:"M12 3l8 3v6c0 4-3 7-8 9-5-2-8-5-8-9V6z M8.5 12l2.4 2.5 4.8-5",panel:"M3 5h18v14H3z M9 5v14",sun:"M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",moon:"M20 14a8.5 8.5 0 0 1-10-10A9 9 0 1 0 20 14z",pulse:"M2 12h5l2-6 4 12 3-8 2 2h4",target:"M12 2v4 M12 18v4 M2 12h4 M18 12h4 M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",book:"M3 5c4-1 6 0 9 2v13c-3-2-6-3-9-2z M21 5c-4-1-6 0-9 2v13c3-2 6-3 9-2z",chart:"M4 3v17h17 M7 14l4-4 3 2 6-6",plus:"M12 5v14 M5 12h14",clip:"M8 13l6.5-6.5a2.5 2.5 0 0 1 3.5 3.5l-8 8a4.4 4.4 0 0 1-6.2-6.2l9-9",send:"M4 4l17 8-17 8 3-8z M7 12h13",upload:"M12 15V3 M7 8l5-5 5 5 M4 15v5h16v-5",search:"M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M15 15l6 6",close:"M5 5l14 14 M19 5L5 19",file:"M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 16h6",trash:"M4 6h16 M9 6V4h6v2 M6 6l1 15h10l1-15 M10 10v7 M14 10v7"};
export function icon(name){
 const i=document.createElement("i");i.dataset.icon=name;i.setAttribute("aria-hidden","true");
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");
 const p=document.createElementNS(svg.namespaceURI,"path");p.setAttribute("d",paths[name]||paths.file);
 svg.append(p);i.append(svg);return i;
}
export function paintIcons(root=document){for(const i of root.querySelectorAll("i[data-icon]:empty"))i.replaceWith(icon(i.dataset.icon));}
export function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
export function button(text,cls,action){const b=el("button",cls,text);b.type="button";b.addEventListener("click",action);return b;}
export function drawPipe(canvas){
 const draw=()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;
  const c=canvas.getContext("2d");c.scale(dpr,dpr);c.translate(w*.49,h*.54);
  const k=Math.min(w/312,h/220);c.scale(k,k);c.lineWidth=1.35;
  const line=(x,y,X,Y)=>{c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();};
  const ellipse=(x,y,rx,ry,fill)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);if(fill)c.fill();c.stroke();};
  c.save();c.rotate(-.24);c.strokeStyle="#9ad7c1";c.fillStyle="#174348";
  // Longitud de tubería en perspectiva y brida de la boca frontal.
  c.beginPath();c.moveTo(-98,-33);c.lineTo(87,-33);c.bezierCurveTo(110,-33,110,33,87,33);c.lineTo(-98,33);c.closePath();c.fill();c.stroke();
  ellipse(-95,0,16,33,true);ellipse(-95,0,11,26,false);
  c.strokeStyle="#6aa79b";line(-88,-25,80,-25);line(-84,23,78,23);line(-79,28,80,28);
  c.strokeStyle="#8ad0b9";ellipse(-44,0,10,33,false);ellipse(-40,0,10,33,false);
  c.strokeStyle="#c0ecd6";c.fillStyle="#215457";ellipse(85,0,20,46,true);
  c.fillStyle="#19464a";ellipse(92,0,20,46,true);ellipse(93,0,13,32,false);ellipse(96,0,10,25,false);
  for(let i=0;i<8;i++){const a=i*Math.PI/4;c.fillStyle="#173e43";ellipse(92+16*Math.cos(a),39*Math.sin(a),1.4,2.5,true);}
  c.strokeStyle="#7ad5b4";c.setLineDash([4,5]);line(-124,0,132,0);c.setLineDash([]);
  c.restore();
  const x=-16,y=-23;c.strokeStyle="#88ecca";ellipse(x,y,7,7,false);c.fillStyle="#a1ffdc";ellipse(x,y,2,2,true);line(x+5,y-5,x+25,-58);line(x+25,-58,x+64,-58);
  c.fillStyle="#b0e8d1";c.font="600 11px ui-monospace, monospace";c.fillText("CML",x+30,-65);
  c.strokeStyle="#699f95";c.lineWidth=.8;line(-104,74,98,74);line(-104,69,-104,79);line(98,69,98,79);
  c.fillStyle="#a5c7bc";c.font="9px ui-monospace, monospace";c.fillText("PUNTO DE MEDICIÓN", -53,92);
 };
 new ResizeObserver(draw).observe(canvas);draw();
}
