{
  const $ = (id) => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const picture = (src) => { const i = new Image(); i.src = src; return i; };
  const seen = (el, change, margin = '0px') => new IntersectionObserver((list) => change(list.at(-1).isIntersecting), { rootMargin: margin }).observe(el);

  // 첫 화면: 가만히 두면 천천히 넘어가고, 끌거나 아래 줄을 눌러도 바뀐다. head.js가 같은 값을 읽어 고개를 돌린다. 끝에서 더 넘기면 한 바퀴 돌아 처음으로 온다
  {
    const scenes = [...document.querySelectorAll('.scenes > div')], steps = [...$('steps').querySelectorAll('button')], last = scenes.length - 1, live = () => $('face').classList.contains('live');
    const paint = () => { const i = tour.at % (last + 1); scenes.forEach((s, k) => { s.classList.toggle('on', k === i); s.classList.toggle('past', k < i); }); steps.forEach((b, k) => b.toggleAttribute('aria-current', k === i)); };
    const tour = window.tour = { at: 0, last, turn: 0, hint: null, moved: false, wake() {},
      // 글의 링크나 아래 줄에 손이 가 있으면 넘기지 않는다
      busy: () => !!$('stage').querySelector('.scenes a:hover, .scenes a:focus-visible, .steps button:hover, .steps button:focus-visible'), mark: (k) => steps[tour.at % (last + 1)].style.setProperty('--k', k.toFixed(3)),
      go(i, self = false) { tour.moved = !self; if (tour.at > last) { tour.at = 0; tour.turn -= 1; } if (i < 0) { tour.turn += 1; i = last; } tour.at = i > last && !live() ? 0 : i; paint(); tour.wake(); },
      // 천천히 내려간다. 도중에 직접 스크롤하면 바로 놓는다
      visit(name) {
        const goal = $(name === 'mind' ? 'mind' : 'work'), a = scrollY, top = () => Math.min(goal.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || 0), document.documentElement.scrollHeight - innerHeight), long = clamp(1500 + Math.abs(top() - a) * .12, 1800, 3000); let t0, off = still;
        const stop = () => { off = true; for (const k of ['wheel', 'touchstart', 'keydown']) removeEventListener(k, stop); }; if (still) return scrollTo({ top: top(), behavior: 'instant' });
        for (const k of ['wheel', 'touchstart', 'keydown']) addEventListener(k, stop, { passive: true });
        const step = (t) => { if (off) return; t0 ??= t; const x = clamp((t - t0) / long, 0, 1), e = x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2; scrollTo({ top: a + (top() - a) * e, behavior: 'instant' }); if (x < 1) requestAnimationFrame(step); else stop(); }; requestAnimationFrame(step);
      } };
    steps.forEach((b, i) => b.addEventListener('click', () => tour.go(i)));
    paint();
  }

  // 영상은 보일 때만 돌린다.
  document.querySelectorAll('video').forEach((v) => { if (still) return; v.preload = 'metadata'; seen(v, (on) => { if (on) v.play().catch(() => {}); else v.pause(); }, '80px'); });

  // Detector to CT: 높이마다 뽑아 둔 3D와 단면을 함께 넘긴다.
  {
    const sheet = {}, pose = $('pose').getContext('2d'), view = $('cutView').getContext('2d'), depth = $('depth'), slice = $('slice');
    let split = .5, touched = false, near = false, swing = 0;
    const draw = () => {
      const i = +depth.value, { p, a, b } = sheet, cell = (c, m, w, h, W, H) => c.drawImage(m, (i % 6) * w, Math.floor(i / 6) * h, w, h, 0, 0, W, H); $('depthText').textContent = `${32 - i}mm`;
      if (p?.complete && p.naturalWidth) { pose.clearRect(0, 0, 900, 855); pose.imageSmoothingQuality = 'high'; cell(pose, p, 600, 570, 900, 855); }
      if (a?.complete && b?.complete && a.naturalWidth && b.naturalWidth) { view.imageSmoothingQuality = 'high'; cell(view, b, 420, 420, 960, 960); view.save(); view.beginPath(); view.rect(0, 0, 960 * split, 960); view.clip(); cell(view, a, 420, 420, 960, 960); view.restore(); view.fillStyle = '#fff'; view.fillRect(960 * split - 1.5, 0, 3, 960); }
    };
    const run = () => { if (touched || still || !near) return; swing += .011; const i = Math.round(12 + 11 * Math.sin(swing)); if (i !== +depth.value) { depth.value = i; draw(); } requestAnimationFrame(run); };
    let loaded = false;
    seen($('detector'), (on) => { if (!on || loaded) return; loaded = true; for (const k of 'pab') { sheet[k] = picture(`img/ct-${k}.webp`); sheet[k].onload = draw; } }, '900px');
    seen(slice, (on) => { const was = near; near = on; if (on && !was) requestAnimationFrame(run); });
    depth.addEventListener('pointerdown', () => { touched = true; }); depth.addEventListener('input', () => { touched = true; draw(); });
    const wipe = (e) => { const r = slice.getBoundingClientRect(); split = clamp((e.clientX - r.x) / r.width, 0, 1); draw(); };
    slice.addEventListener('pointermove', wipe); slice.addEventListener('pointerdown', wipe);
  }

  // 위쪽 줄
  {
    const bar = $('bar'), zones = [...document.querySelectorAll('.hero, .dental, .tomo, .work, .mind, .career')], links = [...bar.querySelectorAll('nav a')];
    const follow = () => {
      const under = zones.filter((z) => { const r = z.getBoundingClientRect(); return r.top <= 30 && r.bottom > 30; }).at(-1), main = under?.closest('[id]');
      if (!under) return; bar.classList.toggle('light', under.dataset.tone === 'light'); bar.classList.toggle('first', under.matches('.hero')); bar.style.setProperty('--under', under.matches('.hero') && under.getBoundingClientRect().bottom > innerHeight - 2 ? 'transparent' : getComputedStyle(under).backgroundColor.replace('rgba(0, 0, 0, 0)', '#f5f8f8'));
      links.forEach((a) => a.toggleAttribute('aria-current', a.hash === `#${main?.id}`));
    };
    addEventListener('scroll', follow, { passive: true }); addEventListener('resize', follow); follow();
  }
}
