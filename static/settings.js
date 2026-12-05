(function () {
  'use strict';

  var glassToggle = document.getElementById('glass-mode-toggle');
  var volumeRange = document.getElementById('volume-range');
  var volumeValue = document.getElementById('volume-value');
  var languageSelect = document.getElementById('language-select');
  var gameAudio = window.GameAudio;

  if (glassToggle) {
    glassToggle.checked = window.GameAppearance.isGlassEnabled();
    glassToggle.addEventListener('change', function () {
      window.GameAppearance.setGlassEnabled(glassToggle.checked);
    });
  }

  if (volumeRange && volumeValue && gameAudio) {
    var displayVolume = function (value) {
      var percentage = Math.round(value * 100);
      volumeRange.value = String(percentage);
      volumeValue.textContent = percentage + '%';
    };
    displayVolume(gameAudio.getVolume());
    volumeRange.addEventListener('input', function () {
      displayVolume(gameAudio.setVolume(Number(volumeRange.value) / 100));
    });
  }

  if (languageSelect) {
    languageSelect.value = languageSelect.dataset.currentLanguage || 'zh';
    languageSelect.addEventListener('change', function () {
      window.GameLanguage.set(languageSelect.value);
    });
  }
})();
