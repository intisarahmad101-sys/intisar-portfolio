// Runs before first paint: marks JS as available, applies a brand preview the visitor
// picked earlier in this tab, and decides whether the home page logo intro plays.
(function () {
  var html = document.documentElement;
  html.classList.remove('no-js');
  html.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) html.classList.add('reduce');
  try {
    var id = sessionStorage.getItem('brand-sample');
    var el = document.getElementById('brand-samples');
    if (id && el) {
      var samples = JSON.parse(el.textContent);
      for (var i = 0; i < samples.length; i++) {
        if (samples[i].id === id && i > 0) {
          var t = samples[i].tokens;
          for (var k in t) if (k.indexOf('--') === 0 && k !== '--font-heading' && k !== '--font-body') html.style.setProperty(k, t[k]);
          html.style.colorScheme = t['--scheme'];
          html.dataset.sample = id;
        }
      }
    }
    var home = html.getAttribute('data-page') === 'home';
    if (!reduce && home && !sessionStorage.getItem('intro-seen') && !/[?&]nointro\b/.test(location.search)) html.classList.add('intro-on');
  // eslint-disable-next-line no-unused-vars
  } catch (e) {
    html.classList.remove("intro-on"); // storage blocked: defaults apply
  }
})();
