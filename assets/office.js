const $ = id => document.getElementById(id);
const language = () => document.documentElement.lang === 'en' ? 1 : 0;
const help = {
  ready: ['اضغط على أحد الأقسام في المشهد أو اختره من القائمة.', 'Click a room in the scene or choose a department from the list.'],
  loading: ['تهيئة المشهد الثلاثي الأبعاد…', 'Preparing the 3D scene…'],
  fallback: ['العرض ثلاثي الأبعاد غير متاح على هذا الجهاز. يمكنك متابعة الجولة من قائمة الأقسام.', '3D is unavailable on this device. Continue the tour using the department list.'],
  failed: ['تعذّر تحميل الأقسام. أعد تحميل الصفحة للمحاولة مجددًا.', 'Could not load the departments. Reload to try again.']
};
let rooms;
let scene;
let selected;
let message;

function tell(key) {
  message = key;
  $('office-status').textContent = help[key][language()];
}

function select(id, move = true) {
  const room = rooms.find(item => item.id === id);
  if (!room) return;
  selected = id;
  const marker = [...$("office-hotspots").children].find(button => button.dataset.room === id);
  if (marker) marker.dataset.active = "true";
  for (const button of $("office-hotspots").children) {
    if (button !== marker) delete button.dataset.active;
  }
  for (const button of $('office-departments').children) {
    button.setAttribute('aria-pressed', String(button.dataset.room === id));
  }
  $('office-room-title').textContent = room.name[language()];
  $('office-room-description').textContent = room.description[language()];
  $('office-roles').replaceChildren(...room.roles.map(role => {
    const row = document.createElement('article');
    row.className = 'office-role';
    const portrait = document.createElement('div');
    portrait.className = 'office-portrait';
    const extra = role.portrait >= 12;
    const index = extra ? role.portrait - 12 : role.portrait;
    const columns = extra ? 3 : 4;
    portrait.classList.toggle('office-portrait-extra', extra);
    portrait.style.setProperty('--portrait-x', index % columns * 100 / (columns - 1) + '%');
    portrait.style.setProperty('--portrait-y', Math.floor(index / columns) * (extra ? 100 : 50) + '%');
    portrait.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = role.name[language()];
    const description = document.createElement('span');
    description.textContent = role.description[language()];
    copy.append(name, description);
    row.append(portrait, copy);
    return row;
  }));
  const request = new URL('../support.html#contact', import.meta.url);
  request.searchParams.set('pkg', 'مشروع متكامل');
  request.searchParams.set('msg', language() ? 'Selected department: ' + room.name[1] + '\nProject objective: ' :
    'القسم المختار: ' + room.name[0] + '\nهدف المشروع: ');
  $('office-intake').href = request;
  if (scene && move) scene.select(id);
}

function paint() {
  $('office-departments').replaceChildren(...rooms.map(room => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.room = room.id;
    button.className = 'btn btn-ghost';
    button.textContent = room.name[language()];
    button.onclick = () => select(room.id);
    return button;
  }));
  const positions = [[22, 61], [76, 30], [52, 63], [27, 30], [52, 32], [82, 61]];
  $('office-hotspots').replaceChildren(...[...$('office-departments').children].map((button, index) => {
    const point = document.createElement('button');
    point.type = 'button';
    point.dataset.room = button.dataset.room;
    point.title = button.textContent;
    point.setAttribute('aria-label', button.textContent);
    point.style.left = positions[index][0] + '%';
    point.style.top = positions[index][1] + '%';
    point.onclick = () => select(button.dataset.room);
    return point;
  }));
  select(selected || rooms[0].id, false);
}

try {
  const response = await fetch(new URL('office-team.json', import.meta.url));
  if (!response.ok) throw new Error();
  rooms = await response.json();
  paint();
  new MutationObserver(() => {
    paint();
    if (message) tell(message);
  }).observe(document.documentElement, { attributeFilter: ['lang'] });
} catch {
  tell('failed');
  $('start-3d').disabled = true;
}

$('start-3d').onclick = async () => {
  if (!rooms) return;
  $('start-3d').disabled = true;
  tell('loading');
  try {
    const container = $('office-canvas');
    container.hidden = false;
    $('office-poster').hidden = true;
    $('office-hotspots').hidden = true;
    if (!scene) {
      const { createOffice } = await import('./office-3d.js');
      scene = createOffice(container, rooms, select, () => {
        container.hidden = true;
        $('office-controls').hidden = true;
        $('office-poster').hidden = false;
        $('office-hotspots').hidden = false;
        tell('fallback');
      });
    }
    $('start-3d').hidden = true;
    $('start-3d').disabled = false;
    $('office-controls').hidden = false;
    $('office-overview').onclick = () => scene.overview();
    $('office-rotate').onclick = () => scene.rotate();
    $('office-photo').onclick = () => {
      container.hidden = true;
      $('office-controls').hidden = true;
      $('office-poster').hidden = false;
      $('office-hotspots').hidden = false;
      $('start-3d').hidden = false;
      $('start-3d').focus();
      $('office-status').textContent = '';
    };
    $('office-overview').focus();
    tell('ready');
  } catch {
    $('office-canvas').hidden = true;
    $('office-poster').hidden = false;
    $('office-hotspots').hidden = false;
    $('start-3d').hidden = true;
    tell('fallback');
  }
};
