/**
 * 全局音频开关（2.3.2）：
 * - 统一管理「同一时间只播一条」的短音频（目前是英雄展示语音）
 * - 页面背景音乐走独立通道（loop + 低音量），不会被语音试听打断
 * - 静音状态存在 localStorage，跨页面/刷新保持
 * - 所有带 data-audio-toggle 的按钮自动绑定，aria-pressed 与图标状态自动同步
 * - 外部停止（或切到静音）会派发 gameaudio:stop 事件，让各页面复位自己的播放态
 *
 * 用法：
 *   var audio = GameAudio.play('/static/voices/tech.mp3');
 *   if (!audio) { /* 静音中或播放被拒 *\/ }
 *   GameAudio.setMuted(true);
 */
(function () {
  'use strict';

  var STORAGE_KEY = '2d-da-jibai-muted';
  var VOLUME_STORAGE_KEY = '2d-da-jibai-volume';
  var DEFAULT_VOLUME = 0.75;
  var muted = false;
  var current = null;
  var volume = DEFAULT_VOLUME;
  var BGM_VOLUME_SCALE = 0.45;
  var bgmAudio = null;
  var bgmSrc = '';
  var bgmWanted = false;

  try {
    muted = localStorage.getItem(STORAGE_KEY) === '1';
    var storedVolume = Number(localStorage.getItem(VOLUME_STORAGE_KEY));
    if (localStorage.getItem(VOLUME_STORAGE_KEY) !== null && Number.isFinite(storedVolume)) {
      volume = Math.max(0, Math.min(1, storedVolume));
    }
  } catch (error) {
    muted = false;
    volume = DEFAULT_VOLUME;
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch (error) {
      /* 隐私模式下写不进去，忽略即可 */
    }
  }

  function emitStop() {
    document.dispatchEvent(new CustomEvent('gameaudio:stop'));
  }

  /** 内部停止：不发事件，供 play() 开头复用。 */
  function halt() {
    if (!current) return;
    try {
      current.pause();
      current.currentTime = 0;
    } catch (error) {
      /* 某些浏览器对未加载完成的音频会抛，忽略 */
    }
    current = null;
  }

  function syncToggles() {
    var buttons = document.querySelectorAll('[data-audio-toggle]');
    for (var i = 0; i < buttons.length; i += 1) {
      var button = buttons[i];
      button.setAttribute('aria-pressed', muted ? 'true' : 'false');
      if (muted) button.classList.add('muted');
      else button.classList.remove('muted');
      var label = muted ? button.getAttribute('data-label-muted') : button.getAttribute('data-label-audible');
      if (label) button.setAttribute('title', label);
      if (label) button.setAttribute('aria-label', label);
    }
  }

  function stop() {
    var had = Boolean(current);
    halt();
    if (had) emitStop();
  }

  function setMuted(next) {
    var value = Boolean(next);
    if (value === muted) {
      syncToggles();
      return;
    }
    muted = value;
    persist();
    if (muted) {
      stop();
      if (bgmAudio) bgmAudio.pause();
    } else {
      startBgm();
    }
    syncToggles();
  }

  function setVolume(next) {
    var value = Number(next);
    if (!Number.isFinite(value)) return volume;
    volume = Math.max(0, Math.min(1, value));
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch (error) {
      console.warn('Could not save the audio volume preference.', error);
    }
    if (volume === 0) setMuted(true);
    else if (muted) setMuted(false);
    if (current) current.volume = volume;
    if (bgmAudio) bgmAudio.volume = bgmVolume();
    return volume;
  }

  function bgmVolume() {
    return Math.max(0, Math.min(1, volume * BGM_VOLUME_SCALE));
  }

  function startBgm() {
    if (!bgmAudio || muted || !bgmWanted) return;
    var started = bgmAudio.play();
    if (started && typeof started.catch === 'function') {
      // 浏览器拒绝自动播放时留着元素，等首次用户手势再 resumeBgm()。
      started.catch(function () { /* 静默等待用户交互 */ });
    }
  }

  /** 循环背景音乐：与短音频互不打断，音量按总音量的 45% 缩放。 */
  function playBgm(src) {
    if (!src) return null;
    bgmWanted = true;
    if (!bgmAudio || bgmSrc !== src) {
      if (bgmAudio) {
        try { bgmAudio.pause(); } catch (error) { /* 忽略未加载完成的异常 */ }
      }
      bgmSrc = src;
      bgmAudio = new Audio(src);
      bgmAudio.loop = true;
    }
    bgmAudio.volume = bgmVolume();
    startBgm();
    return bgmAudio;
  }

  function pauseBgm() {
    bgmWanted = false;
    if (bgmAudio) bgmAudio.pause();
  }

  function resumeBgm() {
    bgmWanted = true;
    startBgm();
  }

  function stopBgm() {
    bgmWanted = false;
    if (bgmAudio) {
      try {
        bgmAudio.pause();
        bgmAudio.currentTime = 0;
      } catch (error) { /* 忽略未加载完成的异常 */ }
    }
    bgmAudio = null;
    bgmSrc = '';
  }

  function isBgmPlaying() {
    return !!(bgmAudio && !bgmAudio.paused && !muted);
  }

  function play(src) {
    if (!src) return null;
    halt();
    if (muted) {
      emitStop();
      return null;
    }
    var audio = new Audio(src);
    audio.volume = volume;
    current = audio;
    audio.addEventListener('ended', function () {
      if (current === audio) current = null;
    });
    audio.addEventListener('error', function () {
      if (current === audio) current = null;
    });
    var started = audio.play();
    if (started && typeof started.catch === 'function') {
      started.catch(function () {
        if (current === audio) current = null;
      });
    }
    return audio;
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var button = target.closest('[data-audio-toggle]');
    if (!button) return;
    event.preventDefault();
    setMuted(!muted);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncToggles);
  } else {
    syncToggles();
  }

  window.GameAudio = {
    play: play,
    stop: stop,
    playBgm: playBgm,
    pauseBgm: pauseBgm,
    resumeBgm: resumeBgm,
    stopBgm: stopBgm,
    isBgmPlaying: isBgmPlaying,
    setMuted: setMuted,
    getVolume: function () { return muted ? 0 : volume; },
    setVolume: setVolume,
    toggle: function () { setMuted(!muted); },
    isMuted: function () { return muted; },
  };
})();
