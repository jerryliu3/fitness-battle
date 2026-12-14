const cadence = [6500, 8900, 7600, 9400, 5700, 8200];
const eventDefs={
 birds:{name:'Distant birds',duration:3900,html:`<g class="flyer" fill="none" stroke="#324653" stroke-width=".62" stroke-linecap="round"><path d="M0 0q1.4 -1.4 2.8 0q1.3 -1.5 2.8 -.3"/><path d="M-4.7 2q1.3 -1.2 2.6 .1q1.3 -1.2 2.4 -.2"/><path d="M-8.6 -.2q1.1 -1.3 2.2 0q1.2 -1.4 2.6 -.1"/></g>`,frames:[{transform:'translate(-14px,13px)',opacity:0},{transform:'translate(7px,11px)',opacity:.78,offset:.17},{transform:'translate(96px,6px)',opacity:.65,offset:.88},{transform:'translate(112px,5px)',opacity:0}]},
 cloud:{name:'Passing cloud',duration:4700,html:`<g><ellipse cx="0" cy="0" rx="24" ry="7" fill="url(#ambient-cloud)"/><ellipse cx="10" cy="-3" rx="19" ry="6" fill="url(#ambient-cloud)"/><ellipse cx="-14" cy="2" rx="16" ry="4" fill="url(#ambient-cloud)"/></g>`,frames:[{transform:'translate(-35px,10px)',opacity:0},{transform:'translate(3px,10px)',opacity:.58,offset:.25},{transform:'translate(94px,12px)',opacity:.43,offset:.85},{transform:'translate(132px,13px)',opacity:0}]},
 light:{name:'Soft reflection across the glass',duration:3700,html:`<path d="M-15 -10H-5L37 110H25Z" fill="url(#ambient-glint)"/>`,frames:[{transform:'translate(-20px,0)',opacity:0},{transform:'translate(0px,0)',opacity:.19,offset:.25},{transform:'translate(78px,0)',opacity:.14,offset:.8},{transform:'translate(104px,0)',opacity:0}]},
 aircraft:{name:'Distant aircraft light',duration:4300,html:`<g><path d="M-2 0H2" stroke="#c5d2df" stroke-width=".28" opacity=".5"/><circle cx="0" cy="0" r=".65" fill="#f5e6cc"/><circle cx="-1.3" cy="0" r=".35" fill="#c28b71"/></g>`,frames:[{transform:'translate(-5px,16px)',opacity:0},{transform:'translate(10px,15px)',opacity:.95,offset:.15},{transform:'translate(92px,9px)',opacity:.88,offset:.86},{transform:'translate(105px,8px)',opacity:0}]},
 windows:{name:'A distant building light flickers on',duration:3500,html:`<g transform="translate(67 48)"><rect x="0" y="0" width="1.2" height="1.9" rx=".1" fill="#ffd39c"/><rect x="2.2" y="3" width="1" height="1.7" rx=".1" fill="#ffdda8" opacity=".65"/></g>`,frames:[{opacity:0},{opacity:.78,offset:.25},{opacity:.7,offset:.7},{opacity:0}]},
 mist:{name:'Soft atmospheric haze',duration:4500,html:`<ellipse cx="0" cy="0" rx="35" ry="9" fill="url(#ambient-cloud)"/>`,frames:[{transform:'translate(-30px,22px)',opacity:0},{transform:'translate(6px,22px)',opacity:.13,offset:.3},{transform:'translate(87px,20px)',opacity:.12,offset:.8},{transform:'translate(135px,20px)',opacity:0}]}
};

function studioAmbient() {
  const svg = document.querySelector(".ambient-window");
  const coordinates = svg.querySelector(".window-coordinates");
  const drawing = svg.querySelector(".event-drawing");
  let animation;
  let timer;
  let running = false;
  let index = 0;

  function project(panes) {
    const points = panes.map(pane => pane.map(([x,y]) => [x * 10, y * 10]));
    points.forEach((pane, i) => svg.querySelectorAll("polygon")[i].setAttribute("points", pane.map(p => p.join(",")).join(" ")));
    const all = points.flat();
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    coordinates.setAttribute("transform", `translate(${x} ${y}) scale(${(Math.max(...xs)-x)/100} ${(Math.max(...ys)-y)/100})`);
  }

  function clear() {
    animation?.cancel();
    drawing.replaceChildren();
    delete svg.dataset.event;
  }

  function play() {
    clear();
    const order = nightScene(currentMinutes()) ? ["aircraft","mist","windows","light"] : ["birds","cloud","light","cloud"];
    const kind = order[index % order.length];
    const event = eventDefs[kind];
    drawing.innerHTML = event.html;
    svg.dataset.event = kind;
    animation = drawing.animate(event.frames, { duration: event.duration, easing: "linear", fill: "both" });
    animation.onfinish = clear;
    timer = setTimeout(play, cadence[index++ % cadence.length]);
  }

  function setRunning(value) {
    if (running === value) return;
    running = value;
    if (running) timer = setTimeout(play, 2300);
    else { clearTimeout(timer); clear(); }
  }
  return { project, setRunning };
}
