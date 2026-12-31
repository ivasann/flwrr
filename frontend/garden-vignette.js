(() => {
  const ID = "flwr-film-strip";
  const VER = "color1";
  const PHOTOS = [
    `assets/film/01-vending-rain.jpg?v=${VER}`,
    `assets/film/02-foggy-bridge.jpg?v=${VER}`,
    `assets/film/03-train-window.jpg?v=${VER}`,
    `assets/film/04-misty-ocean.jpg?v=${VER}`,
    `assets/film/05-misty-mountains.jpg?v=${VER}`,
    `assets/film/06-rainy-window.jpg?v=${VER}`,
  ];

  function mount() {
    const sidebar = document.getElementById('left-sidebar');
    const footer = sidebar && sidebar.querySelector('.sidebar-footer');
    if (!sidebar || !footer) return;

    ['flwr-garden-vignette', 'flwr-cadence-strip', 'flwr-day-stamp', ID].forEach((oldId) => {
      const old = document.getElementById(oldId);
      if (old) old.remove();
    });

    const now = new Date();
    const dayIndex = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    let idx = dayIndex % PHOTOS.length;

    const wrap = document.createElement('button');
    wrap.id = ID;
    wrap.type = 'button';
    wrap.title = 'Click to switch film still';
    wrap.setAttribute('aria-label', 'Switch film still');

    const img = document.createElement('img');
    img.className = 'ffs-img';
    img.src = PHOTOS[idx];
    img.alt = '';
    img.loading = 'eager';
    img.decoding = 'async';
    wrap.appendChild(img);

    wrap.addEventListener('click', () => {
      idx = (idx + 1) % PHOTOS.length;
      img.classList.add('ffs-fade');
      setTimeout(() => {
        img.src = PHOTOS[idx];
        img.onload = () => img.classList.remove('ffs-fade');
        setTimeout(() => img.classList.remove('ffs-fade'), 220);
      }, 160);
    });

    sidebar.insertBefore(wrap, footer);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
