// Illustrative two-link arm. All positions are in the local tabletop coordinate system.
(() => {
  const canvas = document.querySelector('#arm-study');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const figure = canvas.closest('figure');
  const controls = figure.querySelector('.diagram-controls');
  const buttons = [...controls.querySelectorAll('[data-phase]')];
  const playback = controls.querySelector('.playback');
  const progress = figure.querySelector('.diagram-progress');
  const readout = figure.querySelector('.phase-readout');
  const phaseDescriptions = [
    'Locate the block and its target on the table.',
    'Preview a possible path for the gripper.',
    'Carry the block to its target, then release it.'
  ];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 7900;
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, n) => a.map(v => v * n);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const unit = v => mul(v, 1 / Math.hypot(...v));
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const mix = (a, b, t) => add(a, mul(sub(b, a), t));
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = t => t * t * (3 - 2 * t);
  const camera = unit([.54, .86, .40]);
  const light = unit([-.55, -.22, 1]);
  const project = ([x,y,z]) => [207 + x * .99 - y * .61, 286 + x * .17 + y * .36 - z * .92];
  const shoulder = [-44, 0, 53];
  const start = [134, 65, 20];
  const goal = [280, -64, 20];
  const violet = [145, 104, 194], steel = [214, 210, 226], ink = [89, 69, 109];
  const objectColor = [211, 142, 88];
  let faces = [];
  let time = motion.matches ? .44 : 0;
  let returning = false;
  let playing = !motion.matches;
  let visible = false, frame = 0, previousTime = null, lastPaint = 0, selected = -1;

  function path(points, closed = false) {
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    if (closed) ctx.closePath();
  }

  function line(points, color, width = 1, dash = []) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    path(points.map(project));
    ctx.stroke();
    ctx.restore();
  }

  function face(points, color) {
    const normal = unit(cross(sub(points[1],points[0]), sub(points[2],points[0])));
    if (dot(normal, camera) < -.001) return;
    const value = .87 + .22 * dot(normal,light);
    const fill = 'rgb(' + color.map(v => Math.round(Math.min(255,v*value))).join(',') + ')';
    faces.push({points, fill, depth:points.reduce((s,p)=>s+dot(p,camera),0)/points.length});
  }

  function extrude(ring, offset, color) {
    const top = ring.map(p => add(p,offset));
    face([...ring].reverse(),color);
    face(top,color);
    ring.forEach((p,i) => {
      const j = (i+1)%ring.length;
      face([p,ring[j],top[j],top[i]],color);
    });
  }

  function cylinder(a,b,r,color,segments=32) {
    const axis = unit(sub(b,a));
    const u = unit(cross(axis, Math.abs(axis[2]) < .9 ? [0,0,1] : [0,1,0]));
    const v = cross(axis,u);
    const ring = Array.from({length:segments},(_,i) => {
      const angle = 2*Math.PI*i/segments;
      return add(a,add(mul(u,r*Math.cos(angle)),mul(v,r*Math.sin(angle))));
    });
    extrude(ring,sub(b,a),color);
  }

  function box(center, x, y, h, color) {
    const ring = [[-x,-y],[x,-y],[x,y],[-x,y]].map(([dx,dy])=>add(center,[dx,dy,0]));
    extrude(ring,[0,0,h],color);
  }

  function armPose(t, lift = 0) {
    const point = mix(start,goal,t);
    point[2] += 82*Math.sin(Math.PI*t) + lift;
    const wrist = add(point,[0,0,55]);
    const delta = sub(wrist,shoulder);
    const rho = Math.hypot(delta[0],delta[1]);
    const radial = [delta[0]/rho,delta[1]/rho,0];
    const d = Math.hypot(rho,delta[2]), a = 160, b = 188;
    const angle = Math.atan2(delta[2],rho) + Math.acos(Math.max(-1,Math.min(1,(d*d+a*a-b*b)/(2*d*a))));
    const elbow = add(shoulder,add(mul(radial,a*Math.cos(angle)),[0,0,a*Math.sin(angle)]));
    return {point,wrist,elbow,side:[-radial[1],radial[0],0]};
  }

  function beam(a,b,side,width,height,color) {
    const along=unit(sub(b,a)), up=unit(cross(along,side));
    const length=Math.hypot(...sub(b,a));
    const outline=[[0,-.55],[.11,-1],[.79,-.75],[1,-.42],[1,.42],[.8,.77],[.12,1],[0,.55]];
    const ring=outline.map(([f,h])=>add(add(add(a,mul(along,f*length)),mul(up,h*height)),mul(side,width)));
    extrude(ring,mul(side,-2*width),color);
  }

  function joint(center,side,radius,width) {
    const p = n => add(center,mul(side,n));
    cylinder(p(-width),p(width),radius,ink);
    cylinder(p(width),p(width+3),radius*.88,violet);
    cylinder(p(width+3),p(width+4.4),radius*.62,steel);
    cylinder(p(width+4.4),p(width+6.3),radius*.23,ink,16);
  }

  function drawArm(pose, opening) {
    const {point,wrist,elbow,side}=pose;
    const base = [-44,0,0];
    cylinder(base,add(base,[0,0,8]),50,ink,48);
    cylinder(add(base,[0,0,8]),add(base,[0,0,15]),46,steel,48);
    cylinder(add(base,[0,0,15]),add(base,[0,0,35]),32,violet,40);
    for (const angle of [.55,2.65,4.68]) {
      const p = add(base,[39*Math.cos(angle),39*Math.sin(angle),15]);
      cylinder(p,add(p,[0,0,1.5]),2.8,ink,10);
    }
    box([-44,0,33],19,16,23,steel);
    beam(shoulder,elbow,side,12,16,steel);
    beam(mix(shoulder,elbow,.17),mix(shoulder,elbow,.81),side,12.8,5,violet);
    beam(elbow,wrist,side,9,12,steel);
    beam(mix(elbow,wrist,.19),mix(elbow,wrist,.76),side,9.8,3.8,violet);
    joint(shoulder,side,22,16);
    joint(elbow,side,19,15);
    joint(wrist,side,13,12);
    cylinder(add(point,[0,0,35]),add(point,[0,0,51]),9,ink,20);
    box(add(point,[0,0,28]),20,8,9,steel);
    for (const side of [-1,1]) box(add(point,[side*(16+6*opening),0,-2]),3,5,32,ink);
  }

  function label(point,dx,dy,text) {
    const [x,y]=project(point);
    ctx.save(); ctx.strokeStyle='#9c89ae'; ctx.lineWidth=.9;
    const endX=x+dx, endY=y+dy, tail=dx<0?-15:15;
    path([[x,y],[endX,endY],[endX+tail,endY]]); ctx.stroke();
    ctx.fillStyle='#564465'; ctx.font='500 15px Geist, system-ui, sans-serif';
    ctx.textAlign=dx<0?'right':'left';
    ctx.fillText(text,endX+tail+(dx<0?-5:5),endY+4);
    ctx.restore();
  }

  function draw() {
    const scale=canvas.width/650;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,650,390);
    for(let x=-120;x<=340;x+=20) line([[x,-125,0],[x,145,0]],'#e4deec',.85);
    for(let y=-125;y<=145;y+=20) line([[-120,y,0],[340,y,0]],'#e4deec',.85);
    const phase = time < .22 ? 0 : time < .47 ? 1 : 2;
    // Alternate destinations so both the arm and the block stay in place at the loop boundary.
    const travel = ease(clamp((time - .47) / .40));
    const position = returning ? 1 - travel : travel;
    const opening = 1 - ease(clamp((time - .12) / .10)) + ease(clamp((time - .87) / .06));
    const lift = 12 * (1 - ease(clamp(time / .12)) + ease(clamp((time - .93) / .07)));
    const pose = armPose(position, lift);
    const destination = returning ? start : goal;
    const reveal = ease(clamp((time - .22) / .22));
    const guideOpacity = 1 - ease(clamp((time - .74) / .22));
    ctx.save();
    const [shadowX,shadowY]=project([-20,6,0]);
    const shadow=ctx.createRadialGradient(shadowX,shadowY,0,shadowX,shadowY,89);
    shadow.addColorStop(0,'#70578b32'); shadow.addColorStop(1,'#70578b00');
    ctx.fillStyle=shadow;
    ctx.fillRect(shadowX-100,shadowY-65,200,130);ctx.restore();
    const corners=[[-21,-21],[21,-21],[21,21],[-21,21],[-21,-21]];
    for (const station of [start, goal]) {
      line(corners.map(([x,y])=>[station[0]+x,station[1]+y,1]),'#b9a7c6',1.4,[4,3]);
    }
    if(reveal>0 && guideOpacity>0) {
      ctx.save();
      ctx.globalAlpha=guideOpacity;
      const arc=Array.from({length:41},(_,i)=>armPose(returning ? 1-i/40*reveal : i/40*reveal).point);
      line(arc,'#9568b3',2,[4,4]);
      for(const f of [.48,1]) {
        const ghost=armPose(returning ? 1-f : f);
        ctx.save();ctx.globalAlpha=.62*reveal*guideOpacity;
        line([shoulder,ghost.elbow,ghost.wrist,ghost.point],'#b4a0c9',2,[5,4]);
        for(const j of [ghost.elbow,ghost.wrist]) {
          const [x,y]=project(j);ctx.beginPath();ctx.arc(x,y,4.2,0,2*Math.PI);
          ctx.fillStyle='#f6f3fa';ctx.fill();ctx.strokeStyle='#a28bb9';ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    faces=[];
    const cubeFloor=add(pose.point,[0,0,-20-lift]);
    box(cubeFloor,13,13,26,objectColor);
    drawArm(pose, opening);
    faces.sort((a,b)=>a.depth-b.depth);
    for(const f of faces) {
      path(f.points.map(project),true);
      ctx.fillStyle=f.fill;ctx.fill();ctx.strokeStyle=f.fill;ctx.lineWidth=.45;ctx.stroke();
    }
    label(destination,19,26,'Goal');
    if(phase===1) label(armPose(returning ? .52 : .48).elbow,19,-22,'Candidate pose');
    if(phase!==selected) {
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(phase===i)));
      readout.querySelector('strong').textContent = buttons[phase].textContent;
      readout.querySelector('span').textContent = phaseDescriptions[phase];
      if (!motion.matches) readout.animate(
        [{ opacity: .6, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 300 }
      );
      selected=phase;
    }
    progress.style.transform = 'scaleX(' + time + ')';
  }

  function resize() {
    const w=Math.max(1,Math.round(canvas.clientWidth*Math.min(devicePixelRatio||1,2)));
    canvas.width=w;canvas.height=Math.round(w*390/650);
    draw();
  }

  function tick(now) {
    frame=0;
    if(previousTime!==null) {
      const elapsed = time + (now-previousTime)/duration;
      if (Math.floor(elapsed) % 2) returning = !returning;
      time = elapsed % 1;
    }
    previousTime=now;
    if(now-lastPaint>=32) {draw();lastPaint=now;}
    if(playing && visible && !document.hidden) frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);frame=0;previousTime=null;
    playback.textContent=playing?'Pause':'Play';
    draw();
    if(playing && visible && !document.hidden) frame=requestAnimationFrame(tick);
  }
  buttons.forEach((button,i)=>button.addEventListener('click',()=>{
    playing=false;time=[.12,.44,.72][i];sync();
  }));
  playback.addEventListener('click',()=>{
    playing=!playing;sync();
  });
  motion.addEventListener('change',()=>{
    if(motion.matches) {playing=false;time=.44;sync();}
  });
  document.addEventListener('visibilitychange',sync);
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();},{threshold:.1}).observe(canvas);
  controls.hidden=false;
  readout.hidden=false;
  figure.classList.add('is-interactive');
  resize();
})();

// Figures that illustrate a process play once when they scroll into view.
// Content remains visible without scripting or animation support.
if ('IntersectionObserver' in window) {
  const entrances = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in-view');
      entrances.unobserve(entry.target);
    }
  }, {threshold: .35});
  document.querySelectorAll('.lead-study, .sequence, .quant-figure')
    .forEach(element => entrances.observe(element));
}

const pushSketch = document.querySelector('.lead-study');
const replay = pushSketch.querySelector('.study-replay');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function showReplay() {
  replay.hidden = reducedMotion.matches;
}
replay.addEventListener('click', () => {
  pushSketch.classList.add('in-view');
  for (const animation of pushSketch.querySelector('.push-map').getAnimations({subtree:true})) {
    animation.currentTime = 0;
    animation.play();
  }
});
showReplay();
reducedMotion.addEventListener('change', showReplay);
