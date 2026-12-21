const els = {
  title: document.getElementById('site-title'),
  subtitle: document.getElementById('site-subtitle'),
  search: document.getElementById('search-input'),
  classFilter: document.getElementById('class-filter'),
  labFilter: document.getElementById('lab-filter'),
  status: document.getElementById('status-bar'),
  grid: document.getElementById('gallery-grid'),
  modal: document.getElementById('player-modal'),
  modalTitle: document.getElementById('modal-title'),
  modalMeta: document.getElementById('modal-meta'),
  modalDesc: document.getElementById('modal-description'),
  modalExternal: document.getElementById('modal-external'),
  modalClose: document.getElementById('modal-close'),
  stage: document.getElementById('iframe-stage'),
  iframe: document.getElementById('project-iframe'),
};

let allProjects = [];
let activeProject = null;

function populateSelect(selectEl, values, defaultLabel) {
  selectEl.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = defaultLabel;
  selectEl.appendChild(allOpt);

  [...new Set(values)].sort().forEach((val) => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  });
}

function createCard(project) {
  const card = document.createElement('article');
  card.className = 'card';

  const thumb = document.createElement('div');
  thumb.className = 'card-thumb';
  if (project.thumbnail) {
    const img = document.createElement('img');
    img.src = project.thumbnail;
    img.alt = `${project.title} preview`;
    img.loading = 'lazy';
    thumb.appendChild(img);
  } else {
    thumb.textContent = project.lab;
  }

  if (project.featured) {
    const star = document.createElement('span');
    star.className = 'featured-star';
    star.textContent = 'Featured';
    thumb.appendChild(star);
  }

  const body = document.createElement('div');
  body.className = 'card-body';

  const badges = document.createElement('div');
  badges.className = 'badges';
  [project.lab, project.classGroup].forEach((label) => {
    const b = document.createElement('span');
    b.className = 'badge';
    b.textContent = label;
    badges.appendChild(b);
  });

  const h3 = document.createElement('h3');
  h3.textContent = project.title;

  const author = document.createElement('p');
  author.className = 'card-author';
  author.textContent = `By ${project.student}`;

  const desc = document.createElement('p');
  desc.className = 'card-desc';
  desc.textContent = project.description || 'Click below to try this project.';

  const btn = document.createElement('button');
  btn.className = 'btn btn-primary';
  btn.textContent = 'Launch Project';
  btn.addEventListener('click', () => openProject(project));

  body.append(badges, h3, author, desc, btn);
  card.append(thumb, body);
  return card;
}

function render() {
  const q = els.search.value.trim().toLowerCase();
  const selectedClass = els.classFilter.value;
  const selectedLab = els.labFilter.value;

  const filtered = allProjects.filter((p) => {
    const matchesClass = selectedClass === 'all' || p.classGroup === selectedClass;
    const matchesLab = selectedLab === 'all' || p.lab === selectedLab;
    const matchesQuery =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.student.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q);
    return matchesClass && matchesLab && matchesQuery;
  });

  els.status.textContent = `Showing ${filtered.length} of ${allProjects.length} projects`;
  els.grid.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = 'No projects match your current filters.';
    els.grid.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  filtered.forEach((p) => frag.appendChild(createCard(p)));
  els.grid.appendChild(frag);
}

function scaleIframeToFit() {
  if (!activeProject) return;

  if (activeProject.responsive) {
    els.iframe.style.width = '100%';
    els.iframe.style.height = '70vh';
    els.iframe.style.transform = 'none';
    els.iframe.style.marginBottom = '0';
    return;
  }

  const availableWidth = els.stage.clientWidth - 24;
  const scale = Math.min(1, availableWidth / activeProject.embedWidth);

  els.iframe.style.width = `${activeProject.embedWidth}px`;
  els.iframe.style.height = `${activeProject.embedHeight}px`;
  els.iframe.style.transform = `scale(${scale})`;
  // Compensate layout height after CSS scale so there's no extra blank scroll space
  els.iframe.style.marginBottom = `${activeProject.embedHeight * (scale - 1)}px`;
}

function openProject(project) {
  activeProject = project;
  els.modalTitle.textContent = project.title;
  els.modalMeta.textContent = `By ${project.student} • ${project.lab} • ${project.classGroup}`;
  els.modalDesc.textContent = project.description;
  els.modalDesc.hidden = !project.description;
  els.modalExternal.href = project.viewUrl;
  els.iframe.src = project.embedUrl;

  els.modal.showModal();
  requestAnimationFrame(scaleIframeToFit);
}

function closeProject() {
  els.modal.close();
  els.iframe.src = 'about:blank'; // Stops game audio/loops immediately
  activeProject = null;
}

els.modalClose.addEventListener('click', closeProject);
els.modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeProject();
});
els.modal.addEventListener('click', (e) => {
  if (e.target === els.modal) closeProject();
});

window.addEventListener('resize', scaleIframeToFit);
els.search.addEventListener('input', render);
els.classFilter.addEventListener('change', render);
els.labFilter.addEventListener('change', render);

async function init() {
  try {
    const [cfgRes, projRes] = await Promise.all([
      fetch('/api/config'),
      fetch('/api/projects'),
    ]);

    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      els.title.textContent = cfg.title;
      els.subtitle.textContent = cfg.subtitle;
      document.title = cfg.title;
    }

    if (!projRes.ok) throw new Error('Failed to load projects');
    const data = await projRes.json();
    allProjects = data.projects;

    populateSelect(els.classFilter, allProjects.map((p) => p.classGroup), 'All Classes');
    populateSelect(els.labFilter, allProjects.map((p) => p.lab), 'All Labs');
    render();
  } catch (err) {
    els.status.textContent = 'Could not load projects. Check server logs or Sheet URL.';
    console.error(err);
  }
}

init();