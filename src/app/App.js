/*
 * Arcana Dice Tray – composition root / bootstrap.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const $ = (selector) => document.querySelector(selector);

  function collectDom() {
    return {
      app: $('.app'),
      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      widgetTitle: $('#widgetTitle'),
      widgetFormula: $('#widgetFormula'),
      widgetTarget: $('#widgetTarget'),
      widgetBottom: $('#widgetBottom'),
      widgetTotal: $('#widgetTotal'),
      widgetHeadline: $('#widgetHeadline'),
      widgetBreakdown: $('#widgetBreakdown'),
      widgetRollBtn: $('#widgetRollBtn'),
      widgetRollLabel: $('#widgetRollLabel'),
      widgetExportBtn: $('#widgetExportBtn'),
      resultExportBtn: $('#resultExportBtn'),
      panel: $('.panel'),
      resultCard: $('#resultCard'),
      resultBadge: $('#resultBadge'),
      resultNumber: $('#resultNumber'),
      resultTitle: $('#resultTitle'),
      resultSub: $('#resultSub'),
      resultMeter: $('#resultMeter'),
      poolResults: $('#poolResults'),
      poolPanel: $('#poolPanel'),
      poolCount: $('#poolCount'),
      poolChips: $('#poolChips'),
      poolPresets: $('#poolPresets'),
      cupPanel: $('#cupPanel'),
      cupRolls: $('#cupRolls'),
      cupInfo: $('#cupInfo'),
      cupNewTurnBtn: $('#cupNewTurnBtn'),
      rollBtn: $('#rollBtn'),
      rollBtnLabel: $('#rollBtnLabel'),
      statCount: $('#statCount'),
      statAvg: $('#statAvg'),
      statMax: $('#statMax'),
      statMin: $('#statMin'),
      statMaxLabel: $('#statMaxLabel'),
      statMinLabel: $('#statMinLabel'),
      historyList: $('#historyList'),
      clearBtn: $('#clearBtn'),
      soundBtn: $('#soundBtn'),
      soundLabel: $('#soundLabel'),
      dieBtns: Array.from(document.querySelectorAll('.die-btn')),
      stageFrame: $('#stageFrame'),
      stageShell: $('#stageShell'),
      stageView: $('#stageView'),
      stageFallback: $('#stageFallback'),
      stageHint: $('#stageHint'),
      stageHintText: $('#stageHintText'),
      mobileStageHint: $('#mobileStageHint'),
      mobileStageHintText: $('#mobileStageHintText'),
      stageMeta: $('#stageMeta'),
      spinFill: $('#spinFill'),
      spinMult: $('#spinMult'),
      canvas: $('#stage')
    };
  }

  class App {
    static boot() {
      const dom = collectDom();
      const session = new Arcana.GameSession(dom);
      session.init();
      return session;
    }
  }

  Arcana.App = App;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => App.boot());
  } else {
    App.boot();
  }
})(window);
