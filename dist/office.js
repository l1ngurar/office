'use strict';

const tools = {
  dobavka: ['Добавка', 'dobavka'],
  picking: ['Лист подбора', 'picking'],
  imei: ['Списание', 'imei'],
};

const home = document.getElementById('home');
const workspace = document.getElementById('workspace');
const standalone = document.getElementById('openStandalone');
const favicon = document.querySelector('link[rel="icon"]');
const frames = new Map();
const loadedTools = new Set();
let activeTool;
let transition;

function prepareTool(name) {
  if (!Object.hasOwn(tools, name) || frames.has(name)) return;
  const [title, folder] = tools[name];
  const frame = document.createElement('iframe');
  frame.className = 'tool-frame';
  frame.title = title;
  frame.hidden = true;
  frame.addEventListener('load', () => {
    loadedTools.add(name);
    if (location.hash === '#' + name) showTool();
  }, {once: true});
  frame.src = './tools/' + folder + '/index.html';
  frames.set(name, frame);
  workspace.append(frame);
}

function showTool() {
  const route = location.hash.slice(1);
  const active = Object.hasOwn(tools, route) ? route : 'home';
  const isHome = active === 'home';
  // Keep the previous screen visible until the requested page is ready.
  if (!isHome) {
    prepareTool(active);
    if (!loadedTools.has(active)) return;
  }
  if (active === activeTool) return;
  home.hidden = !isHome;
  workspace.hidden = isHome;
  standalone.hidden = isHome;
  if (!isHome) standalone.href = frames.get(active).src;
  for (const [name, frame] of frames) frame.hidden = name !== active;
  transition?.cancel();
  if ((!isHome || activeTool) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const surface = isHome ? home : frames.get(active);
    transition = surface.animate(
      [{opacity: 0, transform: 'translateY(7px)'}, {opacity: 1, transform: 'none'}],
      {duration: 260, easing: 'cubic-bezier(.22,.72,.25,1)'}
    );
  }
  activeTool = active;
  favicon.href = isHome ? './favicon.svg' : './tools/' + tools[active][1] + '/favicon.svg';

  for (const link of document.querySelectorAll('.brand, nav a')) {
    const selected = link.hash === '#' + active;
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = isHome ? 'Офис' : tools[active][0] + ' · Офис';
}

window.addEventListener('hashchange', showTool);
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  showTool();
});
showTool();

for (const name of Object.keys(tools)) prepareTool(name);
