// page/panel-video.js: which video on the page the panel casts, and in which format.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// Outlines a video on the page for a moment, so you can see which one is selected.
function outlineVideo(v) {
  if (!v) return;
  const { outline, outlineOffset } = v.style;
  Object.assign(v.style, { outline: '5px solid #1a73e8', outlineOffset: '-5px' });
  v.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => Object.assign(v.style, { outline, outlineOffset }), 2000);
}
function describeVideo(v, i) {
  const bits = [`#${i + 1}`, v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : 'loading'];
  if (isFinite(v.duration)) bits.push(fmt(v.duration));
  if (!v.paused) bits.push('▶ playing');
  if (v.muted) bits.push('muted');
  if (v === userPlayed) bits.push('(you started it)');
  return bits.join(' · ');
}

// Keeps panel.videos (all on the page), panel.chosen (the one to cast) and the two lists right.
function makeVideoChoice(panel) {
  const { $, root } = panel;
  const videoList = $('.vid'),
    formats = $('.mode');
  let byUser = false; // you chose the video
  let formatByUser = false,
    lastPlaying = '', // page/formats.js playingNow
    settled = false; // the format was put right once for this one

  panel.choose = v => {
    panel.chosen = v;
    byUser = true;
  };
  videoList.addEventListener('change', () => {
    panel.choose(panel.videos[+videoList.value] || null);
    outlineVideo(panel.chosen);
  });
  videoList.addEventListener('focus', () => outlineVideo(panel.videos[+videoList.value]));
  formats.addEventListener('change', () => {
    formatByUser = true;
    rememberMode(formats.value);
    if (!active) return;
    active.auto = false;
    active.setMode(formats.value);
  });
  window.__xrvp.onModeChange = id => {
    formats.value = id; // picked in VR
  };

  // Your own choice wins; a video you just pressed play on replaces an automatic pick.
  function chooseVideo() {
    const videos = (panel.videos = listVideos());
    if (panel.chosen && !videos.includes(panel.chosen)) {
      panel.chosen = null;
      byUser = false;
    }
    const justPlayed =
      userPlayed && userPlayed !== panel.chosen && Date.now() - userPlayedAt < 3000 && videos.includes(userPlayed);
    if (byUser && !justPlayed) return;
    const auto = pickVideo(videos);
    if (auto !== panel.chosen) byUser = false;
    panel.chosen = auto;
  }
  function listChoices() {
    const { videos, chosen } = panel;
    videoList.style.display = $('.vidlabel').style.display = videos.length > 1 ? '' : 'none';
    if (videoList === root.activeElement) return; // you're choosing from it now
    videoList.innerHTML = html(videos.map((v, i) => `<option value="${i}">${describeVideo(v, i)}</option>`).join(''));
    if (chosen) videoList.value = String(videos.indexOf(chosen));
  }

  function keepFormatRight(v) {
    if (v && playingNow(v) !== lastPlaying) {
      lastPlaying = playingNow(v);
      formatByUser = settled = false;
      // In VR the ad ended, or the next video began: that one has its own format.
      if (active && active.video === v) switchFormat(v);
    }
    sampleLooks(v);
    if (!v || formatByUser) return;
    if (!active) formats.value = guessMode(v);
    // VR started before the picture could be checked: switch to the right format once, as soon as it's clear.
    else if (active.auto && !settled && active.video === v && pictureLayout(v).sure) {
      settled = true;
      switchFormat(v);
    }
  }
  function switchFormat(v) {
    const format = guessMode(v);
    if (format === active.modeId()) return;
    vlog('format corrected to', format);
    active.setMode(format);
    formats.value = format;
  }

  return { chooseVideo, listChoices, keepFormatRight };
}
