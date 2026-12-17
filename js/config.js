(function () {
  window.LAGL = window.LAGL || {};

  var config = {
    owner: 'vaekeen',
    repo: 'LAGL',
    branch: 'main',
    contentRoot: 'content',
    storageKey: 'lagl.profile',
    checkinKey: 'lagl.checkin',
    dailyOverrideKey: 'lagl.dailyOverride',
    sessionCachePrefix: 'lagl.cache.v1.',
    remoteTimeoutMs: 5000,
    localTimeoutMs: 12000,
    howtoBundledPath: 'vendor/HowToLiveBetter.html',
    howtoUpdateUrl:
      'https://github.com/eternity4719/HowToLiveBetter/releases/download/epub-latest/HowToLiveBetter.html',
    howtoSiteUrl: 'https://eternity4719.github.io/HowToLiveBetter/'
  };

  config.repoUrl = 'https://github.com/' + config.owner + '/' + config.repo;
  config.rawBaseUrl =
    'https://raw.githubusercontent.com/' +
    config.owner +
    '/' +
    config.repo +
    '/' +
    config.branch;

  config.toRemoteUrl = function (relPath) {
    var clean = String(relPath || '').replace(/^\/+/, '');
    return config.rawBaseUrl + '/' + clean;
  };

  config.toLocalUrl = function (relPath) {
    var clean = String(relPath || '').replace(/^\/+/, '');
    return clean;
  };

  window.LAGL.config = config;
})();
