(function () {
  'use strict';

  var glassToggle = document.getElementById('glass-mode-toggle');
  var volumeRange = document.getElementById('volume-range');
  var volumeValue = document.getElementById('volume-value');
  var languageSelect = document.getElementById('language-select');
  var loadingChoices = Array.prototype.slice.call(document.querySelectorAll('[data-loading-choice]'));
  var loadingStatus = document.getElementById('loading-choice-status');
  var loadingShopLink = document.getElementById('loading-choice-shop-link');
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

  if (loadingChoices.length && loadingStatus && window.GameBattleEntryTransition) {
    var transitionOwned = false;
    var roadTransitionOwned = false;
    var selectedEffect = 'classic';
    var savingChoice = false;
    var selectedHint = loadingStatus.dataset.selectedHint || '';
    var lockedHint = loadingStatus.dataset.lockedHint || '';
    var errorHint = loadingStatus.dataset.errorHint || '';

    var renderLoadingChoices = function (statusText) {
      var anyEffectOwned = transitionOwned || roadTransitionOwned;
      loadingChoices.forEach(function (choice) {
        var effect = choice.dataset.loadingChoice;
        var selected = effect === selectedEffect;
        var owned = effect === 'classic' || (effect === 'circle' && transitionOwned) || (effect === 'road' && roadTransitionOwned);
        choice.disabled = savingChoice || !owned;
        choice.setAttribute('aria-pressed', selected ? 'true' : 'false');
        choice.classList.toggle('selected', selected);
      });
      loadingStatus.textContent = statusText || (anyEffectOwned ? selectedHint : lockedHint);
      if (loadingShopLink) loadingShopLink.hidden = anyEffectOwned;
    };

    window.GameBattleEntryTransition.load().then(function (state) {
      transitionOwned = state.unlocked;
      roadTransitionOwned = state.roadUnlocked;
      selectedEffect = state.selectedEffect || (state.enabled ? 'circle' : 'classic');
      renderLoadingChoices();
    }).catch(function (error) {
      transitionOwned = false;
      roadTransitionOwned = false;
      selectedEffect = 'classic';
      renderLoadingChoices(errorHint);
      console.warn('Could not load the battle entry transition setting.', error);
    });

    loadingChoices.forEach(function (choice) {
      choice.addEventListener('click', function () {
        var requested = choice.dataset.loadingChoice;
        var owned = requested === 'classic' || (requested === 'circle' && transitionOwned) || (requested === 'road' && roadTransitionOwned);
        if (savingChoice || requested === selectedEffect || !owned) return;
        var previous = selectedEffect;
        savingChoice = true;
        renderLoadingChoices();
        window.GameBattleEntryTransition.set(requested).then(function (state) {
          transitionOwned = state.unlocked;
          roadTransitionOwned = state.roadUnlocked;
          selectedEffect = state.selectedEffect || (state.enabled ? 'circle' : 'classic');
          savingChoice = false;
          renderLoadingChoices();
        }).catch(function (error) {
          selectedEffect = previous;
          savingChoice = false;
          renderLoadingChoices(errorHint);
          console.warn('Could not save the battle entry transition setting.', error);
        });
      });
    });
  }
})();
