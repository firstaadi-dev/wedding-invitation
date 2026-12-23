import {fadeInSections, complexFadeInAnimations, playFadeIn} from './fade-in.js';

export function entranceProgress(top, height, viewport) {
  return Math.min(1, Math.max(0, -top / Math.max(1, height - viewport)));
}

export function sectionProgress(top, viewport) {
  return 1 - Math.min(1, Math.max(0, top / Math.max(1, viewport)));
}

export function configureFadeIn(mode = 'once', sections = {}) {
  if (typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const modes = new WeakMap();
  const running = new Map();
  function stop(target) {running.get(target)?.cancel();running.delete(target);}
  function reveal(target,isIntersecting) {
    if (!complexFadeInAnimations.has(target.dataset.revealAnimation)) return;
    stop(target);
    if (target.matches?.(':focus-within')) return;
    if (isIntersecting) running.set(target,playFadeIn(target,target.dataset.revealAnimation,Number(target.style.getPropertyValue('--reveal-duration').replace('s',''))));
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (modes.get(target) === 'repeat') {
        target.classList.toggle('is-revealed',isIntersecting);
        reveal(target,isIntersecting);
      }
      else if (isIntersecting) {
        target.classList.add('is-revealed');
        reveal(target,true);
        observer.unobserve(target);
      }
    }
  });
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  motion.addEventListener('change',event=>{
    if (!event.matches) return;
    observer.disconnect();
    for (const target of running.keys()) stop(target);
    for (const card of document.querySelectorAll('.reveal-card')) card.classList.add('is-revealed');
  });
  let index = 0;
  for (const section of fadeInSections) {
    const config = sections[section.id];
    if (section.staticDefault && !config?.mode) continue;
    const selectedMode = config?.mode || mode;
    for (const card of document.querySelectorAll(section.selector)) {
      const right = index++ % 2;
      if (selectedMode === 'disabled') continue;
      modes.set(card,selectedMode);
      if (complexFadeInAnimations.has(config?.animation)) {
        card.classList.add('complex-reveal');
        card.addEventListener('focusin',()=>{stop(card);card.classList.add('is-revealed');});
      }
      card.classList.add('reveal-card');
      if (right) card.classList.add('reveal-right');
      card.dataset.revealAnimation = config?.animation || 'alternate';
      card.style.setProperty('--reveal-duration', `${config?.duration ?? 2}s`);
      observer.observe(card);
    }
  }
}

if (typeof document !== 'undefined') {
  const cover = document.querySelector('.entrance-track');
  const picture = document.querySelector('.entrance-picture');
  const copy = document.querySelector('.cover-copy');
  const seal = document.querySelector('.envelope-seal');
  const flaps = [...document.querySelectorAll('.envelope-flap')];
  const entranceTrees = [...document.querySelectorAll('.entrance-trees')];
  const scenes = [...document.querySelectorAll('.scene')].map(section => ({
    section,
    content: section.querySelector('.scene-copy'),
    backdrop: section.querySelector('.forest-backdrop'),
    trees: [...section.querySelectorAll('.trees')],
  }));
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Parallax and 3D transforms run on every scroll frame; low-memory phones and Data Saver skip them.
  const lite = typeof navigator !== 'undefined' && ((navigator.deviceMemory && navigator.deviceMemory <= 2) || navigator.connection?.saveData === true);
  let frame = null;

  function render() {
    frame = null;
    const still = motion.matches || lite;
    const viewport = window.innerHeight;
    const foregroundSpeed = window.innerWidth <= 600 ? 32 : 65;
    const rect = cover.getBoundingClientRect();
    const progress = motion.matches ? 0 : entranceProgress(rect.top, rect.height, viewport);
    picture.style.transform = `scale(${1 + progress * 1.85})`;
    copy.style.opacity = String(Math.max(0, 1 - progress * 1.8));
    flaps.forEach((flap, index) => {
      flap.style.transform = `rotateY(${(index === 0 ? -1 : 1) * progress * 135}deg)`;
    });
    seal.style.opacity = String(Math.max(0, 1 - progress * 4));
    copy.inert = progress > .65;
    entranceTrees.forEach((tree, index) => {
      tree.style.transform = `translateX(${(index === 0 ? -1 : 1) * progress * 180}px) scale(${1 + progress * .6})`;
    });
    scenes.forEach(({section, content, backdrop, trees}) => {
      const bounds = section.getBoundingClientRect();
      section.classList.toggle('is-in-view', bounds.bottom > 0 && bounds.top < viewport && !still);
      if (bounds.bottom < -200 || bounds.top > viewport + 200) return;
      const arrival = still ? 0 : 1 - sectionProgress(bounds.top, viewport);
      const depth = window.innerWidth <= 600 ? 60 : 120;
      content.style.transform = `perspective(1400px) translate3d(0, ${arrival * 48}px, ${-arrival * depth}px) rotateX(${arrival * 7}deg)`;
      content.style.opacity = String(1 - arrival * .45);
      const distance = still ? 0 : (viewport / 2 - bounds.top - bounds.height / 2) / viewport;
      backdrop.style.transform = `translate3d(0, ${Math.max(-70, Math.min(70, distance * 40))}px, 0) scale(${still ? 1 : 1.04})`;
      trees.forEach((tree, index) => {
        tree.style.transform = `translateY(${Math.max(-110, Math.min(110, distance * -foregroundSpeed))}px) rotate(${distance * (index === 0 ? 1 : -1) * 1.8}deg)`;
      });
    });
  }

  function schedule() {
    if (frame === null) frame = window.requestAnimationFrame(render);
  }

  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  document.querySelector('#open-invitation').addEventListener('click', () => {
    const heading = document.querySelector('#verse-title');
    document.querySelector('.verse-scene').scrollIntoView({behavior: motion.matches ? 'instant' : 'smooth'});
    heading.focus({preventScroll: true});
  });
  schedule();
}
